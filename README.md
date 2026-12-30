# breach-check

Vérificateur de fuites de données pour la sensibilisation : on saisit une adresse e-mail,
le site indique si elle apparaît dans des violations publiques ou des logs d'infostealers,
puis propose un plan d'action (2FA, gestionnaire de mots de passe, sessions actives…).

Aucun mot de passe n'est affiché, stocké ou transmis au navigateur : l'API ne renvoie que
les noms des sources, leurs dates et la liste des champs exposés.

## Architecture

```
public/index.html      interface statique (HTML + CSS + JS, zéro dépendance)
public/_headers        en-têtes de sécurité servis par Cloudflare
functions/api/search.js  Pages Function : GET /api/search?email=…
wrangler.toml          configuration du projet Cloudflare Pages
```

Le front appelle `api/search?email=…` en relatif, donc aucune URL à configurer.

## Déploiement sur Cloudflare Pages

1. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git.
2. Sélectionner le dépôt `kadohack12/breach-check`, branche `main`.
3. Framework preset : **None**. Build command : vide. Build output directory : `public`.
4. Save and Deploy. Chaque `git push` sur `main` redéploie automatiquement.

Aucune variable d'environnement n'est nécessaire : sans clé, la fonction utilise la
**Public API gratuite** de LeakCheck (1 requête/seconde, sans inscription). Pour passer
sur l'API Pro (quotas plus larges, réponses plus complètes), ajouter `LEAKCHECK_API_KEY`
dans Settings → Environment variables, en cochant *Encrypt* : la fonction bascule seule
sur l'API Pro dès que la variable existe.

Déploiement manuel (sans intégration Git) :

```bash
npx wrangler pages deploy public
```

Développement local :

```bash
npx wrangler pages dev public
# pour tester le mode Pro :
echo 'LEAKCHECK_API_KEY=…' > .dev.vars
```

`.dev.vars` est ignoré par git : ne jamais committer la clé.

## API

`GET /api/search?email=<adresse>`

| Cas | Statut | Corps |
| --- | --- | --- |
| Fuite trouvée | 200 | `{"success":true,"mode":"public","found":12,"fields":["email","password"],"sources":[{"name":"…","date":"…"}]}` |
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
- En-têtes `_headers` : CSP (styles/scripts inline et polices Google Fonts de la page,
  rien d'autre), `nosniff`, `frame-ancestors 'none'`, HSTS.

## Limites assumées

- Le registre interrogé n'est pas exhaustif : l'absence de résultat ne prouve pas l'absence de fuite.
- L'outil est un support de sensibilisation, pas un audit de sécurité.

## Licence et contact

Projet de sensibilisation de [kadohack12](https://github.com/kadohack12) — Purple Team.
Contact : kadohack12@proton.me
