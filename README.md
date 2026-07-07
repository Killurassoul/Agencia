# AgencIA

Plateforme web pour creer, estimer, tester et deployer des agents IA e-commerce.

Cette version remplace l'ancien build Electron incomplet par une app deployable:

- frontend React/Vite simple et intuitif;
- backend Express pret production;
- persistance Supabase;
- reponses IA via Anthropic, OpenAI ou Gemini selon le modele choisi;
- estimateur de couts IA avant creation d'agent;
- dashboard financier: revenus, couts reels, couts prevus, profit brut et marge;
- widget Shopify/public via `<script>`;
- configuration Railway avec Dockerfile et healthcheck.

## Operateur recommande

Choix recommande: Railway.

Pourquoi: l'app est une seule application Node qui sert a la fois l'API et le frontend, avec des secrets, un healthcheck et une base Supabase externe. Railway gere ce cas tres simplement depuis GitHub ou CLI, lit `railway.json`, detecte le Dockerfile et expose les variables de service. Render est correct mais moins fluide pour iterer vite; Fly.io est puissant mais demande plus de configuration reseau/VM.

## Lancer en local

```bash
npm install
npm run dev
```

Frontend: `http://localhost:5173`

API: `http://localhost:3000`

Sans variables d'environnement, le mode local utilise une memoire temporaire et une reponse IA de test. En production, l'app refuse de demarrer si Supabase manque ou si aucune cle modele n'est fournie.

## Variables Railway

Ajoutez ces variables dans Railway:

```env
NODE_ENV=production
PORT=3000
DOMAIN=https://votre-domaine.up.railway.app
SUPABASE_URL=
SUPABASE_SERVICE_ROLE_KEY=
ANTHROPIC_API_KEY=
OPENAI_API_KEY=
GEMINI_API_KEY=
ANTHROPIC_MODEL=claude-3-5-sonnet-latest
DEFAULT_AI_MODEL=openai-gpt-4.1-mini
ADMIN_API_KEY=
```

Vous pouvez commencer avec une seule cle IA, par exemple `OPENAI_API_KEY`, puis ajouter Anthropic/Gemini ensuite.

Optionnel:

```env
WHATSAPP_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
```

`ADMIN_API_KEY` protege le dashboard. L'interface demandera la cle au premier appel protege.

## Base de donnees

1. Creez un projet Supabase.
2. Ouvrez SQL Editor.
3. Executez `schema.sql`.
4. Copiez `SUPABASE_URL` et la service role key dans Railway.

Le backend utilise la service role key cote serveur uniquement. Ne mettez jamais cette cle dans le frontend.

## Deploiement Railway

1. Poussez ce dossier sur GitHub.
2. Dans Railway, creez un projet depuis le repo.
3. Railway utilisera `Dockerfile` et `railway.json`.
4. Ajoutez les variables ci-dessus.
5. Generez un domaine public.
6. Verifiez `https://votre-domaine/health`.

Le healthcheck configure est `/health`.

Un guide pas-a-pas GitHub + Railway est disponible dans `DEPLOYMENT.md`.
Le dossier `.github/workflows/ci.yml` lance automatiquement le build et l'audit runtime a chaque push/PR.

## Utiliser un agent

1. Ouvrez l'app.
2. Choisissez le type d'agent: FAQ, vente e-commerce, premium ou gros volume.
3. Indiquez le prix vendu au client, le volume de conversations et les messages moyens.
4. Cliquez sur "Estimer les couts et choisir la meilleure IA".
5. Verifiez le cout API mensuel, la marge et le modele recommande.
6. Creez l'agent.
7. Testez l'agent dans le panneau de droite.
8. Copiez le snippet genere:

```html
<script src="https://votre-domaine/widget.js" data-agent-id="AGENT_ID" async></script>
```

9. Collez-le dans Shopify, theme ou page cible.

## Dashboard financier

Le dashboard affiche:

- argent qui rentre: MRR facture aux clients;
- argent qui sort: cout IA reel deja consomme;
- budget mensuel prevu: estimation des agents actifs;
- profit brut prevu;
- marge prevue;
- repartition par operateur IA.

## Scripts

```bash
npm run build
npm start
npm run check
```

## Notes

L'estimation utilise une table de prix centralisee dans `server/index.js`. Les tarifs API changent regulierement: gardez cette table a jour avant une mise en production commerciale importante.

Les anciens dossiers `release/` et `ai-agency-agent/` etaient des artefacts de build Electron. La version operationnelle est maintenant dans `server/`, `src/`, `public/`, avec `package.json`, `Dockerfile` et `railway.json`.
