import test from 'node:test';
import assert from 'node:assert/strict';

import { onRequestGet, htmlToText, safeBreach } from '../functions/api/search.js';

const HIBP_PREFIX = 'https://haveibeenpwned.com/api/v3/breach/';
const leakcheckCalls = [];
const hibpCalls = [];

const empty = { success: true, found: 0, fields: [], sources: [] };
let leakcheckHandler = () => ({ status: 200, body: empty });
let hibpHandler = () => ({ status: 404, body: {} });

function respond({ status = 200, body, raw }) {
  return new Response(raw ?? JSON.stringify(body ?? {}), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

globalThis.fetch = async (url, init = {}) => {
  const target = String(url);
  const headers = init.headers || {};

  if (target.startsWith(HIBP_PREFIX)) {
    const slug = decodeURIComponent(target.slice(HIBP_PREFIX.length));
    hibpCalls.push({ slug, headers, signal: init.signal });
    return respond(hibpHandler(slug));
  }

  leakcheckCalls.push({ url: target, headers, at: Date.now() });
  return respond(leakcheckHandler(target));
};

const store = new Map();
globalThis.caches = {
  default: {
    async match(key) {
      const hit = store.get(String(key));
      return hit ? new Response(hit, { headers: { 'Content-Type': 'application/json' } }) : undefined;
    },
    async put(key, response) {
      store.set(String(key), await response.text());
    },
  },
};

let ipSeed = 0;
const call = (query, env = {}, ip = `198.51.100.${(ipSeed += 1)}`) =>
  onRequestGet({
    request: new Request(`https://breach-check.pages.dev/api/search${query}`, {
      headers: { 'CF-Connecting-IP': ip },
    }),
    env,
  });

const read = async (response) => JSON.parse(await response.text());
const sources = (names) => names.map((name) => ({ name, date: '' }));

test('htmlToText nettoie le HTML des descriptions HIBP', () => {
  const html =
    'In <b>July 2018</b>, <a href="https://example.test">the site</a> was hit.<script>alert(1)</script> A &amp; B &nbsp;fin.';
  const text = htmlToText(html);

  assert.ok(!text.includes('<'), text);
  assert.ok(!text.includes('>'), text);
  assert.ok(!text.includes('alert(1)'), 'le contenu des balises script doit disparaitre');
  assert.ok(!text.includes('href'), text);
  assert.ok(text.includes('A & B'));
  assert.ok(text.startsWith('In July 2018'), text);
  assert.equal(htmlToText(''), '');
  assert.equal(htmlToText(null), '');
  assert.ok(htmlToText('x'.repeat(900)).length <= 600);
});

test('safeBreach ne conserve que les cinq champs surs', () => {
  const safe = safeBreach({
    Name: 'Twitter',
    Title: 'Twitter',
    Domain: 'twitter.com',
    BreachDate: '2022-01-01',
    PwnCount: 6682453,
    Description: '<p>Hello <img src=x onerror=alert(1)></p>',
    IsVerified: true,
    DataClasses: ['Email addresses'],
    LogoPath: 'https://example.test/logo.png',
  });

  assert.deepEqual(Object.keys(safe).sort(), ['breachDate', 'description', 'isVerified', 'pwnCount', 'title']);
  assert.equal(safe.pwnCount, 6682453);
  assert.equal(safe.isVerified, true);
  assert.ok(!JSON.stringify(safe).includes('twitter.com'), 'le domaine ne doit pas sortir');
  assert.ok(!safe.description.includes('<'), safe.description);
  assert.equal(safeBreach({}), null);
  assert.equal(safeBreach(null), null);
});

test('les sources sont enrichies par HIBP sans fuite de champs', async () => {
  leakcheckHandler = () => ({
    status: 200,
    body: {
      success: true,
      found: 2,
      fields: ['email', 'password'],
      sources: sources(['Twitter.com (scraping data)', 'Verifications.io']),
    },
  });
  hibpHandler = (slug) =>
    slug === 'twitter'
      ? {
          status: 200,
          body: {
            Title: 'Twitter',
            Domain: 'twitter.com',
            BreachDate: '2022-01-01',
            PwnCount: 6682453,
            Description: 'In January 2022, <a href="https://example.test">a scraping</a> of Twitter was found.',
            IsVerified: true,
          },
        }
      : { status: 404, body: {} };

  const data = await read(await call('?email=enrich@example.org'));

  assert.equal(data.mode, 'public');
  assert.equal(data.sources[0].hibp.title, 'Twitter');
  assert.equal(data.sources[0].hibp.breachDate, '2022-01-01');
  assert.equal(data.sources[0].hibp.pwnCount, 6682453);
  assert.equal(data.sources[0].hibp.isVerified, true);
  assert.ok(data.sources[0].hibp.description.startsWith('In January 2022'));
  assert.ok(!data.sources[0].hibp.description.includes('<'));
  assert.equal(data.sources[1].hibp, undefined, 'HIBP 404 : fallback silencieux');

  const slugs = hibpCalls.map((entry) => entry.slug);
  assert.ok(slugs.includes('twitter'), slugs.join(','));
  assert.ok(slugs.includes('verifications'));
  assert.equal(hibpCalls[0].headers['User-Agent'], 'Kadohack12-BreachCheck/2.0');
  assert.ok(hibpCalls[0].signal instanceof AbortSignal);
});

test('une erreur HIBP ne casse pas la reponse et n est pas mise en cache', async () => {
  leakcheckHandler = () => ({ status: 200, body: { ...empty, found: 1, sources: sources(['Acme']) } });
  hibpHandler = () => ({ status: 500, body: { error: 'boom' } });

  const first = await read(await call('?email=err1@example.org'));
  assert.equal(first.success, true);
  assert.equal(first.sources[0].hibp, undefined);
  assert.equal(first.sources[0].name, 'Acme');

  const before = hibpCalls.filter((entry) => entry.slug === 'acme').length;
  const second = await read(await call('?email=err2@example.org'));
  const after = hibpCalls.filter((entry) => entry.slug === 'acme').length;

  assert.equal(second.sources[0].hibp, undefined);
  assert.equal(after, before + 1, 'une erreur ne doit pas etre mise en cache 24 h');
});

test('un resultat HIBP positif est mis en cache 24 h', async () => {
  leakcheckHandler = () => ({ status: 200, body: { ...empty, found: 1, sources: sources(['Acme2']) } });
  hibpHandler = (slug) =>
    slug === 'acme2'
      ? { status: 200, body: { Title: 'Acme2', BreachDate: '2020-01-01', PwnCount: 1000, Description: 'ok', IsVerified: false } }
      : { status: 404, body: {} };

  await read(await call('?email=cache1@example.org'));
  const before = hibpCalls.filter((entry) => entry.slug === 'acme2').length;

  const second = await read(await call('?email=cache2@example.org'));
  const after = hibpCalls.filter((entry) => entry.slug === 'acme2').length;

  assert.equal(after, before, 'le second appel doit venir du cache');
  assert.equal(second.sources[0].hibp.title, 'Acme2');
  assert.equal(second.sources[0].hibp.isVerified, false);
});

test('l enrichissement est plafonne a cinq sources', async () => {
  leakcheckHandler = () => ({
    status: 200,
    body: { ...empty, found: 6, sources: sources(['Un', 'Deux', 'Trois', 'Quatre', 'Cinq', 'Six']) },
  });
  hibpHandler = (slug) => ({ status: 200, body: { Title: slug, BreachDate: '2020-01-01', PwnCount: 10, Description: 'x', IsVerified: true } });

  const data = await read(await call('?email=cap@example.org'));

  assert.equal(data.sources.length, 6);
  assert.ok(data.sources.slice(0, 5).every((source) => source.hibp));
  assert.equal(data.sources[5].hibp, undefined);
  assert.equal(hibpCalls.filter((entry) => ['un', 'deux', 'trois', 'quatre', 'cinq', 'six'].includes(entry.slug)).length, 5);
});

test('le cache par e-mail evite de rappeler LeakCheck', async () => {
  leakcheckHandler = () => ({ status: 200, body: { ...empty, found: 1, sources: sources(['CacheTest']) } });
  hibpHandler = () => ({ status: 404, body: {} });

  const before = leakcheckCalls.length;
  await read(await call('?email=cache-me@example.org'));
  const afterFirst = leakcheckCalls.length;
  const cached = await read(await call('?email=CACHE-ME@example.org'));

  assert.equal(afterFirst, before + 1);
  assert.equal(leakcheckCalls.length, afterFirst, 'le second appel doit venir du cache');
  assert.equal(cached.sources[0].name, 'CacheTest');
});

test('un e-mail invalide est refuse avant tout appel amont', async () => {
  const before = leakcheckCalls.length;
  const response = await call('?email=pas-un-email');
  assert.equal(response.status, 400);
  assert.equal((await read(response)).success, false);
  assert.equal(leakcheckCalls.length, before);
});

test('la Public API « Not found » renvoie un resultat vide', async () => {
  leakcheckHandler = () => ({ status: 200, body: { success: false, error: 'Not found' } });
  const data = await read(await call('?email=propre@example.org'));
  assert.deepEqual(data, { success: true, mode: 'public', found: 0, fields: [], sources: [] });
});

test('les erreurs amont sont traduites proprement', async () => {
  leakcheckHandler = () => ({ status: 500, body: { success: false, error: 'boom' } });
  assert.equal((await call('?email=boom@example.org')).status, 502);

  leakcheckHandler = () => ({ status: 200, body: { success: false, error: 'Too many requests, slow down' } });
  const throttled = await call('?email=slow@example.org');
  assert.equal(throttled.status, 429);
  assert.equal(throttled.headers.get('Retry-After'), '60');

  leakcheckHandler = () => ({ status: 200, raw: '<html>oops</html>' });
  assert.equal((await call('?email=html@example.org')).status, 502);
});

test('le mode Pro prend le relais quand une cle est configuree', async () => {
  leakcheckHandler = () => ({ status: 200, body: { ...empty, found: 1, sources: sources(['ProSource']) } });
  hibpHandler = () => ({ status: 404, body: {} });

  const response = await call('?email=pro@example.org', { LEAKCHECK_API_KEY: 'secret-key' });
  const data = await read(response);
  const last = leakcheckCalls.at(-1);

  assert.equal(data.mode, 'pro');
  assert.match(last.url, /^https:\/\/leakcheck\.io\/api\/v2\/query\/pro%40example\.org\?type=email$/);
  assert.equal(last.headers['X-API-Key'], 'secret-key');

  leakcheckHandler = () => ({ status: 400, body: { success: false, error: 'Invalid X-API-Key' } });
  const refused = await call('?email=badkey@example.org', { LEAKCHECK_API_KEY: 'wrong' });
  assert.equal(refused.status, 502);

  leakcheckHandler = () => ({ status: 404, body: { success: false, error: 'Not found' } });
  const missing = await read(await call('?email=absent@example.org', { LEAKCHECK_API_KEY: 'secret-key' }));
  assert.equal(missing.found, 0);
});

test('le quota par IP est applique', async () => {
  leakcheckHandler = () => ({ status: 200, body: empty });

  let blocked = 0;
  for (let index = 0; index < 12; index += 1) {
    const response = await call(`?email=flood${index}@example.net`, { LEAKCHECK_API_KEY: 'k' }, '203.0.113.99');
    if (response.status === 429) blocked += 1;
  }
  assert.equal(blocked, 2);
});

test('le mode gratuit espace les appels amont d au moins une seconde', async () => {
  leakcheckHandler = () => ({ status: 200, body: empty });

  const before = leakcheckCalls.length;
  await call('?email=space1@example.net');
  await call('?email=space2@example.net');

  assert.equal(leakcheckCalls.length, before + 2);
  const gap = leakcheckCalls.at(-1).at - leakcheckCalls.at(-2).at;
  assert.ok(gap >= 1000, `appels trop rapproches : ${gap} ms`);
});
