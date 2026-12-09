# kiwi-print-heartbeat

Worker planifié (chaque minute) qui appelle `POST /api/print/heartbeat`. La
logique vit dans `functions/api/print/_heartbeat.js` : pont muet en plein
service, ticket réclamé jamais acquitté, ticket en attente que personne ne
prend. Chaque signal ouvre une tâche dans la console (une par commerce et par
journée) et envoie le courriel d'alerte à l'ouverture.

Mise en service, une fois (le même secret des deux côtés, 32 caractères au moins) :

```bash
openssl rand -hex 32
npx wrangler pages secret put PRINT_WATCH_SECRET --project-name kiwi
npx wrangler secret put PRINT_WATCH_SECRET -c workers/print-heartbeat/wrangler.toml
npx wrangler deploy -c workers/print-heartbeat/wrangler.toml
```

Sans le secret côté Pages, la route répond 401 et rien ne se passe.
Vérifier : `curl https://kiwi-print-heartbeat.<compte>.workers.dev/health`.
