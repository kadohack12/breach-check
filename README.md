# breach-check

Vérificateur de fuites de données pour la sensibilisation, en deux onglets :

1. **E-mail** — l'adresse apparaît-elle dans des violations publiques ou des logs
   d'infostealers ? Les fiches sont enrichies par HIBP (nombre de comptes touchés, date
   réelle, description officielle), puis suivies d'un plan d'action.
2. **Mot de passe** — vérification dans Pwned Passwords en **k-anonymat** : seuls les
   5 premiers caractères de l'empreinte SHA-1 quittent le navigateur, la comparaison du
   suffixe est locale. Un générateur de phrases de passe 100 % local complète l'onglet.

Aucun mot de passe n'est affiché, stocké ou transmis au navigateur : l'API ne renvoie que
les noms des sources, leurs dates et la liste des champs exposés.

L'outil se partage (LinkedIn, Facebook, WhatsApp, copie du lien) sans jamais transmettre
l'adresse recherchée ni un résultat : seule l'URL d'accueil est partagée.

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

## Déploiement

Aucune variable d'environnement n'est nécessaire : sans clé, la fonction utilise la
**Public API gratuite** de LeakCheck (1 requête/seconde, sans inscription). Pour passer
sur l'API Pro (quotas plus larges, réponses plus complètes), ajouter `LEAKCHECK_API_KEY`
dans Settings → Variables and Secrets, en cochant *Secret* : la fonction bascule seule
sur l'API Pro dès que la variable existe.

```bash
npx wrangler deploy
```

Le nom du Worker est `breach-check` (`wrangler.toml`). La configuration `[assets]`
embarque `public/` et expose le binding `ASSETS`.

Développement local :

```bash
npx wrangler dev
# pour tester le mode Pro :
echo 'LEAKCHECK_API_KEY=…' > .dev.vars
```

`.dev.vars` est ignoré par git : ne jamais committer la clé.

`public/_headers` est bien pris en charge par Workers Static Assets (vérifié avec
`wrangler dev` : les règles CSP/HSTS sont appliquées aux réponses statiques). Les
réponses du Worker posent leurs propres en-têtes (`Cache-Control: no-store`).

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

- `tests/search.test.mjs` : modes gratuit/Pro, cache SHA-256, quota par IP, espacement
  amont, traduction des erreurs, enrichissement HIBP (champs sûrs, nettoyage HTML,
  fallback 404/500, cache 24 h, plafond de 5 sources).
- `tests/password-tools.test.mjs` : liste de mots, entropie, seuils de robustesse,
  générateur, rejet du biais modulo, SHA-1, parsing des réponses Pwned Passwords
  (padding à zéro ignoré), repli sans `Add-Padding`, formatage français des comptes.
- `tests/worker.test.mjs` : balises sociales absolues sur l'URL de production, liens de
  partage statiques, image sociale réellement en 1200 × 630, favicon dimensionné, routage
  `/api/search` (slash final, 405 + `Allow`), racine et assets servis tels quels.

## Limites assumées

- Le registre interrogé n'est pas exhaustif : l'absence de résultat ne prouve pas l'absence de fuite.
- Un mot de passe absent de Pwned Passwords n'est pas forcément solide : la page le rappelle
  et signale les mots de passe de moins de 12 caractères.
- Le rapprochement LeakCheck → HIBP se fait par nom de source : les noms très génériques ou
  absents de HIBP (ex. `Verifications.io`) restent sans enrichissement.
- L'outil est un support de sensibilisation, pas un audit de sécurité.

## Licence et contact

Projet de sensibilisation de [kadohack12](https://github.com/kadohack12) — Purple Team.
Contact : kadohack12@proton.me
