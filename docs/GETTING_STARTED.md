# Getting Started with Meeting Intelligence Bot

This guide will help you set up the development environment and run the project locally.

## Prerequisites

- **Node.js** 22.x or higher
- **npm** 10.x or higher
- **Git**
- **GCP Account** (for cloud services)
- **Supabase Account** (for database)
- **Firebase Account** (for authentication)

## Project Structure

```
CODE_KIRO/
├── apps/
│   ├── frontend/          # Next.js 15 application
│   ├── backend/           # Fastify API server
│   └── bot/               # Playwright bot agent
├── packages/
│   ├── shared-types/      # Shared TypeScript types
│   ├── ai-pipeline/       # AI processing modules
│   └── config/            # Shared configuration
├── infrastructure/
│   ├── docker/            # Docker configurations
│   ├── terraform/         # Infrastructure as Code
│   └── github-actions/    # CI/CD workflows
└── docs/                  # Documentation
```

## Step 1: Clone and Install

```bash
cd CODE_KIRO
npm install
```

This will install all dependencies for all workspaces using npm workspaces.

## Step 2: Set Up Supabase Database

### 2.1 Create Supabase Project

1. Go to [supabase.com](https://supabase.com)
2. Create a new project
3. Note your project URL and service role key

### 2.2 Run Database Migrations

Create the following tables in your Supabase SQL editor:

```sql
-- Enable pgvector extension
CREATE EXTENSION IF NOT EXISTS vector;

-- Users table
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  firebase_uid TEXT UNIQUE NOT NULL,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  preferences JSONB DEFAULT '{}',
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
  language TEXT,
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

-- Transcript chunks (for RAG)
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

-- Indexes
CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_transcripts_session_id ON transcripts(session_id);
CREATE INDEX idx_speakers_session_id ON speakers(session_id);
CREATE INDEX idx_summaries_session_id ON summaries(session_id);
CREATE INDEX idx_transcript_chunks_session_id ON transcript_chunks(session_id);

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
CREATE POLICY "Users can view own data" ON users FOR SELECT USING (auth.uid() = firebase_uid);
CREATE POLICY "Users can view own sessions" ON sessions FOR SELECT USING (user_id IN (SELECT id FROM users WHERE firebase_uid = auth.uid()));
CREATE POLICY "Users can view own transcripts" ON transcripts FOR SELECT USING (session_id IN (SELECT id FROM sessions WHERE user_id IN (SELECT id FROM users WHERE firebase_uid = auth.uid())));
```

### 2.3 Enable Realtime

In Supabase dashboard:
1. Go to Database → Replication
2. Enable replication for `sessions` and `transcripts` tables

## Step 3: Set Up Firebase Authentication

1. Go to [Firebase Console](https://console.firebase.google.com)
2. Create a new project
3. Enable Authentication → Google Sign-In
4. Generate a service account key (Project Settings → Service Accounts)
5. Download the JSON file (keep it secure!)

## Step 4: Set Up GCP Resources

### 4.1 Create GCP Project

```bash
gcloud projects create meet-bot-[YOUR-ID]
gcloud config set project meet-bot-[YOUR-ID]
```

### 4.2 Enable Required APIs

```bash
gcloud services enable \
  run.googleapis.com \
  storage.googleapis.com \
  secretmanager.googleapis.com \
  cloudbuild.googleapis.com
```

### 4.3 Create Storage Buckets

```bash
gsutil mb -l us-central1 gs://meet-bot-audio-[YOUR-ID]
gsutil mb -l us-central1 gs://meet-bot-exports-[YOUR-ID]
```

### 4.4 Store Secrets

```bash
echo -n "your-openai-key" | gcloud secrets create OPENAI_API_KEY --data-file=-
echo -n "your-gemini-key" | gcloud secrets create GEMINI_API_KEY --data-file=-
```

## Step 5: Configure Environment Variables

### Backend (.env)

```bash
cd apps/backend
cp .env.example .env
# Edit .env with your actual values
```

### Bot (.env)

```bash
cd apps/bot
cp .env.example .env
# Edit .env with your actual values
```

### Frontend (.env.local)

```bash
cd apps/frontend
cp .env.example .env.local
# Edit .env.local with your actual values
```

## Step 6: Build Shared Packages

```bash
npm run build --workspace=@meet-bot/shared-types
```

## Step 7: Run Development Servers

### Terminal 1: Backend

```bash
npm run dev --workspace=@meet-bot/backend
```

### Terminal 2: Frontend

```bash
npm run dev --workspace=@meet-bot/frontend
```

### Terminal 3: Bot (for testing)

```bash
npm run dev --workspace=@meet-bot/bot
```

## Step 8: Verify Setup

1. Open http://localhost:3000 (frontend)
2. Check http://localhost:3001/api/health (backend health check)
3. Try logging in with Google

## Next Steps

- Read [ARCHITECTURE.md](./ARCHITECTURE.md) to understand the system design
- Read [API_DOCUMENTATION.md](./API_DOCUMENTATION.md) for API reference
- Read [DEPLOYMENT.md](./DEPLOYMENT.md) for production deployment guide

## Troubleshooting

### Database Connection Issues

- Verify Supabase URL and service role key
- Check if RLS policies are correctly set up
- Ensure pgvector extension is enabled

### Authentication Issues

- Verify Firebase credentials
- Check if Google OAuth is enabled in Firebase Console
- Ensure CORS is configured correctly

### Bot Issues

- Playwright requires additional system dependencies on Linux
- Run `npx playwright install-deps` if browser launch fails
- Check Google Meet URL format

## Getting Help

- Check [GitHub Issues](https://github.com/your-repo/issues)
- Read the [FAQ](./FAQ.md)
- Contact the team

---

**Happy Coding! 🚀**
