# Quick Start Guide

Get your Meeting Intelligence Bot running in production in under 30 minutes.

## Prerequisites

- Google Cloud Platform account with billing enabled
- Supabase account
- Firebase account
- Upstash Redis account
- OpenAI API key
- Google AI Studio API key (Gemini)

## 1. Clone and Install

```bash
git clone <your-repo>
cd CODE_KIRO

# Install dependencies
cd apps/backend && npm install && cd ../..
cd apps/bot && npm install && cd ../..
cd apps/frontend && npm install && cd ../..
```

## 2. Set Up GCP

```bash
# Login
gcloud auth login

# Set project
export GCP_PROJECT_ID="your-project-id"
gcloud config set project ${GCP_PROJECT_ID}

# Enable APIs
gcloud services enable run.googleapis.com containerregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com storage.googleapis.com

# Create service accounts
gcloud iam service-accounts create backend-sa --display-name="Backend API"
gcloud iam service-accounts create bot-sa --display-name="Bot"

# Grant permissions
gcloud projects add-iam-policy-binding ${GCP_PROJECT_ID} \
    --member="serviceAccount:backend-sa@${GCP_PROJECT_ID}.iam.gserviceaccount.com" \
    --role="roles/run.invoker"

# Create storage buckets
gsutil mb -l us-central1 gs://meet-bot-audio-${GCP_PROJECT_ID}
gsutil mb -l us-central1 gs://meet-bot-exports-${GCP_PROJECT_ID}
```

## 3. Configure Secrets

```bash
./scripts/setup-secrets.sh
```

Provide when prompted:
- Supabase Service Role Key
- Firebase Private Key
- Redis URL
- OpenAI API Key
- Gemini API Key
- Bot Webhook Secret (generate random 32+ char string)

## 4. Set Up Google Account for Bot

### Extract Cookies

1. Login to Google Meet in Chrome with a dedicated bot account
2. Open DevTools (F12) > Application > Cookies
3. Copy these cookies: SID, HSID, SSID, APISID, SAPISID
4. Create `cookies.json`:

```json
[
  {"name": "SID", "value": "your-value", "domain": ".google.com"},
  {"name": "HSID", "value": "your-value", "domain": ".google.com"},
  {"name": "SSID", "value": "your-value", "domain": ".google.com"},
  {"name": "APISID", "value": "your-value", "domain": ".google.com"},
  {"name": "SAPISID", "value": "your-value", "domain": ".google.com"}
]
```

5. Store in Secret Manager:

```bash
gcloud secrets create google-meet-cookies --data-file=cookies.json
rm cookies.json
```

## 5. Deploy Backend

```bash
# Update apps/backend/.env with your values
cp apps/backend/.env.example apps/backend/.env
# Edit .env with your actual values

# Deploy
./scripts/deploy-backend.sh
```

Save the backend URL output.

## 6. Deploy Bot

```bash
./scripts/deploy-bot.sh
```

## 7. Set Up Database

1. Go to Supabase Dashboard > SQL Editor
2. Copy contents of `database-schema.sql`
3. Execute
4. Enable Realtime for: `sessions`, `transcript_chunks`, `summaries`

## 8. Deploy Frontend

```bash
cd apps/frontend

# Update .env.local with your values
cp .env.local.example .env.local
# Edit with backend URL, Supabase URL, Firebase config

# Deploy to Vercel
npm install -g vercel
vercel --prod
```

## 9. Test

1. Open your frontend URL
2. Login with Google
3. Create a session with a test Meet URL
4. Watch status: `pending` → `joining` → `recording`
5. Check Google Meet - bot should appear!

## Troubleshooting

### Bot not joining?

```bash
# Check bot logs
gcloud logging read 'resource.type=cloud_run_job AND resource.labels.job_name=meet-bot' --limit 50
```

### Backend errors?

```bash
# Check backend logs
gcloud logging read 'resource.type=cloud_run_revision AND resource.labels.service_name=backend' --limit 50
```

### Need help?

See full guide: `PRODUCTION_DEPLOYMENT.md`

## What's Next?

- Set up monitoring and alerts
- Configure CI/CD with GitHub Actions
- Add Sentry for error tracking
- Implement cost optimization
- Scale to handle more concurrent meetings

---

**You're live!** 🚀 Your bot is now joining Google Meet meetings and recording them.
