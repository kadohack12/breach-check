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

// Best effort only: Pages isolates do not share memory, so this throttles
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

    const payload = { success: true, mode, ...result };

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
