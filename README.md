<div align="center">

# breach-check

**Vérificateur de fuites de données : un e-mail a-t-il fuité ? Un mot de passe est-il compromis ?**

Gratuit, sans inscription, sans traqueur — et le mot de passe testé ne quitte jamais l'appareil.

[![Démo en ligne](https://img.shields.io/badge/d%C3%A9mo-breach--check.tresorsorkad.workers.dev-38bdf8?style=flat-square)](https://breach-check.tresorsorkad.workers.dev/)
[![CI](https://github.com/kadohack12/breach-check/actions/workflows/ci.yml/badge.svg)](https://github.com/kadohack12/breach-check/actions/workflows/ci.yml)
[![Cloudflare Workers](https://img.shields.io/badge/Cloudflare-Workers%20%2B%20Static%20Assets-f38020?style=flat-square&logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/workers/static-assets/)
[![Zéro dépendance](https://img.shields.io/badge/front-z%C3%A9ro%20d%C3%A9pendance-10b981?style=flat-square)](public/index.html)
[![Licence](https://img.shields.io/badge/licence-GPL--3.0%20OR%20Apache--2.0-10b981?style=flat-square)](LICENSING.md)

[![Aperçu de l'interface](docs/screenshots/accueil-desktop.jpg)](https://breach-check.tresorsorkad.workers.dev/)

</div>

## En une phrase

Deux vérifications, un seul outil de sensibilisation :

1. **E-mail** — l'adresse apparaît-elle dans des violations publiques ou des logs
   d'infostealers ? Les fiches sont enrichies par Have I Been Pwned (nombre de comptes
   touchés, date réelle, description officielle), puis suivies d'un plan d'action.
2. **Mot de passe** — vérification dans Pwned Passwords en **k-anonymat** : seuls les
   5 premiers caractères de l'empreinte SHA-1 quittent le navigateur, la comparaison du
   suffixe est locale. Un générateur de phrases de passe 100 % local complète l'onglet.

Aucun mot de passe n'est affiché, stocké ou transmis au navigateur : l'API ne renvoie que
les noms des sources, leurs dates et la liste des champs exposés.

L'outil se partage (LinkedIn, Facebook, WhatsApp, copie du lien) sans jamais transmettre
l'adresse recherchée ni un résultat : seule l'URL d'accueil est partagée.

> **English** — Breach checker and password exposure tool. Look an email address up in
> public breach data (LeakCheck public API, enriched with Have I Been Pwned metadata), or
> test a password against Pwned Passwords with full k-anonymity: only the first 5
> characters of the SHA-1 hash leave the browser. Static front end served by a Cloudflare
> Worker, zero front-end dependency, no account, no analytics, no cookies. French UI,
> Dual-licensed GPL-3.0-or-later OR Apache-2.0, self-hostable in one command.

## Aperçus

| Résultats d'audit | Onglet mot de passe |
| --- | --- |
| ![Résultats d'audit](docs/screenshots/resultats-desktop.jpg) | ![Onglet mot de passe](docs/screenshots/mot-de-passe-desktop.jpg) |

| Accueil mobile | Bloc de partage |
| --- | --- |
| ![Accueil sur mobile](docs/screenshots/accueil-mobile.jpg) | ![Bloc de partage](docs/screenshots/partage-mobile.jpg) |

## Fonctionnalités

- **Audit e-mail** : registre public LeakCheck (gratuit, sans clé) ou API Pro si
  `LEAKCHECK_API_KEY` est défini, avec cache 5 minutes indexé par SHA-256 de l'adresse.
- **Enrichissement HIBP** : les cinq premières sources récupèrent le nombre de comptes
  touchés, la date réelle et la description officielle.
- **Mot de passe en k-anonymat** : SHA-1 côté navigateur (`crypto.subtle.digest`), envoi du
  seul préfixe de 5 caractères, `Add-Padding` activé, comparaison locale.
- **Générateur de phrases de passe** : 374 mots français, `crypto.getRandomValues` avec
  rejet du biais modulo, entropie affichée en bits.
- **Plan d'action** : rapport copiable, téléchargeable en `.txt` ou envoyé par e-mail, et
  checklist de six gestes concrets (2FA, gestionnaire de mots de passe, sessions actives…).
- **Partage responsable** : LinkedIn, Facebook, WhatsApp et copie du lien, toujours sur
  l'accueil, jamais sur une adresse recherchée.
- **Mobile d'abord** : cibles tactiles de 44 px, aucun débordement horizontal à 390 px.
- **Aperçus sociaux** : Open Graph et Twitter Card absolus, image 1200 × 630.
- **Zéro dépendance front** : un fichier HTML, un module JS, aucune bibliothèque tierce.

## Confidentialité

- Aucune inscription, aucun cookie, aucun outil de mesure d'audience.
- L'e-mail n'apparaît jamais dans une clé de cache : l'index est un SHA-256.
- Le mot de passe ne quitte jamais l'appareil ; seule une empreinte partielle circule.
- Les descriptions HIBP arrivent en texte brut et sont injectées avec `textContent`,
  jamais avec `innerHTML`.
- `public/_headers` applique une CSP stricte (`connect-src 'self' https://api.pwnedpasswords.com`),
  `nosniff`, `frame-ancestors 'none'` et HSTS.

## Architecture

```
src/index.js                  Worker : route GET /api/search, sinon env.ASSETS.fetch()
functions/api/search.js       handler partagé (LeakCheck, cache, rate-limit, HIBP)
public/index.html             interface (HTML + CSS + JS, zéro dépendance)
public/app/password-tools.js  logique pure : SHA-1, k-anonymat, générateur, entropie
public/og-image.png           aperçu social 1200 × 630
public/favicon.svg            icône d'onglet
public/_headers               en-têtes de sécurité des assets statiques
tests/*.test.mjs              tests Node (node:test)
wrangler.toml                 Worker breach-check + [assets] directory = ./public
LICENSE                       texte integral de la GNU GPL v3 (licence principale)
LICENSE-APACHE                texte integral de l Apache License 2.0
LICENSING.md                  double licence, au choix GPL-3.0-or-later ou Apache-2.0
NOTICE                        attribution et copyright (convention Apache)
```

Le site est un **Worker avec Static Assets** (pas un projet Pages) : `src/index.js`
réexporte `onRequestGet` de `functions/api/search.js` et délègue tout le reste à
`env.ASSETS.fetch(request)`. `run_worker_first = ["/api/*"]` garantit que l'API passe
par le Worker, le reste étant servi directement depuis `public/`.

Le front appelle `api/search?email=…` en relatif, donc aucune URL à configurer.

### URL de production

Le site tourne sur **https://breach-check.tresorsorkad.workers.dev/**. Cette URL est écrite
en dur dans `rel="canonical"`, `og:url`, `og:image` / `twitter:image` et les liens de
partage statiques : les aperçus LinkedIn et Facebook pointent donc toujours vers l'adresse
publique, même depuis une préversion.

Pour changer de domaine, remplacer `https://breach-check.tresorsorkad.workers.dev` dans
`public/index.html` ; `tests/worker.test.mjs` vérifie que les balises correspondent bien à
cette constante et échoue sinon.

Le Worker ne sert que `/api/*` (`run_worker_first = ["/api/*"]`), tout le reste passe par la
couche d'assets. `/index.html` y est redirigé en 307 vers `/`.

## Démarrage local

Prérequis : Node.js 20 ou plus récent. Aucune dépendance à installer.

```bash
git clone https://github.com/kadohack12/breach-check.git
cd breach-check
npx wrangler dev          # http://127.0.0.1:8787
```

Aucune variable d'environnement n'est nécessaire : sans clé, la fonction utilise la
**Public API gratuite** de LeakCheck (1 requête/seconde, sans inscription). Pour passer
sur l'API Pro (quotas plus larges, réponses plus complètes), ajouter `LEAKCHECK_API_KEY`
dans Settings → Variables and Secrets, en cochant *Secret* : la fonction bascule seule
sur l'API Pro dès que la variable existe.

```bash
# pour tester le mode Pro en local
echo 'LEAKCHECK_API_KEY=…' > .dev.vars
```

`.dev.vars` est ignoré par git : ne jamais committer la clé.

## API

`GET /api/search?email=<adresse>`

| Cas | Statut | Corps |
| --- | --- | --- |
| Fuite trouvée | 200 | `{"success":true,"mode":"public","found":12,"fields":["email","password"],"sources":[{"name":"…","date":"…","hibp":{"title":"…","breachDate":"…","pwnCount":123,"description":"…","isVerified":true}}]}` |
| Aucune fuite | 200 | `{"success":true,"mode":"public","found":0,"fields":[],"sources":[]}` |
| E-mail invalide | 400 | `{"success":false,"error":"Adresse e-mail invalide."}` |
| Trop de requêtes (IP) | 429 | `{"success":false,"error":"Trop de vérifications…"}` |
| Service saturé (mode gratuit) | 429 | `{"success":false,"error":"Service de vérification saturé…"}` |
| Clé refusée / amont en panne | 502 | `{"success":false,"error":"…"}` |
| Quota Pro épuisé | 503 | `{"success":false,"error":"Quota du service de vérification épuisé."}` |

`mode` vaut `public` (API gratuite, sans clé) ou `pro` (clé configurée).

Les données viennent de LeakCheck : `https://leakcheck.io/api/public?check=<email>` par
défaut, ou `https://leakcheck.io/api/v2/query/<email>` si `LEAKCHECK_API_KEY` est définie.
L'appel est toujours fait côté serveur ; la clé, quand elle existe, ne quitte jamais Cloudflare.

Les **cinq premières sources** sont ensuite enrichies via
`https://haveibeenpwned.com/api/v3/breach/<slug>` (gratuit, sans clé,
`User-Agent: Kadohack12-BreachCheck/2.0`, timeout 1,5 s, budget global 2,5 s, cache 24 h).
Seuls `title`, `breachDate`, `pwnCount`, `description` (HTML converti en texte brut côté
Worker) et `isVerified` sont renvoyés. Un 404, un timeout ou une erreur HIBP laisse la
source intacte : la page retombe alors sur sa description générique. Une erreur n'est
jamais mise en cache (seuls un succès ou un 404 le sont).

## Garde-fous

- Validation stricte de l'adresse avant tout appel amont (aucun coût sur une saisie invalide).
- Limite de 10 vérifications par minute et par IP (mémoire de l'isolate : protège des rafales,
  pas d'un attaquant déterminé — à renforcer avec Durable Objects ou KV si besoin).
- Mode gratuit : les appels amont sont espacés d'au moins 1,1 s pour respecter la limite
  de 1 req/s de la Public API ; au-delà de 3 s d'attente, la requête reçoit un 429 explicite.
- Résultats mis en cache 5 minutes, indexés par un **SHA-256** de l'adresse : l'e-mail
  n'apparaît pas dans les clés de cache.
- Aucun mot de passe en clair ne quitte la fonction : seuls le nombre d'occurrences, les
  noms de sources, leurs dates et les **noms** de champs exposés sont renvoyés, jamais les
  enregistrements bruts.
- Messages d'erreur génériques côté client, détail technique uniquement dans les logs.
- Onglet mot de passe : le mot de passe ne quitte jamais l'appareil. Le navigateur calcule
  son SHA-1 avec `crypto.subtle.digest`, n'envoie que les 5 premiers caractères à
  `api.pwnedpasswords.com` avec `Add-Padding: true`, puis compare le suffixe localement.
  Aucune trace n'est conservée, aucun log, aucun cookie.
- Génération de phrases : `crypto.getRandomValues` avec rejet des valeurs biaisées
  (échantillonnage sans modulo biais), liste de 374 mots français sans accents. L'entropie
  affichée ne compte que le hasard réel (nombre de mots et nombre aléatoire) ; séparateur
  et majuscules sont déterministes et n'ajoutent aucun bit.
- Les descriptions HIBP arrivent en texte brut et sont injectées avec `textContent`,
  jamais avec `innerHTML` : zéro surface XSS.
- En-têtes `_headers` : CSP avec `connect-src 'self' https://api.pwnedpasswords.com`
  (rien d'autre ne peut être contacté), `nosniff`, `frame-ancestors 'none'`, HSTS.
  `og-image.png` et `favicon.svg` sont servis par la couche d'assets avec leur type MIME
  (`image/png`, `image/svg+xml`) et un cache d'une semaine.
- Partage social : les boutons LinkedIn, Facebook et WhatsApp sont construits à
  l'exécution depuis `location.origin`, avec `new URL('/', origin)` — un lien profond, une
  ancre ou un `?email=…` ne peuvent donc jamais fuiter dans un partage. WhatsApp utilise
  `https://wa.me/?text=` avec un message fixe suivi de l'URL d'accueil. Liens externes en
  `target="_blank" rel="noopener noreferrer"`.

## Tests

```bash
node --test 'tests/*.test.mjs'
```

34 tests, exécutés par GitHub Actions à chaque push et chaque pull request (`.github/workflows/ci.yml`).

- `tests/search.test.mjs` : modes gratuit/Pro, cache SHA-256, quota par IP, espacement
  amont, traduction des erreurs, enrichissement HIBP (champs sûrs, nettoyage HTML,
  fallback 404/500, cache 24 h, plafond de 5 sources).
- `tests/password-tools.test.mjs` : liste de mots, entropie, seuils de robustesse,
  générateur, rejet du biais modulo, SHA-1, parsing des réponses Pwned Passwords
  (padding à zéro ignoré), repli sans `Add-Padding`, formatage français des comptes.
- `tests/worker.test.mjs` : balises sociales absolues sur l'URL de production, liens de
  partage statiques, image sociale réellement en 1200 × 630, favicon dimensionné, routage
  `/api/search` (slash final, 405 + `Allow`), racine et assets servis tels quels.

## Déploiement

```bash
npx wrangler deploy
```

Le nom du Worker est `breach-check` (`wrangler.toml`). La configuration `[assets]`
embarque `public/` et expose le binding `ASSETS`. Un push sur `main` déclenche aussi le
build **Workers Builds** configuré sur le dépôt.

`public/_headers` est bien pris en charge par Workers Static Assets (vérifié avec
`wrangler dev` : les règles CSP/HSTS sont appliquées aux réponses statiques). Les
réponses du Worker posent leurs propres en-têtes (`Cache-Control: no-store`).

## Limites assumées

- Le registre interrogé n'est pas exhaustif : l'absence de résultat ne prouve pas l'absence de fuite.
- Un mot de passe absent de Pwned Passwords n'est pas forcément solide : la page le rappelle
  et signale les mots de passe de moins de 12 caractères.
- Le rapprochement LeakCheck → HIBP se fait par nom de source : les noms très génériques ou
  absents de HIBP (ex. `Verifications.io`) restent sans enrichissement.
- L'outil est un support de sensibilisation, pas un audit de sécurité.

## Contribuer

Les issues et pull requests sont bienvenues : correction de traduction, nouveau mot dans la
liste du générateur, meilleure heuristique de rapprochement HIBP, ou renforcement du
rate-limit. Lancer `node --test 'tests/*.test.mjs'` avant de proposer une modification.

## Mots-clés

`fuite de données` · `data breach checker` · `have i been pwned` · `pwned passwords` ·
`k-anonymat` · `k-anonymity` · `infostealer` · `stealer logs` · `credential stuffing` ·
`OSINT` · `cybersécurité` · `sécurité des mots de passe` · `Cloudflare Workers` ·
`static site` · `sans tracking` · `RGPD`

## Licence et contact

Copyright (c) 2026 kadohack12.

Le code est distribué sous **double licence** : vous choisissez, à l'usage ou à la
redistribution, l'une ou l'autre de ces deux licences.

| Licence | Texte | Pourquoi la choisir |
| --- | --- | --- |
| **GPL-3.0-or-later** | [LICENSE](LICENSE) | Toute version dérivée distribuée reste libre : le code ne peut pas être rebasculé en propriétaire. |
| **Apache-2.0** | [LICENSE-APACHE](LICENSE-APACHE) | Permissive, compatible avec la plupart des projets d'entreprise, avec une concession de brevet explicite. |

Identifiant SPDX de l'ensemble : `GPL-3.0-or-later OR Apache-2.0`. Le fichier
[LICENSING.md](LICENSING.md) reprend cette double licence, [NOTICE](NOTICE) porte l'attribution
demandée par Apache, et les fichiers source commencent par l'en-tête
`SPDX-License-Identifier: GPL-3.0-or-later OR Apache-2.0`.

Le logiciel est fourni « en l'état », sans garantie. Les données affichées proviennent de
services tiers (LeakCheck, Have I Been Pwned, Pwned Passwords) et restent soumises à leurs
propres conditions d'utilisation.

Projet de sensibilisation de [kadohack12](https://github.com/kadohack12) — Purple Team,
Reverse & Ethical Hacking.
Contact : kadohack12@proton.me · Démo : https://breach-check.tresorsorkad.workers.dev/
