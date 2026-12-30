import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WORDS,
  randomInt,
  generatePassphrase,
  entropyBits,
  strengthFor,
  sha1Hex,
  parseRange,
  pwnedCount,
  formatCountFr,
} from '../public/app/password-tools.js';

const PASSWORD = 'password123';
const SHA1 = 'CBFDAC6008F9CAB4083784CBD1874F76618D2A97';
const PREFIX = SHA1.slice(0, 5);
const SUFFIX = SHA1.slice(5);

test('la liste de mots est utilisable telle quelle', () => {
  assert.ok(WORDS.length >= 256, `liste trop courte : ${WORDS.length}`);
  assert.equal(new Set(WORDS).size, WORDS.length, 'aucun doublon');
  for (const word of WORDS) assert.match(word, /^[a-z]+$/, `mot non conforme : ${word}`);
});

test('l entropie suit la taille de la liste, le nombre de mots et le nombre aleatoire', () => {
  const perWord = Math.log2(WORDS.length);

  assert.equal(entropyBits({ wordCount: 4 }), 4 * perWord);
  assert.equal(entropyBits({ wordCount: 6 }), 6 * perWord);
  assert.equal(entropyBits({ wordCount: 5, addNumber: true }), 5 * perWord + Math.log2(9000));

  // Le separateur et les majuscules sont deterministes : aucun bit de plus.
  assert.equal(entropyBits({ wordCount: 5, separator: '.', capitalize: true }), 5 * perWord);

  assert.ok(entropyBits({ wordCount: 6 }) > entropyBits({ wordCount: 5 }));
  assert.ok(entropyBits({ wordCount: 5, addNumber: true }) > entropyBits({ wordCount: 5 }));
});

test('les libelles de robustesse suivent les seuils', () => {
  assert.equal(strengthFor(34.2).label, 'Correct');
  assert.equal(strengthFor(42.7).label, 'Correct');
  assert.equal(strengthFor(51.3).label, 'Solide');
  assert.equal(strengthFor(64.4).label, 'Très solide');
  assert.equal(strengthFor(Number.NaN).label, 'Inconnue');
});

test('la phrase generee respecte les options', () => {
  const phrase = generatePassphrase({ wordCount: 4, separator: '.', capitalize: true, addNumber: true });
  const parts = phrase.split('.');
  assert.equal(parts.length, 5, 'quatre mots plus le nombre');
  assert.match(parts.at(-1), /^\d{4}$/);

  for (const word of parts.slice(0, -1)) {
    assert.equal(word[0], word[0].toUpperCase());
    assert.ok(WORDS.includes(word.toLowerCase()), `mot hors liste : ${word}`);
  }

  assert.equal(generatePassphrase({ wordCount: 6, separator: ' ' }).split(' ').length, 6);
  assert.equal(generatePassphrase({ wordCount: 99 }).split('-').length, 6, 'borne haute');
  assert.equal(generatePassphrase({ wordCount: 1 }).split('-').length, 4, 'borne basse');
});

test('randomInt rejette les valeurs qui introduiraient un biais', () => {
  // 2^32 n'est pas un multiple de 3 : 4294967295 doit etre rejete.
  const sequence = [4294967295, 7];
  let index = 0;
  const value = randomInt(3, () => sequence[index++]);
  assert.equal(index, 2, 'la valeur rejetee doit declencher un nouveau tirage');
  assert.equal(value, 1);
  assert.throws(() => randomInt(0), RangeError);
});

test('sha1Hex calcule l empreinte attendue', async () => {
  assert.equal(await sha1Hex(PASSWORD), SHA1);
});

test('parseRange ignore les lignes de remplissage a zero', () => {
  const counts = parseRange(`0018A45C4D1DEF81644B54AB7F969B88D65:0\r\n${SUFFIX}:42\r\nbadline`);
  assert.equal(counts.get(SUFFIX), 42);
  assert.equal(counts.size, 1);
});

test('pwnedCount n envoie que le prefixe et compare le suffixe localement', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return new Response(`0018A45C4D1DEF81644B54AB7F969B88D65:0\r\n${SUFFIX}:42\r\n`, { status: 200 });
  };

  const result = await pwnedCount(PASSWORD, { fetchImpl });

  assert.equal(result.prefix, PREFIX);
  assert.equal(result.count, 42);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://api.pwnedpasswords.com/range/${PREFIX}`);
  assert.equal(calls[0].init.headers['Add-Padding'], 'true');
  assert.ok(calls[0].init.signal instanceof AbortSignal);
  assert.ok(!JSON.stringify(calls).includes(PASSWORD), 'le mot de passe ne doit jamais partir');
});

test('pwnedCount renvoie zero quand le suffixe est absent', async () => {
  const fetchImpl = async () => new Response('AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:12\r\n', { status: 200 });
  assert.equal((await pwnedCount(PASSWORD, { fetchImpl })).count, 0);
});

test('pwnedCount retente sans Add-Padding si la requete echoue', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(init.headers);
    if (calls.length === 1) throw new TypeError('preflight refused');
    return new Response(`${SUFFIX}:7\r\n`, { status: 200 });
  };

  const result = await pwnedCount(PASSWORD, { fetchImpl });
  assert.equal(result.count, 7);
  assert.equal(calls.length, 2);
  assert.equal(calls[1]['Add-Padding'], undefined);
});

test('pwnedCount propage une erreur de service', async () => {
  const fetchImpl = async () => new Response('nope', { status: 503 });
  await assert.rejects(() => pwnedCount(PASSWORD, { fetchImpl }), /pwned_passwords_503/);
});

test('formatCountFr abrege en francais', () => {
  assert.equal(formatCountFr(950), '950');
  assert.equal(formatCountFr(6682453), '6,7 M');
  assert.equal(formatCountFr(40960499), '41 M');
  assert.equal(formatCountFr(152000000), '152 M');
  assert.equal(formatCountFr(2400000000), '2,4 Md');
  assert.equal(formatCountFr(0), '');
});
