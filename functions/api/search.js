// SPDX-License-Identifier: GPL-3.0-or-later OR Apache-2.0
// Copyright (c) 2026 kadohack12

const PUBLIC_ENDPOINT = 'https://leakcheck.io/api/public';
const PRO_ENDPOINT = 'https://leakcheck.io/api/v2/query/';
const EMAIL_PATTERN = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const CACHE_TTL_SECONDS = 300;
const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60_000;
const PUBLIC_MIN_INTERVAL_MS = 1_100;
const MAX_QUEUE_WAIT_MS = 3_000;
const MAX_SOURCES = 30;
const UPSTREAM_TIMEOUT_MS = 10_000;
const HIBP_BREACH_ENDPOINT = 'https://haveibeenpwned.com/api/v3/breach/';
const HIBP_USER_AGENT = 'Kadohack12-BreachCheck/2.0';
const HIBP_MAX_SOURCES = 5;
const HIBP_TIMEOUT_MS = 1_500;
const HIBP_BUDGET_MS = 2_500;
const HIBP_CACHE_TTL_SECONDS = 86_400;

// Best effort only: Worker isolates do not share memory, so this throttles
// bursts that hit the same instance, not a determined attacker.
const hits = new Map();
let nextUpstreamSlot = 0;

function json(payload, status = 200, headers = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
}

function isRateLimited(ip) {
  const now = Date.now();
  const windowStart = now - RATE_LIMIT_WINDOW_MS;
  const recent = (hits.get(ip) || []).filter((ts) => ts > windowStart);

  if (recent.length >= RATE_LIMIT_MAX) {
    hits.set(ip, recent);
    return true;
  }

  recent.push(now);
  hits.set(ip, recent);

  if (hits.size > 5_000) {
    for (const [key, stamps] of hits) {
      if (!stamps.some((ts) => ts > windowStart)) hits.delete(key);
    }
  }
  return false;
}

// The free Public API allows one request per second: callers are spaced instead
// of being rejected, unless the queue wait would become unreasonable.
async function reserveUpstreamSlot() {
  const now = Date.now();
  const slot = Math.max(now, nextUpstreamSlot);
  const wait = slot - now;

  if (wait > MAX_QUEUE_WAIT_MS) return false;

  nextUpstreamSlot = slot + PUBLIC_MIN_INTERVAL_MS;
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
  return true;
}

async function cacheKey(email) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `https://breach-check.internal/v1/${hash}`;
}

function normalizeSource(source) {
  if (typeof source === 'string') return { name: source.slice(0, 120), date: '' };
  if (!source || typeof source !== 'object') return null;

  const name = String(source.name || source.source || 'Source inconnue').slice(0, 120);
  const date = source.date == null ? '' : String(source.date).slice(0, 40);
  return { name, date };
}

function normalizeFields(fields) {
  if (!Array.isArray(fields)) return [];
  const unique = new Set(
    fields.map((field) => String(field).toLowerCase().slice(0, 40)).filter(Boolean),
  );
  return [...unique];
}

const EMPTY_RESULT = { found: 0, fields: [], sources: [] };

// Only names, dates and field labels are rebuilt here: raw records, which carry
// cleartext passwords in some plans, never leave this function.
function normalizeResult(body) {
  const sources = (Array.isArray(body.sources) ? body.sources : [])
    .map(normalizeSource)
    .filter(Boolean)
    .slice(0, MAX_SOURCES);

  return {
    found: Number.isFinite(body.found) ? body.found : sources.length,
    fields: normalizeFields(body.fields),
    sources,
  };
}

// HIBP descriptions are HTML: tags are stripped and the few entities HIBP uses
// are decoded so the text can be rendered with textContent (never innerHTML).
export function htmlToText(html) {
  if (typeof html !== 'string' || !html) return '';

  const text = html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(p|div|li|ul|ol|h[1-6])>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();

  return truncate(text, 599);
}

// Cut on a sentence or word boundary so the card never stops mid-word.
function truncate(text, max) {
  if (text.length <= max) return text;

  const slice = text.slice(0, max);
  const sentence = slice.lastIndexOf('. ');
  if (sentence > max * 0.6) return slice.slice(0, sentence + 1).trim();

  const word = slice.lastIndexOf(' ');
  return `${(word > max * 0.6 ? slice.slice(0, word) : slice).trim()}…`;
}

// Only these five fields leave the Worker: no domain, no data classes, no
// account list, nothing that could be injected into the page.
export function safeBreach(data) {
  if (!data || typeof data !== 'object') return null;

  const title = typeof data.Title === 'string' ? data.Title.trim().slice(0, 120) : '';
  if (!title) return null;

  return {
    title,
    breachDate: typeof data.BreachDate === 'string' ? data.BreachDate.slice(0, 10) : '',
    pwnCount: Number.isFinite(data.PwnCount) ? data.PwnCount : 0,
    description: htmlToText(data.Description),
    isVerified: data.IsVerified === true,
  };
}

// "Twitter.com (scraping data)" -> ["twitter", "twitter.com"] : HIBP indexes
// breaches by name, usually without the domain suffix.
function hibpSlugs(name) {
  const base = String(name || '').replace(/\([^)]*\)/g, ' ').trim();
  const withoutTld = base.replace(/\.(com|net|org|io|co|fr|de|ru|uk|info|me|app|xyz|tv)$/i, '');
  const slugs = [];

  for (const value of [withoutTld, base]) {
    const slug = value.toLowerCase().replace(/[^a-z0-9._-]+/g, '');
    if (slug && !slugs.includes(slug)) slugs.push(slug);
  }

  return slugs.slice(0, 2);
}

async function lookupHibpBreach(slug, cache) {
  const key = `https://breach-check.internal/hibp/v1/${slug}`;

  if (cache) {
    const hit = await cache.match(key);
    if (hit) return (await hit.json()).breach ?? null;
  }

  let breach = null;
  let cacheable = false;

  try {
    const response = await fetch(`${HIBP_BREACH_ENDPOINT}${encodeURIComponent(slug)}`, {
      headers: { Accept: 'application/json', 'User-Agent': HIBP_USER_AGENT },
      signal: AbortSignal.timeout(HIBP_TIMEOUT_MS),
    });

    if (response.ok) {
      breach = safeBreach(await response.json());
      cacheable = true;
    } else if (response.status === 404) {
      cacheable = true;
    }
  } catch (error) {
    console.error('hibp lookup failed', slug, error.name);
  }

  if (cache && cacheable) {
    await cache.put(
      key,
      new Response(JSON.stringify({ breach }), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${HIBP_CACHE_TTL_SECONDS}` },
      }),
    );
  }

  return breach;
}

// Best effort: any HIBP problem (404, timeout, rate limit) leaves the source
// untouched so the page falls back to its generic description.
async function enrichWithHibp(result, cache) {
  if (!result.sources.length) return result;

  const deadline = Date.now() + HIBP_BUDGET_MS;
  const targets = result.sources.slice(0, HIBP_MAX_SOURCES);

  const enriched = await Promise.all(
    targets.map(async (source) => {
      for (const slug of hibpSlugs(source.name)) {
        if (Date.now() > deadline) break;
        const breach = await lookupHibpBreach(slug, cache);
        if (breach) return { ...source, hibp: breach };
      }
      return source;
    }),
  );

  return { ...result, sources: [...enriched, ...result.sources.slice(HIBP_MAX_SOURCES)] };
}

function upstreamError(message, status) {
  const error = new Error(message);
  error.upstreamStatus = status;
  return error;
}

async function queryPublicApi(email) {
  const response = await fetch(`${PUBLIC_ENDPOINT}?check=${encodeURIComponent(email)}`, {
    headers: {
      Accept: 'application/json',
      'User-Agent': 'breach-check/1.1 (+https://github.com/kadohack12/breach-check)',
    },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  const body = await response.json().catch(() => null);

  if (body && body.success === true) return normalizeResult(body);

  // The Public API answers HTTP 200 even on failure; the body carries the reason.
  const message = body && body.error ? String(body.error) : '';
  if (/not\s*found/i.test(message)) return EMPTY_RESULT;

  throw upstreamError(message || `public_${response.status}`, response.status);
}

async function queryProApi(email, apiKey) {
  const response = await fetch(`${PRO_ENDPOINT}${encodeURIComponent(email)}?type=email`, {
    headers: {
      'X-API-Key': apiKey,
      Accept: 'application/json',
      'User-Agent': 'breach-check/1.1 (+https://github.com/kadohack12/breach-check)',
    },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });

  if (response.status === 404) return EMPTY_RESULT;

  const body = await response.json().catch(() => null);

  if (response.ok && body && body.success === true) return normalizeResult(body);

  const message = body && body.error ? String(body.error) : '';
  throw upstreamError(message || `pro_${response.status}`, response.status);
}

function upstreamFailure(error) {
  const status = error.upstreamStatus;
  const message = error.message || '';
  console.error('leakcheck upstream failure', status || error.name);

  // LeakCheck renvoie 400 pour une clé invalide, d'où le regroupement avec 401/403.
  if (status === 400 || status === 401 || status === 403) {
    return json({ success: false, error: 'Le service de vérification a refusé la requête.' }, 502);
  }
  if (status === 402) {
    return json({ success: false, error: 'Quota du service de vérification épuisé.' }, 503);
  }
  if (status === 429 || /rate|limit|too many/i.test(message)) {
    return json({ success: false, error: 'Service de vérification saturé, réessayez dans une minute.' }, 429, {
      'Retry-After': '60',
    });
  }
  return json({ success: false, error: 'Service de vérification momentanément indisponible.' }, 502);
}

export async function onRequestGet({ request, env }) {
  const email = (new URL(request.url).searchParams.get('email') || '').trim().toLowerCase();

  if (!EMAIL_PATTERN.test(email)) {
    return json({ success: false, error: 'Adresse e-mail invalide.' }, 400);
  }

  if (isRateLimited(clientIp(request))) {
    return json({ success: false, error: 'Trop de vérifications depuis cette adresse, réessayez dans une minute.' }, 429, {
      'Retry-After': '60',
    });
  }

  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = await cacheKey(email);

  if (cache) {
    const cached = await cache.match(key);
    if (cached) return json(await cached.json());
  }

  const apiKey = env.LEAKCHECK_API_KEY;
  const mode = apiKey ? 'pro' : 'public';

  try {
    let result;

    if (apiKey) {
      result = await queryProApi(email, apiKey);
    } else {
      if (!(await reserveUpstreamSlot())) {
        return json({ success: false, error: 'Service de vérification saturé, réessayez dans un instant.' }, 429, {
          'Retry-After': '2',
        });
      }
      result = await queryPublicApi(email);
    }

    const enriched = await enrichWithHibp(result, cache).catch((error) => {
      console.error('hibp enrichment skipped', error.name);
      return result;
    });
    const payload = { success: true, mode, ...enriched };

    if (cache) {
      const stored = new Response(JSON.stringify(payload), {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': `max-age=${CACHE_TTL_SECONDS}` },
      });
      await cache.put(key, stored);
    }

    return json(payload);
  } catch (error) {
    return upstreamFailure(error);
  }
}
