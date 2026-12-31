import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import worker from '../src/index.js';

const SITE_URL = 'https://breach-check.tresorsorkad.workers.dev';
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const assetsStub = (body = 'asset', type = 'text/plain; charset=utf-8') => {
  const calls = [];
  return {
    calls,
    async fetch(request) {
      calls.push(new URL(request.url).pathname);
      return new Response(body, { headers: { 'Content-Type': type } });
    },
  };
};

// Doit rester identique au message construit par initShare() dans public/index.html.
const WHATSAPP_TEXT = (url) =>
  [
    "J'ai testé si mon e-mail ou mon mot de passe avait fuité sur internet… et franchement, vérifie aussi les tiens.",
    '',
    "C'est 100 % gratuit, sans inscription et rien n'est enregistré :",
    url,
    '',
    'Pense à transférer à un proche ou dans un groupe — ça peut éviter un piratage.',
  ].join('\n');

const ctx = { waitUntil() {} };
const get = (path, origin = 'https://breach-check.tresorsorkad.workers.dev') => new Request(new URL(path, origin));

test('les balises sociales portent l URL de production, en absolu', () => {
  assert.ok(!html.includes('__SITE_URL__'), 'aucun jeton ne doit rester');

  for (const expected of [
    `<link rel="canonical" href="${SITE_URL}/">`,
    `<meta property="og:url" content="${SITE_URL}/">`,
    `<meta property="og:image" content="${SITE_URL}/og-image.png">`,
    `<meta name="twitter:image" content="${SITE_URL}/og-image.png">`,
  ]) {
    assert.ok(html.includes(expected), expected);
  }

  assert.ok(html.includes('content="summary_large_image"'));
  assert.ok(html.includes('<meta property="og:image:width" content="1200">'));
  assert.ok(html.includes('<meta property="og:image:height" content="630">'));
});

test('les liens de partage statiques visent l accueil de production', () => {
  assert.ok(html.includes(`https://www.linkedin.com/sharing/share-offsite/?url=${SITE_URL}/`));
  assert.ok(html.includes(`https://www.facebook.com/sharer/sharer.php?u=${SITE_URL}/`));

  const whatsapp = `https://wa.me/?text=${encodeURIComponent(WHATSAPP_TEXT(`${SITE_URL}/`))}`;
  assert.ok(html.includes(whatsapp), whatsapp);
  assert.ok(!WHATSAPP_TEXT(SITE_URL).includes('@'), 'aucune adresse e-mail dans le message');

  assert.ok(html.includes('rel="noopener noreferrer"'));
});

test('l accroche de la barre de partage est presente', () => {
  assert.ok(html.includes('<h2 class="share-title">Protégez aussi vos proches</h2>'));
  assert.ok(
    html.includes(
      'Beaucoup de gens ignorent que leurs identifiants ont fuité. Un partage peut leur éviter un piratage — gratuit, sans compte et 100 % privé.',
    ),
  );
  assert.ok(html.includes("Seul le lien de l'outil est partagé"));
});

test('l image sociale est un PNG 1200 x 630', () => {
  const png = readFileSync(new URL('../public/og-image.png', import.meta.url));

  assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', 'signature PNG');
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  assert.ok(png.length > 10_000 && png.length < 1_000_000, `taille inattendue : ${png.length}`);
});

test('le favicon est un SVG dimensionne', () => {
  const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8');

  assert.ok(svg.trimStart().startsWith('<svg'));
  assert.ok(svg.includes('width="64"') && svg.includes('height="64"'));
});

test('la racine est servie par les assets sans reecriture', async () => {
  const ASSETS = assetsStub(html, 'text/html; charset=utf-8');
  const response = await worker.fetch(get('/'), { ASSETS }, ctx);

  assert.equal(response.status, 200);
  assert.deepEqual(ASSETS.calls, ['/']);
  assert.ok((await response.text()).includes(SITE_URL));
});

test('les assets non HTML passent par les assets', async () => {
  const ASSETS = assetsStub('PNG', 'image/png');
  const response = await worker.fetch(get('/og-image.png'), { ASSETS }, ctx);

  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/png');
  assert.deepEqual(ASSETS.calls, ['/og-image.png']);
});

test('la route API accepte le slash final et refuse les autres methodes', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ success: false, error: 'Not found' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  globalThis.caches = { default: { async match() { return undefined; }, async put() {} } };

  try {
    const ASSETS = assetsStub();
    const ok = await worker.fetch(get('/api/search?email=route@example.org'), { ASSETS }, ctx);
    assert.equal(ok.status, 200);
    assert.equal((await ok.json()).mode, 'public');
    assert.deepEqual(ASSETS.calls, [], "l'API ne doit pas toucher aux assets");

    const slash = await worker.fetch(get('/api/search/?email=slash@example.org'), { ASSETS }, ctx);
    assert.equal(slash.status, 200);

    const post = await worker.fetch(
      new Request(new URL('/api/search', 'https://x.workers.dev'), { method: 'POST' }),
      { ASSETS },
      ctx,
    );
    assert.equal(post.status, 405);
    assert.equal(post.headers.get('Allow'), 'GET');
    assert.equal((await post.json()).success, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('une page inconnue est laissee aux assets', async () => {
  const ASSETS = assetsStub('introuvable', 'text/plain; charset=utf-8');
  const response = await worker.fetch(get('/inconnu'), { ASSETS }, ctx);

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'introuvable');
});
