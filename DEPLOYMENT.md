# Deploiement GitHub + Railway

## 1. Preparer le repo GitHub

```bash
git init
git add .
git commit -m "Prepare AgencIA for Railway"
git branch -M main
git remote add origin https://github.com/VOTRE_COMPTE/agencia.git
git push -u origin main
```

Ne poussez jamais `.env`. Le fichier `.gitignore` l'exclut deja.

## 2. Preparer Supabase

1. Creez un projet Supabase.
2. Ouvrez SQL Editor.
3. Executez `schema.sql`.
4. Copiez `SUPABASE_URL`.
5. Copiez la `service_role key`.

## 3. Creer le service Railway

1. Railway > New Project.
2. Deploy from GitHub repo.
3. Selectionnez ce repo.
4. Railway utilisera automatiquement `Dockerfile` et `railway.json`.

## 4. Variables Railway

Variables minimum:

```env
NODE_ENV=production
PORT=3000
DOMAIN=https://ton-domaine.up.railway.app
SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...
OPENAI_API_KEY=...
ADMIN_API_KEY=...
DEFAULT_AI_MODEL=openai-gpt-4.1-mini
APP_URL=https://ton-domaine.up.railway.app
STRIPE_SECRET_KEY=...
STRIPE_WEBHOOK_SECRET=...
```

Vous pouvez remplacer `OPENAI_API_KEY` par `ANTHROPIC_API_KEY` ou `GEMINI_API_KEY`.
Stripe est optionnel pour tester, mais necessaire pour vendre des abonnements reels.

## 5. Verification

Apres le deploy:

```text
https://ton-domaine.up.railway.app/health
```

La reponse doit contenir:

```json
{ "ok": true }
```

## 6. Dashboard

Ouvrez le domaine Railway. Si `ADMIN_API_KEY` est configuree, l'app demande la cle au premier appel protege.

## 7. Widget client

Apres creation d'un agent, copiez le snippet genere:

```html
<script src="https://ton-domaine.up.railway.app/widget.js" data-agent-id="AGENT_ID" async></script>
```

Le nouveau format recommande est:

```html
<script src="https://ton-domaine.up.railway.app/widget/AGENT_ID.js" async></script>
```

## 8. Stripe

1. Creez un compte Stripe.
2. Copiez `STRIPE_SECRET_KEY` dans Railway.
3. Creez un webhook vers:

```text
https://ton-domaine.up.railway.app/api/billing/webhook
```

4. Ecoutez au minimum `checkout.session.completed`.
5. Copiez le signing secret dans `STRIPE_WEBHOOK_SECRET`.
