# Complete Setup Guide - AI-Powered Meeting Intelligence Bot

**End-to-End Implementation Guide**

---

## Table of Contents

1. [Prerequisites](#prerequisites)
2. [Initial Setup](#initial-setup)
3. [Database Setup (Supabase)](#database-setup)
4. [Authentication Setup (Firebase)](#authentication-setup)
5. [Cloud Infrastructure (GCP)](#cloud-infrastructure)
6. [Redis Setup (Upstash)](#redis-setup)
7. [Environment Configuration](#environment-configuration)
8. [Local Development](#local-development)
9. [Bot Configuration](#bot-configuration)
10. [AI Services Setup](#ai-services-setup)
11. [Testing the Application](#testing-the-application)
12. [Deployment](#deployment)
13. [Troubleshooting](#troubleshooting)

---

## Prerequisites

### Required Software

1. **Node.js 22.x or higher**
   - Download from: https://nodejs.org/
   - Verify installation: `node --version`

2. **npm 10.x or higher**
   - Comes with Node.js
   - Verify installation: `npm --version`

3. **Git**
   - Download from: https://git-scm.com/
   - Verify installation: `git --version`

4. **Code Editor**
   - Recommended: Visual Studio Code
   - Download from: https://code.visualstudio.com/

### Required Accounts

1. **Google Account** (for Firebase, GCP, and bot testing)
2. **Supabase Account** (https://supabase.com)
3. **Firebase Account** (https://console.firebase.google.com)
4. **GCP Account** (https://console.cloud.google.com)
5. **Upstash Account** (https://upstash.com)
6. **OpenAI Account** (https://platform.openai.com)
7. **Google AI Studio Account** (https://ai.google.dev)

---

## Initial Setup

### Step 1: Navigate to Project Directory

```bash
cd CODE_KIRO
```

### Step 2: Install Dependencies

```bash
npm install
```

This will install all dependencies for all workspaces (backend, bot, shared-types).

**Expected Output:**
```
added 1234 packages in 45s
```

### Step 3: Build Shared Packages

```bash
npm run build --workspace=@meet-bot/shared-types
```

**Expected Output:**
```
> @meet-bot/shared-types@1.0.0 build
> tsc
```

---

## Database Setup (Supabase)

### Step 1: Create Supabase Project

1. Go to https://supabase.com
2. Click "Start your project"
3. Sign in with GitHub or email
4. Click "New Project"
5. Fill in project details:
   - **Name:** meet-bot-db
   - **Database Password:** (generate strong password - SAVE THIS!)
   - **Region:** Choose closest to you
   - **Pricing Plan:** Free
6. Click "Create new project"
7. Wait 2-3 minutes for project to be ready

### Step 2: Get Project Credentials

1. In Supabase dashboard, go to **Settings** → **API**
2. Copy and save:
   - **Project URL** (e.g., `https://abcdefgh.supabase.co`)
   - **anon public key** (for frontend - not needed yet)
   - **service_role key** (for backend - KEEP SECRET!)

### Step 3: Run Database Migrations

1. In Supabase dashboard, go to **SQL Editor**
2. Click "New Query"
3. Copy and paste the following SQL:

```sql
-- Enable pgvector extension for embeddings
CREATE EXTENSION IF NOT EXISTS vector;

-- Users table
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  preferences JSONB DEFAULT '{"language": "en", "autoExport": false, "notificationEmail": true, "calendarSync": false}',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sessions table
CREATE TABLE sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  meet_url TEXT NOT NULL,
  bot_name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting',
  started_at TIMESTAMPTZ,
  ended_at TIMESTAMPTZ,
  duration INTEGER,
  language TEXT DEFAULT 'en',
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transcripts table
CREATE TABLE transcripts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  speaker_id UUID,
  text TEXT NOT NULL,
  start_time FLOAT NOT NULL,
  end_time FLOAT NOT NULL,
  confidence FLOAT NOT NULL,
  language TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Speakers table
CREATE TABLE speakers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  display_name TEXT,
  talk_time_seconds INTEGER DEFAULT 0,
  word_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Summaries table
CREATE TABLE summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  executive_summary TEXT NOT NULL,
  key_topics JSONB DEFAULT '[]',
  action_items JSONB DEFAULT '[]',
  decisions_made JSONB DEFAULT '[]',
  open_questions JSONB DEFAULT '[]',
  sentiment_arc JSONB DEFAULT '[]',
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Transcript chunks (for RAG/semantic search)
CREATE TABLE transcript_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  embedding vector(1536),
  metadata JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Audio chunks
CREATE TABLE audio_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  storage_url TEXT NOT NULL,
  duration FLOAT NOT NULL,
  chunk_index INTEGER NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Analytics events
CREATE TABLE analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID REFERENCES sessions(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  speaker_id UUID,
  timestamp FLOAT NOT NULL,
  data JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create indexes for performance
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_status ON sessions(status);
CREATE INDEX idx_transcripts_session_id ON transcripts(session_id);
CREATE INDEX idx_speakers_session_id ON speakers(session_id);
CREATE INDEX idx_summaries_session_id ON summaries(session_id);
CREATE INDEX idx_transcript_chunks_session_id ON transcript_chunks(session_id);
CREATE INDEX idx_audio_chunks_session_id ON audio_chunks(session_id);
CREATE INDEX idx_analytics_events_session_id ON analytics_events(session_id);

-- Create HNSW index for vector similarity search
CREATE INDEX ON transcript_chunks USING hnsw (embedding vector_cosine_ops);

-- Enable Row Level Security
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE transcripts ENABLE ROW LEVEL SECURITY;
ALTER TABLE speakers ENABLE ROW LEVEL SECURITY;
ALTER TABLE summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE transcript_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE audio_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;

-- RLS Policies (users can only access their own data)
CREATE POLICY "Users can view own data" ON users 
  FOR SELECT USING (firebase_uid = auth.jwt() ->> 'sub');

CREATE POLICY "Users can update own data" ON users 
  FOR UPDATE USING (firebase_uid = auth.jwt() ->> 'sub');

CREATE POLICY "Users can view own sessions" ON sessions 
  FOR SELECT USING (user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub'));

CREATE POLICY "Users can create own sessions" ON sessions 
  FOR INSERT WITH CHECK (user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub'));

CREATE POLICY "Users can update own sessions" ON sessions 
  FOR UPDATE USING (user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub'));

CREATE POLICY "Users can delete own sessions" ON sessions 
  FOR DELETE USING (user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub'));

CREATE POLICY "Users can view own transcripts" ON transcripts 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own speakers" ON speakers 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own summaries" ON summaries 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own transcript chunks" ON transcript_chunks 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own audio chunks" ON audio_chunks 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));

CREATE POLICY "Users can view own analytics" ON analytics_events 
  FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.jwt() ->> 'sub')));
```

4. Click "Run" or press `Ctrl+Enter`
5. Verify success message: "Success. No rows returned"

### Step 4: Enable Realtime

1. Go to **Database** → **Replication**
2. Find `sessions` table and toggle **Enable**
3. Find `transcripts` table and toggle **Enable**
4. Find `transcript_chunks` table and toggle **Enable**

**✅ Database Setup Complete!**

---

## Authentication Setup (Firebase)

### Step 1: Create Firebase Project

1. Go to https://console.firebase.google.com
2. Click "Add project"
3. Enter project name: `meet-bot-app`
4. Disable Google Analytics (optional)
5. Click "Create project"
6. Wait for project creation

### Step 2: Enable Google Authentication

1. In Firebase console, go to **Authentication**
2. Click "Get started"
3. Click "Sign-in method" tab
4. Click "Google" provider
5. Toggle "Enable"
6. Enter support email (your email)
7. Click "Save"

### Step 3: Add Authorized Domains

1. Still in "Sign-in method" tab
2. Scroll to "Authorized domains"
3. Add: `localhost` (should already be there)
4. Later add your production domain

### Step 4: Generate Service Account Key

1. Click gear icon → "Project settings"
2. Go to "Service accounts" tab
3. Click "Generate new private key"
4. Click "Generate key"
5. Save the JSON file securely (e.g., `firebase-service-account.json`)
6. **NEVER commit this file to git!**

### Step 5: Get Firebase Config

1. In Project settings, scroll to "Your apps"
2. Click web icon (</>) to add web app
3. Register app name: `meet-bot-web`
4. Don't enable Firebase Hosting
5. Copy the config object (you'll need this for frontend later)

**✅ Firebase Setup Complete!**

---

## Cloud Infrastructure (GCP)

### Step 1: Create GCP Project

1. Go to https://console.cloud.google.com
2. Click project dropdown → "New Project"
3. Project name: `meet-bot-prod`
4. Click "Create"
5. Wait for project creation
6. Select the new project

### Step 2: Enable Billing

1. Go to **Billing**
2. Link a billing account (required for Cloud Run)
3. Set up budget alerts:
   - Budget: $50
   - Alert at 50%, 90%, 100%

### Step 3: Enable Required APIs

Run these commands in Cloud Shell or local terminal with gcloud CLI:

```bash
# Set project
gcloud config set project meet-bot-prod

# Enable APIs
gcloud services enable run.googleapis.com
gcloud services enable storage.googleapis.com
gcloud services enable secretmanager.googleapis.com
gcloud services enable cloudbuild.googleapis.com
gcloud services enable artifactregistry.googleapis.com
gcloud services enable cloudscheduler.googleapis.com
gcloud services enable logging.googleapis.com
```

### Step 4: Create Storage Buckets

```bash
# Audio storage bucket
gsutil mb -l us-central1 gs://meet-bot-audio-prod

# Exports storage bucket
gsutil mb -l us-central1 gs://meet-bot-exports-prod

# Set lifecycle rules (auto-delete old files)
cat > audio-lifecycle.json << EOF
{
  "lifecycle": {
    "rule": [
      {
        "action": {"type": "Delete"},
        "condition": {"age": 7}
      }
    ]
  }
}
EOF

gsutil lifecycle set audio-lifecycle.json gs://meet-bot-audio-prod

cat > exports-lifecycle.json << EOF
{
  "lifecycle": {
    "rule": [
      {
        "action": {"type": "Delete"},
        "condition": {"age": 30}
      }
    ]
  }
}
EOF

gsutil lifecycle set exports-lifecycle.json gs://meet-bot-exports-prod
```

### Step 5: Create Service Account

```bash
# Create service account
gcloud iam service-accounts create meet-bot-sa \
  --display-name="Meet Bot Service Account"

# Grant necessary permissions
gcloud projects add-iam-policy-binding meet-bot-prod \
  --member="serviceAccount:meet-bot-sa@meet-bot-prod.iam.gserviceaccount.com" \
  --role="roles/storage.objectAdmin"

gcloud projects add-iam-policy-binding meet-bot-prod \
  --member="serviceAccount:meet-bot-sa@meet-bot-prod.iam.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"

gcloud projects add-iam-policy-binding meet-bot-prod \
  --member="serviceAccount:meet-bot-sa@meet-bot-prod.iam.gserviceaccount.com" \
  --role="roles/run.admin"

# Generate key
gcloud iam service-accounts keys create gcp-service-account.json \
  --iam-account=meet-bot-sa@meet-bot-prod.iam.gserviceaccount.com
```

### Step 6: Store Secrets in Secret Manager

```bash
# Create secrets (you'll add values later)
echo -n "your-openai-api-key" | gcloud secrets create OPENAI_API_KEY --data-file=-
echo -n "your-gemini-api-key" | gcloud secrets create GEMINI_API_KEY --data-file=-
echo -n "random-webhook-secret-string" | gcloud secrets create BOT_WEBHOOK_SECRET --data-file=-
```

**✅ GCP Setup Complete!**

---

## Redis Setup (Upstash)

### Step 1: Create Upstash Account

1. Go to https://upstash.com
2. Sign up with GitHub or email
3. Verify email

### Step 2: Create Redis Database

1. Click "Create Database"
2. Name: `meet-bot-redis`
3. Type: Regional
4. Region: Choose closest to your GCP region
5. TLS: Enabled
6. Eviction: No eviction
7. Click "Create"

### Step 3: Get Connection Details

1. Click on your database
2. Copy **REST URL** (for REST API access)
3. Copy **Redis URL** (for direct connection)
   - Format: `redis://default:password@host:port`
4. Save these for environment variables

**✅ Redis Setup Complete!**

---

## AI Services Setup

### Step 1: OpenAI API Key

1. Go to https://platform.openai.com
2. Sign in or create account
3. Go to **API keys**
4. Click "Create new secret key"
5. Name: `meet-bot-whisper`
6. Copy the key (starts with `sk-`)
7. **Save immediately - you can't see it again!**

### Step 2: Google Gemini API Key

1. Go to https://ai.google.dev
2. Click "Get API key"
3. Sign in with Google
4. Click "Create API key"
5. Select your GCP project or create new
6. Copy the API key
7. Save for environment variables

### Step 3: Update GCP Secrets

```bash
# Update OpenAI key
echo -n "sk-your-actual-openai-key" | gcloud secrets versions add OPENAI_API_KEY --data-file=-

# Update Gemini key
echo -n "your-actual-gemini-key" | gcloud secrets versions add GEMINI_API_KEY --data-file=-
```

**✅ AI Services Setup Complete!**

---

## Bot Configuration

### Step 1: Create Bot Google Account

1. Create a new Google account specifically for the bot
   - Email: `meetbot[random]@gmail.com`
   - Use strong password
   - **Save credentials securely!**

### Step 2: Extract Session Cookies

1. Open Chrome/Edge in normal mode (not incognito)
2. Go to https://meet.google.com
3. Sign in with bot account
4. Open DevTools (F12)
5. Go to **Application** → **Cookies** → `https://meet.google.com`
6. Find and copy these cookies:
   - `__Secure-3PSID`
   - `__Secure-3PAPISID`
7. Save these values

### Step 3: Store Cookies in Secret Manager

```bash
# Store bot cookies
echo -n "your-3PSID-value" | gcloud secrets create GOOGLE_MEET_COOKIE_3PSID --data-file=-
echo -n "your-3PAPISID-value" | gcloud secrets create GOOGLE_MEET_COOKIE_3PAPISID --data-file=-
```

**✅ Bot Configuration Complete!**

---

## Environment Configuration

### Step 1: Backend Environment Variables

```bash
cd apps/backend
cp .env.example .env
```

Edit `apps/backend/.env`:

```env
# Server Configuration
NODE_ENV=development
PORT=3001
HOST=0.0.0.0

# Supabase (from Supabase dashboard)
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here

# Firebase Admin (from firebase-service-account.json)
FIREBASE_PROJECT_ID=meet-bot-app
FIREBASE_CLIENT_EMAIL=firebase-adminsdk-xxxxx@meet-bot-app.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYour\nPrivate\nKey\nHere\n-----END PRIVATE KEY-----\n"

# Redis (from Upstash)
REDIS_URL=redis://default:password@host.upstash.io:port

# GCP
GCP_PROJECT_ID=meet-bot-prod
GCP_STORAGE_BUCKET_AUDIO=meet-bot-audio-prod
GCP_STORAGE_BUCKET_EXPORTS=meet-bot-exports-prod

# OpenAI
OPENAI_API_KEY=sk-your-openai-key

# Gemini
GEMINI_API_KEY=your-gemini-key

# Sentry (optional)
SENTRY_DSN=

# Bot Configuration
BOT_WEBHOOK_SECRET=random-secret-string-here
CLOUD_RUN_BOT_JOB_NAME=meet-bot-job
CLOUD_RUN_REGION=us-central1

# Rate Limiting
RATE_LIMIT_MAX=100
RATE_LIMIT_WINDOW=60000

# CORS
CORS_ORIGIN=http://localhost:3000
```

### Step 2: Bot Environment Variables

```bash
cd apps/bot
cp .env.example .env
```

Create `apps/bot/.env.example` first:

```env
# Session Configuration (passed by backend)
SESSION_ID=
MEET_URL=
BOT_NAME=
BACKEND_WEBHOOK_URL=http://localhost:3001/api/bot/webhook
WEBHOOK_SECRET=random-secret-string-here

# GCP
GCP_PROJECT_ID=meet-bot-prod
GCP_STORAGE_BUCKET_AUDIO=meet-bot-audio-prod
```

**✅ Environment Configuration Complete!**

---

## Local Development

### Step 1: Verify Setup

```bash
# From CODE_KIRO root directory
npm run type-check
```

Expected: No errors

### Step 2: Start Backend

```bash
# Terminal 1
npm run dev --workspace=@meet-bot/backend
```

**Expected Output:**
```
🚀 Backend server running on http://0.0.0.0:3001
📝 Environment: development
```

### Step 3: Test Backend Health

Open browser or use curl:

```bash
curl http://localhost:3001/api/health
```

**Expected Response:**
```json
{
  "status": "ok",
  "timestamp": "2026-04-11T...",
  "uptime": 5.123,
  "checks": {
    "database": "ok"
  }
}
```

### Step 4: Test Database Connection

```bash
curl http://localhost:3001/api/health/readiness
```

**Expected Response:**
```json
{
  "status": "ready"
}
```

If you get `"status": "not ready"`, check:
- Supabase URL and key in `.env`
- Database migrations ran successfully
- Internet connection

**✅ Local Development Setup Complete!**

---

## Testing the Application

### Test 1: Authentication Endpoint

```bash
# This should return 401 (unauthorized)
curl http://localhost:3001/api/auth/me
```

**Expected:**
```json
{
  "error": "Unauthorized",
  "message": "Missing or invalid authorization header"
}
```

### Test 2: Create Session (will fail without auth)

```bash
curl -X POST http://localhost:3001/api/sessions \
  -H "Content-Type: application/json" \
  -d '{
    "meetUrl": "https://meet.google.com/abc-defg-hij",
    "botName": "Meeting Bot"
  }'
```

**Expected:**
```json
{
  "error": "Unauthorized",
  "message": "Missing or invalid authorization header"
}
```

This is correct! Authentication is working.

### Test 3: Bot (Manual Test)

```bash
# Terminal 2
cd apps/bot

# Set environment variables for test
export SESSION_ID=test-session-123
export MEET_URL=https://meet.google.com/your-test-meeting
export BOT_NAME="Test Bot"
export BACKEND_WEBHOOK_URL=http://localhost:3001/api/bot/webhook
export WEBHOOK_SECRET=your-webhook-secret

# Run bot
npm run dev
```

**Note:** Bot will fail to join without proper Google cookies configured.

**✅ Basic Testing Complete!**

---

## Deployment

### Step 1: Build Docker Images

#### Backend Dockerfile

Create `apps/backend/Dockerfile`:

```dockerfile
FROM node:22-alpine AS builder

WORKDIR /app

# Copy root package files
COPY package*.json ./
COPY turbo.json ./

# Copy workspace packages
COPY packages ./packages
COPY apps/backend ./apps/backend

# Install dependencies
RUN npm ci

# Build shared types
RUN npm run build --workspace=@meet-bot/shared-types

# Build backend
RUN npm run build --workspace=@meet-bot/backend

# Production image
FROM node:22-alpine

WORKDIR /app

# Copy built files
COPY --from=builder /app/apps/backend/dist ./dist
COPY --from=builder /app/apps/backend/package*.json ./
COPY --from=builder /app/packages/shared-types/dist ./node_modules/@meet-bot/shared-types/dist

# Install production dependencies only
RUN npm ci --production

EXPOSE 3001

CMD ["node", "dist/index.js"]
```

#### Bot Dockerfile

Create `apps/bot/Dockerfile`:

```dockerfile
FROM mcr.microsoft.com/playwright:v1.42.0-focal

WORKDIR /app

# Install Node.js 22
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
RUN apt-get install -y nodejs

# Copy files
COPY package*.json ./
COPY turbo.json ./
COPY packages ./packages
COPY apps/bot ./apps/bot

# Install dependencies
RUN npm ci

# Build
RUN npm run build --workspace=@meet-bot/shared-types
RUN npm run build --workspace=@meet-bot/bot

# Install Playwright browsers
RUN npx playwright install chromium

WORKDIR /app/apps/bot

CMD ["node", "dist/index.js"]
```

### Step 2: Deploy Backend to Cloud Run

```bash
# Build and push
cd apps/backend
gcloud builds submit --tag gcr.io/meet-bot-prod/backend

# Deploy
gcloud run deploy meet-bot-backend \
  --image gcr.io/meet-bot-prod/backend \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars="NODE_ENV=production" \
  --set-secrets="SUPABASE_URL=SUPABASE_URL:latest,SUPABASE_SERVICE_ROLE_KEY=SUPABASE_SERVICE_ROLE_KEY:latest,OPENAI_API_KEY=OPENAI_API_KEY:latest"
```

### Step 3: Deploy Bot as Cloud Run Job

```bash
# Build and push
cd apps/bot
gcloud builds submit --tag gcr.io/meet-bot-prod/bot

# Create job
gcloud run jobs create meet-bot-job \
  --image gcr.io/meet-bot-prod/bot \
  --region us-central1 \
  --set-secrets="GOOGLE_MEET_COOKIE_3PSID=GOOGLE_MEET_COOKIE_3PSID:latest" \
  --max-retries 0 \
  --task-timeout 4h
```

**✅ Deployment Complete!**

---

## Troubleshooting

### Issue: "Cannot find module '@meet-bot/shared-types'"

**Solution:**
```bash
npm run build --workspace=@meet-bot/shared-types
```

### Issue: "Database connection failed"

**Check:**
1. Supabase URL is correct
2. Service role key is correct (not anon key)
3. Database migrations ran successfully
4. RLS policies are set up

**Test connection:**
```bash
curl "https://your-project.supabase.co/rest/v1/users?select=count" \
  -H "apikey: your-service-role-key" \
  -H "Authorization: Bearer your-service-role-key"
```

### Issue: "Firebase authentication failed"

**Check:**
1. Firebase project ID is correct
2. Private key is properly formatted (with `\n` for newlines)
3. Service account has necessary permissions

**Test:**
```bash
# In backend directory
node -e "
const admin = require('firebase-admin');
admin.initializeApp({
  credential: admin.credential.cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY.replace(/\\\\n/g, '\n')
  })
});
console.log('Firebase initialized successfully');
"
```

### Issue: "Bot fails to join Google Meet"

**Check:**
1. Google cookies are valid (not expired)
2. Bot Google account is not locked
3. Meet URL is correct format
4. Playwright is installed: `npx playwright install chromium`

**Test cookies:**
- Try logging into meet.google.com manually with the cookies
- Cookies expire after ~2 weeks, need to refresh

### Issue: "Port 3001 already in use"

**Solution (Windows):**
```bash
netstat -ano | findstr :3001
taskkill /PID <PID> /F
```

**Solution (Linux/Mac):**
```bash
lsof -ti:3001 | xargs kill -9
```

### Issue: "Rate limit exceeded"

**Solution:**
- Wait 1 minute
- Or increase rate limit in `.env`:
```env
RATE_LIMIT_MAX=200
```

---

## Next Steps After Setup

### 1. Implement Frontend

- Create Next.js 15 app
- Install shadcn/ui components
- Implement authentication UI
- Build bot control panel
- Create session dashboard

### 2. Complete Bot Implementation

- Implement audio capture logic
- Add participant tracking
- Complete session monitoring
- Test with real Google Meet

### 3. Implement AI Pipeline

- Integrate Whisper API
- Set up diarization service
- Implement summarization
- Add RAG chat

### 4. Add Advanced Features

- Multi-language support
- Calendar integration
- Export options
- Action item automation

---

## Summary Checklist

- [ ] Node.js 22+ installed
- [ ] All accounts created (Supabase, Firebase, GCP, Upstash, OpenAI, Gemini)
- [ ] Supabase database created and migrated
- [ ] Firebase authentication configured
- [ ] GCP project set up with APIs enabled
- [ ] Storage buckets created
- [ ] Redis database created
- [ ] API keys obtained and stored
- [ ] Bot Google account created
- [ ] Session cookies extracted
- [ ] Environment variables configured
- [ ] Dependencies installed
- [ ] Shared types built
- [ ] Backend running successfully
- [ ] Health checks passing
- [ ] Database connection verified

---

## Support

If you encounter issues:

1. Check the troubleshooting section above
2. Review error messages carefully
3. Verify all environment variables
4. Check service status (Supabase, Firebase, GCP)
5. Review logs in GCP Cloud Logging

---

**Document Version:** 1.0  
**Last Updated:** April 11, 2026  
**Status:** Complete Setup Guide

---

**🎉 Congratulations! Your Meeting Intelligence Bot is now set up and ready for development!**
