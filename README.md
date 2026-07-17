# AgencIA

Plateforme web pour creer, estimer, tester et deployer des agents IA e-commerce.

Concretement, AgencIA permet de vendre a une entreprise un agent IA de service client qui repond aux questions de ses clients depuis un widget web ou WhatsApp, avec une base de connaissance venant de Shopify, CSV, saisie manuelle ou Google Sheet. L'app calcule le cout IA, le prix vendu, la marge, le MRR et donne un lien de paiement Stripe pour transformer l'agent en abonnement.

Cette version remplace l'ancien build Electron incomplet par une app deployable:

- frontend React/Vite simple et intuitif;
- backend Express pret production;
- persistance Supabase;
- reponses IA via Anthropic, OpenAI ou Gemini selon le modele choisi;
- estimateur de couts IA avant creation d'agent;
- dashboard financier: revenus, couts reels, couts prevus, profit brut et marge;
- sources de connaissance optionnelles: Shopify, CSV, saisie manuelle, Google Sheet;
- canaux de deploiement: WhatsApp et widget web embarquable;
- monetisation SaaS: plans Starter/Pro/Business/Agency, essai 14 jours, checkout Stripe optionnel;
- dashboard business: MRR, ARR, setup fees, marge, agents en essai, abonnements actifs;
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
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
APP_URL=https://votre-domaine.up.railway.app
```

Vous pouvez commencer avec une seule cle IA, par exemple `OPENAI_API_KEY`, puis ajouter Anthropic/Gemini ensuite.
Stripe est optionnel en local: sans `STRIPE_SECRET_KEY`, le checkout est simule. En production payante, ajoutez `STRIPE_SECRET_KEY` et `STRIPE_WEBHOOK_SECRET`.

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

La migration ajoute sans destruction:

- `knowledge_sources`: Shopify, CSV, saisie manuelle, Google Sheet;
- `agent_profiles`: prompts/configs par type d'agent;
- `channels`: WhatsApp et widget web;
- colonnes optionnelles sur `clients` et `products`.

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
2. Choisissez le type d'agent: FAQ economique, conseiller premium ou gros volume.
3. Indiquez le prix vendu au client, le volume de conversations et les messages moyens.
4. Choisissez la source de donnees: manuelle, CSV, Shopify ou Google Sheet.
5. Choisissez le canal: widget web, WhatsApp ou les deux.
6. Cliquez sur "Estimer les couts et choisir la meilleure IA".
7. Verifiez le cout API mensuel, la marge et le modele recommande.
8. Creez l'agent.
9. Testez l'agent dans le panneau de droite.
10. Copiez le snippet genere:

```html
<script src="https://votre-domaine/widget/AGENT_ID.js" async></script>
```

11. Collez-le dans n'importe quel site, page vitrine ou landing page.

## Dashboard financier

Le dashboard affiche:

- argent qui rentre: MRR facture aux clients;
- ARR potentiel;
- argent qui sort: cout IA reel deja consomme;
- budget mensuel prevu: estimation des agents actifs;
- profit brut prevu;
- marge prevue;
- setup fees potentiels;
- essais actifs et abonnements actifs;
- repartition par operateur IA.
- sources actives: Shopify, CSV, manuel, Google Sheet;
- canaux actifs: widget web, WhatsApp.

## Monetisation

Plans integres:

- Starter: 99 USD/mois + 149 USD setup, widget web, 1 agent.
- Pro: 249 USD/mois + 299 USD setup, widget + WhatsApp, jusqu'a 3 agents.
- Business: 499 USD/mois + 599 USD setup, multi-agents.
- Agency: 999 USD/mois + 1200 USD setup, marque blanche/multi-clients.

Le bouton "Activer abonnement" ouvre Stripe Checkout si Stripe est configure. Sinon il renvoie un checkout simule pour tester le flow complet.

## Ajouter une KnowledgeSource

Le backend passe par un format commun:

```js
{
  nom: "Nom du produit ou service",
  description: "Texte court",
  prix: "99",
  disponibilite: "available",
  categorie: "general"
}
```

Pour ajouter une nouvelle source:

1. Ajoutez son type dans la contrainte SQL `knowledge_sources.type`.
2. Ajoutez un resolver dans `server/index.js`, dans `resolveKnowledgeSourceProducts(source)`.
3. Retournez une liste d'objets au format commun ci-dessus.
4. Ajoutez l'option dans le formulaire React si elle doit etre configurable par l'utilisateur.
5. Testez creation agent + `/api/chat` + `/api/dashboard`.

Shopify n'est plus une dependance obligatoire: c'est simplement une source `shopify` parmi d'autres. Les anciens champs `shopify_url` et `shopify_token` restent disponibles pour compatibilite.

## Scripts

```bash
npm run build
npm start
npm run check
```

## Notes

L'estimation utilise une table de prix centralisee dans `server/index.js`. Les tarifs API changent regulierement: gardez cette table a jour avant une mise en production commerciale importante.

Les anciens dossiers `release/` et `ai-agency-agent/` etaient des artefacts de build Electron. La version operationnelle est maintenant dans `server/`, `src/`, `public/`, avec `package.json`, `Dockerfile` et `railway.json`.
