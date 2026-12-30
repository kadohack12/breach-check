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
4. Settings → Environment variables → ajouter `LEAKCHECK_API_KEY` (production **et** preview),
   en cochant *Encrypt*.
5. Save and Deploy. Chaque `git push` sur `main` redéploie automatiquement.

Déploiement manuel (sans intégration Git) :

```bash
npx wrangler pages deploy public
```

Développement local :

```bash
echo 'LEAKCHECK_API_KEY=…' > .dev.vars
npx wrangler pages dev public
```

`.dev.vars` est ignoré par git : ne jamais committer la clé.

## API

`GET /api/search?email=<adresse>`

| Cas | Statut | Corps |
| --- | --- | --- |
| Fuite trouvée | 200 | `{"success":true,"found":12,"fields":["email","password"],"sources":[{"name":"…","date":"…"}]}` |
| Aucune fuite | 200 | `{"success":true,"found":0,"fields":[],"sources":[]}` |
| E-mail invalide | 400 | `{"success":false,"error":"Adresse e-mail invalide."}` |
| Trop de requêtes (IP) | 429 | `{"success":false,"error":"Trop de vérifications…"}` |
| Clé absente ou refusée | 503 / 502 | `{"success":false,"error":"…"}` |

Les données viennent de l'API [LeakCheck](https://leakcheck.io/api_s) (`/api/v2/query/<email>`),
appelée côté serveur avec la clé `LEAKCHECK_API_KEY`. La clé ne quitte jamais Cloudflare.

## Garde-fous

- Validation stricte de l'adresse avant tout appel amont (aucun coût sur une saisie invalide).
- Limite de 10 vérifications par minute et par IP (mémoire de l'isolate : protège des rafales,
  pas d'un attaquant déterminé — à renforcer avec Durable Objects ou KV si besoin).
- Résultats mis en cache 5 minutes, indexés par un **SHA-256** de l'adresse : l'e-mail
  n'apparaît pas dans les clés de cache.
- Messages d'erreur génériques côté client, détail technique uniquement dans les logs.
- En-têtes `_headers` : CSP, `nosniff`, `frame-ancestors 'none'`, HSTS.

## Limites assumées

- Le registre interrogé n'est pas exhaustif : l'absence de résultat ne prouve pas l'absence de fuite.
- L'outil est un support de sensibilisation, pas un audit de sécurité.

## Licence et contact

Projet de sensibilisation de [kadohack12](https://github.com/kadohack12) — Purple Team.
Contact : kadohack12@proton.me
