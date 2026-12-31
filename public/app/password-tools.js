// SPDX-License-Identifier: GPL-3.0-or-later OR Apache-2.0
// Copyright (c) 2026 kadohack12

// Logique pure (aucun accès au DOM) : testable sous Node et utilisable telle
// quelle dans la page. Le mot de passe ne sort jamais de l'appareil : seule
// l'empreinte SHA-1 tronquée à 5 caractères est envoyée à Pwned Passwords.

export const WORDS = Object.freeze([
  'abeille', 'agneau', 'aigle', 'ane', 'araignee', 'autruche', 'baleine', 'belette',
  'bison', 'blaireau', 'buffle', 'cafard', 'cameleon', 'canard', 'castor', 'chat',
  'cheval', 'chevre', 'chien', 'chouette', 'cigogne', 'coccinelle', 'coq', 'corbeau',
  'cygne', 'dauphin', 'dindon', 'ecureuil', 'elephant', 'escargot', 'faucon', 'fourmi',
  'grenouille', 'herisson', 'hibou', 'hirondelle', 'lapin', 'lezard', 'libellule', 'lievre',
  'loup', 'mouton', 'oie', 'ours', 'papillon', 'perroquet', 'pigeon', 'poisson',
  'poney', 'poule', 'poussin', 'renard', 'requin', 'sanglier', 'souris', 'taupe',
  'tigre', 'tortue', 'vache', 'zebre', 'arbre', 'branche', 'brume', 'cascade',
  'cerise', 'champ', 'champignon', 'chene', 'ciel', 'colline', 'comete', 'coquillage',
  'corail', 'cristal', 'desert', 'eclair', 'etang', 'falaise', 'feuille', 'fleur',
  'fleuve', 'foret', 'foudre', 'galet', 'glace', 'gravier', 'grotte', 'herbe',
  'ile', 'jardin', 'lac', 'lagon', 'lumiere', 'lune', 'marais', 'mer',
  'montagne', 'neige', 'nuage', 'oasis', 'ocean', 'ombre', 'orage', 'plage',
  'plaine', 'pluie', 'prairie', 'riviere', 'rocher', 'roseau', 'sable', 'saison',
  'sentier', 'soleil', 'tempete', 'terre', 'vallee', 'vent', 'verger', 'volcan',
  'assiette', 'balai', 'banc', 'bocal', 'bol', 'boussole', 'brique', 'bureau',
  'cadenas', 'cahier', 'caisse', 'calendrier', 'canape', 'carnet', 'casserole', 'chaise',
  'chandelle', 'chapeau', 'chiffon', 'cle', 'cloche', 'coffre', 'couteau', 'crayon',
  'cuillere', 'drap', 'echarpe', 'enveloppe', 'eponge', 'etagere', 'fenetre', 'flacon',
  'fourchette', 'galerie', 'guitare', 'horloge', 'lampe', 'lanterne', 'livre', 'malle',
  'marmite', 'miroir', 'montre', 'mur', 'nappe', 'oreiller', 'panier', 'papier',
  'parapluie', 'peigne', 'peinture', 'pelle', 'pendule', 'plaque', 'plume', 'poele',
  'porte', 'rideau', 'robinet', 'sac', 'savon', 'tabouret', 'tapis', 'tiroir',
  'toile', 'valise', 'verre', 'violon', 'abricot', 'amande', 'ananas', 'avocat',
  'banane', 'beurre', 'biscuit', 'cafe', 'caramel', 'cereale', 'chocolat', 'citron',
  'compote', 'confiture', 'crepe', 'farine', 'fraise', 'fromage', 'fruit', 'gateau',
  'huile', 'legume', 'miel', 'noisette', 'noix', 'orange', 'pain', 'pasteque',
  'poire', 'pomme', 'potiron', 'raisin', 'riz', 'salade', 'sucre', 'the',
  'tomate', 'vanille', 'yaourt', 'atelier', 'avenue', 'bibliotheque', 'boulevard', 'cabane',
  'camping', 'chateau', 'cinema', 'cirque', 'ecole', 'eglise', 'escalier', 'ferme',
  'fontaine', 'gare', 'grange', 'grenier', 'hopital', 'hotel', 'marche', 'maison',
  'moulin', 'musee', 'palais', 'parc', 'passage', 'place', 'pont', 'port',
  'quai', 'quartier', 'route', 'rue', 'stade', 'theatre', 'tour', 'usine',
  'village', 'ville', 'zoo', 'aider', 'aimer', 'aller', 'apprendre', 'arriver',
  'attendre', 'batir', 'boire', 'bouger', 'cacher', 'calculer', 'chanter', 'chercher',
  'choisir', 'coller', 'compter', 'courir', 'couper', 'creuser', 'danser', 'dessiner',
  'dire', 'dormir', 'ecouter', 'ecrire', 'envoyer', 'fermer', 'finir', 'garder',
  'glisser', 'jouer', 'laver', 'lire', 'marcher', 'melanger', 'monter', 'nager',
  'noter', 'ouvrir', 'parler', 'partir', 'peindre', 'penser', 'plier', 'poser',
  'pousser', 'prendre', 'preparer', 'ranger', 'regarder', 'repondre', 'rever', 'rouler',
  'sauter', 'semer', 'sonner', 'sortir', 'suivre', 'tomber', 'tourner', 'trouver',
  'vendre', 'venir', 'viser', 'voir', 'voyager', 'agile', 'aimable', 'ancien',
  'beau', 'bon', 'brave', 'calme', 'chaud', 'clair', 'courageux', 'doux',
  'droit', 'epais', 'etroit', 'froid', 'grand', 'heureux', 'joli', 'large',
  'leger', 'lent', 'long', 'lourd', 'mince', 'mou', 'neuf', 'noir',
  'nouveau', 'petit', 'plat', 'propre', 'rapide', 'rond', 'rouge', 'sale',
  'simple', 'souple', 'tendre', 'vert', 'vieux', 'vif',
]);

const UINT32_RANGE = 0x1_0000_0000;
const NUMBER_MIN = 1000;
const NUMBER_RANGE = 9000;
const MIN_WORDS = 4;
const MAX_WORDS = 6;

function cryptoRandomUint32() {
  const buffer = new Uint32Array(1);
  crypto.getRandomValues(buffer);
  return buffer[0];
}

// Rejection sampling: values above the last complete multiple of `max` are
// discarded so every index keeps the same probability (no modulo bias).
export function randomInt(max, random = cryptoRandomUint32) {
  if (!Number.isInteger(max) || max <= 0) throw new RangeError('max doit être un entier positif');
  const limit = Math.floor(UINT32_RANGE / max) * max;
  let value = random();
  while (value >= limit) value = random();
  return value % max;
}

function normalizeOptions({ wordCount = 5, separator = '-', capitalize = false, addNumber = false } = {}) {
  const count = Number(wordCount);
  return {
    wordCount: Number.isFinite(count) ? Math.min(MAX_WORDS, Math.max(MIN_WORDS, Math.trunc(count))) : 5,
    separator: typeof separator === 'string' && separator.length <= 3 ? separator : '-',
    capitalize: capitalize === true,
    addNumber: addNumber === true,
  };
}

export function generatePassphrase(options = {}, random = cryptoRandomUint32) {
  const { wordCount, separator, capitalize, addNumber } = normalizeOptions(options);
  const parts = [];

  for (let index = 0; index < wordCount; index += 1) {
    let word = WORDS[randomInt(WORDS.length, random)];
    if (capitalize) word = word.charAt(0).toUpperCase() + word.slice(1);
    parts.push(word);
  }

  if (addNumber) parts.push(String(NUMBER_MIN + randomInt(NUMBER_RANGE, random)));
  return parts.join(separator);
}

// Capitalisation and separator are deterministic choices, so they add no
// entropy; only the word count and the random number do.
export function entropyBits(options = {}) {
  const { wordCount, addNumber } = normalizeOptions(options);
  const words = wordCount * Math.log2(WORDS.length);
  const number = addNumber ? Math.log2(NUMBER_RANGE) : 0;
  return words + number;
}

export function strengthFor(bits) {
  if (!Number.isFinite(bits)) return { label: 'Inconnue', level: 'unknown' };
  if (bits >= 60) return { label: 'Très solide', level: 'strong' };
  if (bits >= 45) return { label: 'Solide', level: 'good' };
  return { label: 'Correct', level: 'ok' };
}

export async function sha1Hex(text) {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Padding lines use a zero count and must not be reported as exposures.
export function parseRange(text) {
  const counts = new Map();
  for (const line of String(text).split('\n')) {
    const [suffix, rawCount] = line.trim().split(':');
    if (!suffix || !rawCount) continue;
    const count = Number.parseInt(rawCount, 10);
    if (!Number.isFinite(count) || count <= 0) continue;
    counts.set(suffix.toUpperCase(), count);
  }
  return counts;
}

export async function pwnedCount(password, { fetchImpl = globalThis.fetch, timeoutMs = 8000, addPadding = true } = {}) {
  if (typeof password !== 'string' || password.length === 0) throw new TypeError('mot de passe requis');

  const hash = await sha1Hex(password);
  const prefix = hash.slice(0, 5);
  const suffix = hash.slice(5);
  const url = `https://api.pwnedpasswords.com/range/${prefix}`;

  const request = (withPadding) =>
    fetchImpl(url, {
      headers: withPadding ? { 'Add-Padding': 'true' } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });

  let response;
  try {
    response = await request(addPadding);
  } catch (error) {
    if (!addPadding) throw error;
    // A refused CORS preflight makes the padded request throw: retry plainly.
    response = await request(false);
  }

  if (!response.ok) throw new Error(`pwned_passwords_${response.status}`);

  const counts = parseRange(await response.text());
  return { prefix, suffix, count: counts.get(suffix) ?? 0 };
}

export function formatCountFr(value) {
  if (!Number.isFinite(value) || value <= 0) return '';
  const short = (scaled, unit) => `${scaled.toFixed(1).replace('.', ',').replace(',0', '')} ${unit}`;
  if (value >= 1e9) return short(value / 1e9, 'Md');
  if (value >= 1e6) return short(value / 1e6, 'M');
  if (value >= 1e4) return short(value / 1e3, 'k');
  return String(Math.round(value));
}
