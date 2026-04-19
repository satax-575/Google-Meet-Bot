# System Architecture

This document describes the complete architecture of the AI-Powered Meeting Intelligence Bot.

## High-Level Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                         USER LAYER                               │
│  ┌──────────────┐         ┌──────────────┐                      │
│  │   Browser    │◄────────┤ Google Meet  │                      │
│  │  (Frontend)  │         │   Session    │                      │
│  └──────┬───────┘         └──────────────┘                      │
│         │                                                         │
└─────────┼─────────────────────────────────────────────────────────┘
          │
          │ HTTPS / WebSocket
          │
┌─────────▼─────────────────────────────────────────────────────────┐
│                      APPLICATION LAYER                             │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │                    Backend API (Fastify)                  │    │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐         │    │
│  │  │   Auth     │  │  Sessions  │  │ Transcripts│         │    │
│  │  │ Middleware │  │   Routes   │  │   Routes   │         │    │
│  │  └────────────┘  └────────────┘  └────────────┘         │    │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐         │    │
│  │  │  Summary   │  │    Chat    │  │  Webhook   │         │    │
│  │  │   Routes   │  │   Routes   │  │   Routes   │         │    │
│  │  └────────────┘  └────────────┘  └────────────┘         │    │
│  └──────────────────────────────────────────────────────────┘    │
│                              │                                     │
│                              │ Job Queue                           │
│                              ▼                                     │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │              BullMQ Workers (Job Processing)              │    │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐         │    │
│  │  │ Bot Launch │  │Transcription│ │ AI Pipeline│         │    │
│  │  │   Worker   │  │   Worker   │  │   Worker   │         │    │
│  │  └────────────┘  └────────────┘  └────────────┘         │    │
│  │  ┌────────────┐  ┌────────────┐                          │    │
│  │  │   Export   │  │Integration │                          │    │
│  │  │   Worker   │  │   Worker   │                          │    │
│  │  └────────────┘  └────────────┘                          │    │
│  └──────────────────────────────────────────────────────────┘    │
└───────────────────────────────────────────────────────────────────┘
          │                              │
          │                              │ Cloud Run Jobs API
          │                              ▼
┌─────────▼─────────────────────────────────────────────────────────┐
│                         BOT LAYER                                  │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │           Bot Engine (Playwright + Chromium)              │    │
│  │  ┌────────────┐  ┌────────────┐  ┌────────────┐         │    │
│  │  │  Browser   │  │   Audio    │  │Participant │         │    │
│  │  │  Manager   │  │  Capturer  │  │  Tracker   │         │    │
│  │  └────────────┘  └────────────┘  └────────────┘         │    │
│  │  ┌────────────┐  ┌────────────┐                          │    │
│  │  │  Session   │  │  Webhook   │                          │    │
│  │  │  Monitor   │  │   Client   │                          │    │
│  │  └────────────┘  └────────────┘                          │    │
│  └──────────────────────────────────────────────────────────┘    │
└───────────────────────────────────────────────────────────────────┘
          │                              │
          │ Audio Chunks                 │ Status Updates
          ▼                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      STORAGE & DATA LAYER                        │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐         │
│  │     GCS      │  │   Supabase   │  │    Redis     │         │
│  │ (Audio/PDF)  │  │  (Postgres)  │  │  (Upstash)   │         │
│  └──────────────┘  └──────────────┘  └──────────────┘         │
└─────────────────────────────────────────────────────────────────┘
          │                              │
          │                              │
          ▼                              ▼
┌─────────────────────────────────────────────────────────────────┐
│                      AI SERVICES LAYER                           │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐         │
│  │   OpenAI     │  │    Google    │  │  pyannote    │         │
│  │   Whisper    │  │    Gemini    │  │ Diarization  │         │
│  └──────────────┘  └──────────────┘  └──────────────┘         │
└─────────────────────────────────────────────────────────────────┘
```

## Component Details

### 1. Frontend (Next.js 15)

**Technology:** Next.js 15 with App Router, React Server Components, shadcn/ui

**Key Features:**
- Server-side rendering for initial page load
- Client-side hydration for interactivity
- Real-time updates via Supabase Realtime
- Optimistic UI updates
- Dark mode support

**Pages:**
- `/` - Landing page
- `/auth` - Google SSO login
- `/dashboard` - Session list + bot control panel
- `/sessions/[id]` - Session detail with tabs (Live, Transcript, Summary, Analytics, Chat)
- `/settings` - User preferences

**State Management:**
- TanStack Query for server state
- Zustand for client state
- Supabase Realtime for live updates

### 2. Backend API (Fastify)

**Technology:** Node.js 22 + Fastify + TypeScript

**Why Fastify?**
- 2× faster than Express
- Built-in schema validation
- Native async/await support
- Low overhead

**Core Responsibilities:**
- Authentication & authorization
- Session management
- Job queue orchestration
- WebSocket/Realtime coordination
- API rate limiting

**Middleware:**
- `authMiddleware` - Firebase JWT verification
- `errorHandler` - Centralized error handling
- `rateLimit` - Redis-backed rate limiting

**Routes:**
- `/api/health` - Health checks
- `/api/auth/*` - Authentication
- `/api/sessions/*` - Session CRUD
- `/api/transcripts/:sessionId` - Transcript retrieval
- `/api/summaries/:sessionId` - Summary retrieval
- `/api/chat/:sessionId` - RAG chat
- `/api/bot/webhook` - Bot status updates

### 3. Job Queue (BullMQ + Redis)

**Technology:** BullMQ with Upstash Redis (serverless)

**Queues:**

1. **bot-launch** - Triggered when user submits Meet URL
   - Calls GCP Cloud Run Jobs API
   - Passes session params as env vars
   - Monitors job status

2. **transcription** - Receives audio chunks from bot
   - Calls OpenAI Whisper API
   - Stores timestamped segments in DB
   - Triggers diarization after meeting ends

3. **ai-pipeline** - Orchestrates AI processing
   - Diarization (pyannote)
   - Chunked summarization (Gemini)
   - Embedding generation (OpenAI)
   - Stores structured output

4. **export** - Generates exports
   - PDF via Puppeteer
   - Markdown files
   - Email via SendGrid

5. **integrations** - Pushes to external services
   - Notion API
   - Jira API
   - Google Tasks API

**Retry Strategy:**
- Exponential backoff
- Max 3 retries
- Dead letter queue for failed jobs

### 4. Bot Engine (Playwright)

**Technology:** Playwright + Chromium (headless)

**Architecture:**

```
MeetBot (Main Class)
├── BrowserManager
│   ├── Launch Chromium
│   ├── Inject cookies
│   └── Create page context
├── AudioCapturer
│   ├── Inject Web Audio API script
│   ├── Capture MediaStream
│   ├── Convert to PCM
│   └── Stream chunks
├── ParticipantTracker
│   ├── Scrape participant names
│   ├── Detect join/leave events
│   └── Send updates to backend
├── SessionMonitor
│   ├── Detect meeting end
│   ├── Watchdog timer
│   └── Graceful shutdown
└── WebhookClient
    └── Send status updates
```

**Audio Capture Flow:**

```
Google Meet Audio Output
    ↓
Web Audio API (injected script)
    ↓
AudioContext.createMediaStreamDestination()
    ↓
ScriptProcessorNode (16kHz mono PCM)
    ↓
30-second chunks (5s overlap)
    ↓
WebSocket stream to backend
    ↓
GCS upload + transcription queue
```

**Session Lifecycle:**

1. **WAITING** - Session created, bot not yet launched
2. **JOINING** - Bot is navigating to Meet URL
3. **RECORDING** - Bot successfully joined, capturing audio
4. **PROCESSING** - Meeting ended, AI pipeline running
5. **COMPLETED** - Summary generated
6. **FAILED** - Error occurred
7. **INTERRUPTED** - User manually stopped

### 5. Database (Supabase PostgreSQL)

**Technology:** Supabase (managed PostgreSQL + Realtime + Auth storage)

**Schema:**

```sql
users
├── id (UUID, PK)
├── firebase_uid (TEXT, UNIQUE)
├── email (TEXT)
├── name (TEXT)
├── preferences (JSONB)
└── timestamps

sessions
├── id (UUID, PK)
├── user_id (UUID, FK → users)
├── meet_url (TEXT)
├── bot_name (TEXT)
├── status (TEXT)
├── started_at, ended_at, duration
├── language (TEXT)
└── timestamps

transcripts
├── id (UUID, PK)
├── session_id (UUID, FK → sessions)
├── speaker_id (UUID, FK → speakers)
├── text (TEXT)
├── start_time, end_time (FLOAT)
├── confidence (FLOAT)
└── timestamps

speakers
├── id (UUID, PK)
├── session_id (UUID, FK → sessions)
├── label (TEXT) -- SPEAKER_00, etc.
├── display_name (TEXT)
├── talk_time_seconds (INT)
└── timestamps

summaries
├── id (UUID, PK)
├── session_id (UUID, FK → sessions)
├── executive_summary (TEXT)
├── key_topics (JSONB)
├── action_items (JSONB)
├── decisions_made (JSONB)
├── open_questions (JSONB)
├── sentiment_arc (JSONB)
└── timestamps

transcript_chunks (for RAG)
├── id (UUID, PK)
├── session_id (UUID, FK → sessions)
├── text (TEXT)
├── embedding (VECTOR(1536)) -- pgvector
├── metadata (JSONB)
└── timestamps
```

**Row Level Security (RLS):**
- Users can only access their own data
- Service role key bypasses RLS for backend operations

**Realtime:**
- Enabled on `sessions` and `transcripts` tables
- Frontend subscribes to changes
- Sub-2s latency for status updates

### 6. AI Processing Pipeline

**Transcription:**
- **Service:** OpenAI Whisper Large v3 API
- **Input:** 30-second audio chunks (16kHz mono PCM)
- **Output:** Timestamped transcript segments with confidence scores
- **Language:** Auto-detected per chunk

**Diarization:**
- **Service:** pyannote/speaker-diarization-3.1 (self-hosted on Cloud Run)
- **Input:** Full audio file after meeting ends
- **Output:** Speaker labels (SPEAKER_00, SPEAKER_01, ...) with timestamps
- **Mapping:** Merge with participant names from bot scraping

**Summarization:**
- **Service:** Google Gemini 2.0 Flash
- **Strategy:** Chunked summarization for meetings > 30 min
  1. Split transcript into 5-min semantic chunks
  2. Summarize each chunk independently
  3. Meta-summarization pass over chunk summaries
- **Output:** Structured JSON with:
  - Executive summary (≤150 words)
  - Key topics with speakers and timestamps
  - Action items with owners and deadlines
  - Decisions made
  - Open questions
  - Sentiment arc

**Embeddings:**
- **Service:** OpenAI text-embedding-3-small
- **Input:** Transcript chunks (~500 tokens each)
- **Output:** 1536-dimensional vectors
- **Storage:** Supabase pgvector with HNSW index

**RAG Chat:**
- **Framework:** LangChain.js
- **Flow:**
  1. User query → embed query
  2. Vector similarity search (top 5 chunks)
  3. Rerank with cross-encoder
  4. Construct prompt with context
  5. Gemini 2.0 Flash generates answer
  6. Return answer with citations (timestamp links)

### 7. Storage (GCP Cloud Storage)

**Buckets:**

1. **meet-bot-audio-[project-id]**
   - Raw audio chunks from bot
   - Lifecycle: Auto-delete after 7 days
   - Access: Signed URLs only

2. **meet-bot-exports-[project-id]**
   - PDF exports
   - Markdown exports
   - Lifecycle: Auto-delete after 30 days
   - Access: Signed URLs with 1-hour expiry

### 8. Authentication & Authorization

**Firebase Auth:**
- Google OAuth provider
- ID tokens (JWT) with 1-hour expiry
- Refresh tokens for long-lived sessions

**Backend Verification:**
- Firebase Admin SDK verifies ID tokens
- Extracts user info (UID, email, name)
- Creates/updates user in Supabase on first login

**Bot Service Account:**
- Dedicated Google account for bot
- Session cookies stored in GCP Secret Manager
- Auto-refresh every 6 hours via Cloud Scheduler

### 9. Monitoring & Observability

**Logging:**
- GCP Cloud Logging (structured JSON)
- Pino logger in backend
- Request ID tracking

**Error Tracking:**
- Sentry for frontend and backend
- Source maps for stack traces
- User context attached to errors

**Metrics:**
- Custom metrics: bot success rate, transcription latency
- GCP Cloud Monitoring dashboards
- Uptime checks on `/api/health`

**Tracing:**
- OpenTelemetry instrumentation
- Distributed tracing across bot → API → AI pipeline

## Data Flow

### Session Creation Flow

```
1. User submits Meet URL in frontend
   ↓
2. Frontend calls POST /api/sessions
   ↓
3. Backend creates session record (status: WAITING)
   ↓
4. Backend enqueues bot-launch job
   ↓
5. BotLaunchWorker calls Cloud Run Jobs API
   ↓
6. Bot container starts, updates status to JOINING
   ↓
7. Bot joins Meet, updates status to RECORDING
   ↓
8. Frontend receives status update via Supabase Realtime
```

### Audio Processing Flow

```
1. Bot captures audio chunks (30s each)
   ↓
2. Bot uploads chunks to GCS
   ↓
3. Bot enqueues transcription job per chunk
   ↓
4. TranscriptionWorker calls Whisper API
   ↓
5. Worker stores transcript segments in DB
   ↓
6. Frontend receives new segments via Realtime
   ↓
7. After meeting ends, bot signals EOF
   ↓
8. AIPipelineWorker triggers diarization
   ↓
9. Diarization merges speaker labels with transcript
   ↓
10. Summarization generates structured output
    ↓
11. Embeddings generated for RAG
    ↓
12. Summary stored in DB, status → COMPLETED
    ↓
13. Frontend displays summary
```

## Security Architecture

**Secrets Management:**
- All secrets in GCP Secret Manager
- Never committed to git
- Accessed at runtime via Secret Manager API

**Data Encryption:**
- TLS 1.3 for all network traffic
- At-rest encryption for database (Supabase default)
- Optional: AES-256-GCM for transcript text (Phase 6)

**Authentication:**
- Firebase Auth for user authentication
- JWT tokens for API authorization
- Webhook secret for bot → backend communication

**Authorization:**
- Row Level Security in Supabase
- Users can only access their own sessions
- Service role key for backend operations

**Input Validation:**
- Zod schemas for all API inputs
- Fastify JSON Schema validation
- Sanitization to prevent prompt injection

**Rate Limiting:**
- 100 requests/min per user (global)
- 5 bot launches/hour per user
- Redis-backed rate limiting

**CORS:**
- Strict origin allowlist
- Credentials allowed only from frontend domain

**Security Headers:**
- Content-Security-Policy
- X-Frame-Options: DENY
- X-Content-Type-Options: nosniff

## Scalability Considerations

**Horizontal Scaling:**
- Backend: Cloud Run auto-scales based on CPU/memory
- Bot: Cloud Run Jobs spawn on-demand
- Workers: BullMQ concurrency configurable

**Database:**
- Supabase connection pooling
- Read replicas for analytics queries (future)
- pgvector HNSW index for fast vector search

**Caching:**
- Redis for rate limiting and session data
- Fastify response caching for GET /summaries
- CDN caching for static assets (Vercel)

**Cost Optimization:**
- Cloud Run scales to zero when idle
- Audio chunks auto-deleted after 7 days
- Use Whisper Turbo for cost-sensitive workloads
- Gemini Flash for summarization (cheaper than GPT-4)

## Deployment Architecture

**Production Environment:**

```
Frontend (Vercel)
    ↓ HTTPS
Backend (Cloud Run)
    ↓
┌─────────────────────────────────────┐
│  GCP Project                         │
│  ├── Cloud Run (Backend API)        │
│  ├── Cloud Run Jobs (Bot)           │
│  ├── Cloud Storage (Audio/Exports)  │
│  ├── Secret Manager (Secrets)       │
│  └── Cloud Logging (Logs)           │
└─────────────────────────────────────┘
    ↓
┌─────────────────────────────────────┐
│  External Services                   │
│  ├── Supabase (Database + Realtime) │
│  ├── Upstash (Redis)                │
│  ├── Firebase (Auth)                │
│  ├── OpenAI (Whisper + Embeddings)  │
│  ├── Google AI (Gemini)             │
│  └── Sentry (Error Tracking)        │
└─────────────────────────────────────┘
```

**CI/CD Pipeline:**

```
GitHub Push
    ↓
GitHub Actions
    ├── Lint & Type Check
    ├── Unit Tests
    ├── Build Docker Images
    ├── Push to Artifact Registry
    └── Deploy to Cloud Run
    ↓
Smoke Tests
    ↓
Production (if tests pass)
```

---

**Last Updated:** April 11, 2026
