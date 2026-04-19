# AI-Powered Meeting Intelligence Bot

Production-ready bot that joins Google Meet, records audio, transcribes conversations, and generates AI-powered summaries with RAG-based chat.

## Live Demo

> **Note:** This is a private deployment. To run your own instance, follow the setup instructions below.

## Features

- 🤖 **Automated Meeting Join** — Bot joins Google Meet via Playwright
- 🎙️ **Audio Capture** — Captures audio in 30-second chunks, uploads to GCS
- 📝 **AI Transcription** — OpenAI Whisper for accurate speech-to-text
- 👥 **Speaker Diarization** — Identifies and labels different speakers
- ✨ **AI Summaries** — Google Gemini generates structured summaries with action items
- 💬 **RAG Chat** — Ask questions about meeting content with semantic search
- 🔄 **Real-time Updates** — Live status and transcript updates via Supabase Realtime
- 🔐 **Enterprise Security** — Row-level security, GCP Secret Manager, OAuth

## Architecture

```
Frontend (Next.js 16 on Vercel)
        ↓
Backend API (Fastify on Cloud Run asia-south1)
        ↓
BullMQ Workers (Redis/Upstash)
        ↓
Bot (Playwright on Cloud Run Jobs)
        ↓
AI Services (OpenAI Whisper + Google Gemini)
        ↓
Supabase (PostgreSQL + pgvector + Realtime)
        ↓
Google Cloud Storage (audio + exports)
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 16, React 19, TailwindCSS 4 |
| Backend | Node.js 22, Fastify 5, TypeScript |
| Bot | Playwright, Chromium |
| Queue | BullMQ + Upstash Redis |
| Database | Supabase (PostgreSQL + pgvector) |
| Storage | Google Cloud Storage |
| AI | OpenAI Whisper, Google Gemini 2.0, OpenAI Embeddings |
| Infrastructure | Google Cloud Run, Cloud Run Jobs |
| Auth | Firebase Authentication (Google OAuth) |
| Monorepo | Turborepo + npm workspaces |

## Project Structure

```
├── apps/
│   ├── backend/          # Fastify API server
│   │   ├── src/
│   │   │   ├── routes/   # API endpoints
│   │   │   ├── workers/  # BullMQ job processors
│   │   │   ├── services/ # Whisper, Gemini, RAG, Embeddings
│   │   │   ├── lib/      # Queue, Storage
│   │   │   └── middleware/
│   │   ├── Dockerfile
│   │   └── cloudbuild.yaml
│   ├── bot/              # Playwright bot
│   │   ├── src/
│   │   │   ├── audio/    # Audio capture + GCS upload
│   │   │   ├── auth/     # Google OAuth
│   │   │   ├── tracking/ # Participant tracking
│   │   │   ├── monitoring/ # Session lifecycle
│   │   │   └── webhook/  # Backend status updates
│   │   └── Dockerfile
│   └── frontend/         # Next.js app
│       ├── app/          # App router pages
│       └── lib/          # API client, Firebase auth
├── packages/
│   └── shared-types/     # Shared TypeScript types
├── scripts/
│   ├── setup-secrets.sh  # Push secrets to GCP Secret Manager
│   ├── deploy-backend.sh # Deploy backend via Cloud Build
│   └── deploy-bot.sh     # Deploy bot as Cloud Run Job
├── .github/workflows/
│   ├── deploy-production.yml  # Auto-deploy on push to main
│   └── test.yml               # Type check + lint on PRs
├── database-schema.sql   # Supabase schema + RLS policies
└── database-vector-search.sql  # pgvector search function
```

## Local Development

### Prerequisites

- Node.js 22+
- Google Cloud SDK (`gcloud`)
- Firebase CLI

### Setup

```bash
# Clone and install
git clone https://github.com/YOUR_USERNAME/meet-intelligence-bot
cd meet-intelligence-bot
npm install

# Configure environment
cp apps/backend/.env.example apps/backend/.env
# Fill in your values in apps/backend/.env

# Add frontend env
cat > apps/frontend/.env.local << EOF
NEXT_PUBLIC_API_URL=http://localhost:3001
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_anon_key
NEXT_PUBLIC_FIREBASE_API_KEY=your_firebase_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_project_id
EOF

# Run backend
npm run dev --workspace=@meet-bot/backend

# Run frontend (separate terminal)
npm run dev --workspace=@meet-bot/frontend
```

## Production Deployment

### 1. Push secrets to GCP Secret Manager

```bash
./scripts/setup-secrets.sh
```

### 2. Deploy backend to Cloud Run

```bash
./scripts/deploy-backend.sh
```

### 3. Deploy bot as Cloud Run Job

```bash
./scripts/deploy-bot.sh
```

### 4. Deploy frontend to Vercel

```bash
npx vercel --prod --cwd apps/frontend
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/health` | Health check |
| POST | `/api/sessions` | Create meeting session |
| GET | `/api/sessions` | List user sessions |
| GET | `/api/sessions/:id` | Get session details |
| DELETE | `/api/sessions/:id/stop` | Stop session |
| GET | `/api/transcripts/:sessionId` | Get transcripts |
| GET | `/api/summaries/:sessionId` | Get AI summary |
| POST | `/api/chat/:sessionId` | RAG chat query |
| POST | `/api/bot/webhook` | Bot status updates |

## Environment Variables

### Backend (`apps/backend/.env`)

```bash
NODE_ENV=production
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=xxx
FIREBASE_PROJECT_ID=xxx
FIREBASE_CLIENT_EMAIL=xxx
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
REDIS_URL=rediss://xxx
GCP_PROJECT_ID=xxx
GCP_STORAGE_BUCKET_AUDIO=xxx
GCP_STORAGE_BUCKET_EXPORTS=xxx
OPENAI_API_KEY=sk-xxx
GEMINI_API_KEY=xxx
BOT_WEBHOOK_SECRET=xxx
CLOUD_RUN_BOT_JOB_NAME=meet-bot-job
CLOUD_RUN_REGION=asia-south1
```

### Frontend (`apps/frontend/.env.local`)

```bash
NEXT_PUBLIC_API_URL=https://your-backend.run.app
NEXT_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=xxx
NEXT_PUBLIC_FIREBASE_API_KEY=xxx
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=xxx.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=xxx
```

## Security

- ✅ All secrets in GCP Secret Manager (never in code)
- ✅ Row-level security in Supabase
- ✅ Firebase Auth with Google OAuth
- ✅ Timing-safe webhook authentication
- ✅ CORS configured per environment
- ✅ Rate limiting on all endpoints
- ✅ Non-root Docker containers
- ✅ Helmet security headers

## License

MIT
