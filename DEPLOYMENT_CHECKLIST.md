# Production Deployment Checklist

## ✅ What's Already Configured

### Backend Services
- ✅ **Supabase**: Properly initialized with service role key
- ✅ **Firebase Auth**: Admin SDK configured with credentials
- ✅ **Redis/BullMQ**: Upstash Redis with fallback to dev mode
- ✅ **Google Cloud Storage**: Audio and exports buckets configured
- ✅ **OpenAI Whisper**: Transcription service ready
- ✅ **Google Gemini**: Summarization and chat service ready
- ✅ **OpenAI Embeddings**: Vector embeddings for RAG
- ✅ **Cloud Run Jobs**: Bot launcher worker integrated

### Code Quality
- ✅ All services properly imported and initialized
- ✅ Error handling and logging throughout
- ✅ TypeScript types defined
- ✅ Graceful degradation (dev mode when Redis unavailable)
- ✅ Webhook authentication with secrets
- ✅ Rate limiting configured
- ✅ CORS and security headers

### Database
- ✅ Schema with pgvector extension
- ✅ Vector search function defined
- ✅ Row-level security policies
- ✅ Realtime enabled tables

### Bot
- ✅ Playwright integration
- ✅ Audio capture via Web Audio API
- ✅ Webhook client for status updates
- ✅ Participant tracking
- ✅ Session monitoring

## 🔧 What You Need to Do

### 1. Set Up GCP Project (15 minutes)

```bash
# Set your project ID
export GCP_PROJECT_ID="your-project-id"

# Login and set project
gcloud auth login
gcloud config set project ${GCP_PROJECT_ID}

# Enable APIs
gcloud services enable \
    run.googleapis.com \
    containerregistry.googleapis.com \
    cloudbuild.googleapis.com \
    secretmanager.googleapis.com \
    storage.googleapis.com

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

### 2. Configure Secrets (10 minutes)

```bash
cd CODE_KIRO
./scripts/setup-secrets.sh
```

You'll need:
- Supabase Service Role Key (from Supabase Dashboard > Settings > API)
- Firebase Private Key (from Firebase Console > Project Settings > Service Accounts)
- Redis URL (from Upstash Console)
- OpenAI API Key (from OpenAI Platform)
- Gemini API Key (from Google AI Studio)
- Bot Webhook Secret (generate: `openssl rand -hex 32`)

### 3. Set Up Google Account for Bot (20 minutes)

**Option A: Extract Cookies (Easier)**

1. Create a dedicated Google account for the bot
2. Login to Google Meet in Chrome
3. Open DevTools (F12) > Application > Cookies > https://google.com
4. Copy these cookies: SID, HSID, SSID, APISID, SAPISID
5. Create `cookies.json`:

```json
[
  {"name": "SID", "value": "...", "domain": ".google.com"},
  {"name": "HSID", "value": "...", "domain": ".google.com"},
  {"name": "SSID", "value": "...", "domain": ".google.com"},
  {"name": "APISID", "value": "...", "domain": ".google.com"},
  {"name": "SAPISID", "value": "...", "domain": ".google.com"}
]
```

6. Store in Secret Manager:
```bash
gcloud secrets create google-meet-cookies --data-file=cookies.json
rm cookies.json
```

**Option B: OAuth (More Secure, More Complex)**
- Implement Google OAuth flow in bot
- Requires user consent per session
- See Google OAuth documentation

### 4. Update Environment Variables (5 minutes)

**Backend** (`apps/backend/.env`):
```bash
GCP_PROJECT_ID=your-actual-project-id
CLOUD_RUN_BOT_JOB_NAME=meet-bot
CLOUD_RUN_REGION=us-central1
SUPABASE_URL=https://xxx.supabase.co
SUPABASE_SERVICE_ROLE_KEY=xxx
FIREBASE_PROJECT_ID=xxx
FIREBASE_CLIENT_EMAIL=xxx@xxx.iam.gserviceaccount.com
FIREBASE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
REDIS_URL=rediss://xxx@xxx.upstash.io:6379
OPENAI_API_KEY=sk-xxx
GEMINI_API_KEY=xxx
BOT_WEBHOOK_SECRET=xxx
GCP_STORAGE_BUCKET_AUDIO=meet-bot-audio-your-project
GCP_STORAGE_BUCKET_EXPORTS=meet-bot-exports-your-project
```

**Frontend** (`apps/frontend/.env.local`):
```bash
NEXT_PUBLIC_API_URL=https://backend-xxx.run.app
NEXT_PUBLIC_SUPABASE_URL=https://xxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=xxx
NEXT_PUBLIC_FIREBASE_API_KEY=xxx
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=xxx.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=xxx
```

### 5. Deploy Database Schema (5 minutes)

1. Go to Supabase Dashboard > SQL Editor
2. Run `database-schema.sql`
3. Run `database-vector-search.sql`
4. Enable Realtime:
   - Database > Replication
   - Enable for: `sessions`, `transcript_chunks`, `summaries`

### 6. Deploy Backend (10 minutes)

```bash
cd CODE_KIRO

# Install dependencies
cd apps/backend && npm install && cd ../..

# Deploy
./scripts/deploy-backend.sh
```

Save the backend URL output.

### 7. Deploy Bot (10 minutes)

```bash
# Install dependencies
cd apps/bot && npm install && cd ../..

# Deploy
./scripts/deploy-bot.sh
```

### 8. Deploy Frontend (10 minutes)

```bash
cd apps/frontend

# Install dependencies
npm install

# Deploy to Vercel
npm install -g vercel
vercel --prod
```

Or use Vercel Dashboard to import from GitHub.

### 9. Test End-to-End (10 minutes)

1. Open frontend URL
2. Login with Google
3. Create a session with a test Meet URL
4. Check status progression: `pending` → `joining` → `recording`
5. Join the Google Meet yourself
6. Verify bot appears in participants
7. Speak for 30 seconds
8. Check transcripts appear in UI
9. End meeting
10. Verify summary is generated

### 10. Monitor and Debug

**Check Backend Logs:**
```bash
gcloud logging read 'resource.type=cloud_run_revision AND resource.labels.service_name=backend' --limit 50
```

**Check Bot Logs:**
```bash
gcloud logging read 'resource.type=cloud_run_job AND resource.labels.job_name=meet-bot' --limit 50
```

**Check Database:**
```sql
-- Check sessions
SELECT id, status, meet_url, created_at FROM sessions ORDER BY created_at DESC LIMIT 10;

-- Check transcripts
SELECT session_id, COUNT(*) FROM transcript_chunks GROUP BY session_id;

-- Check summaries
SELECT session_id, created_at FROM summaries ORDER BY created_at DESC;
```

## 🚨 Common Issues

### Bot Not Joining
- **Cause**: Google cookies expired or invalid
- **Fix**: Re-extract cookies and update secret

### Backend Can't Launch Bot
- **Cause**: Missing IAM permissions
- **Fix**: Grant `roles/run.invoker` to backend service account

### Transcription Failing
- **Cause**: OpenAI API key invalid or quota exceeded
- **Fix**: Check API key and billing

### Summary Not Generating
- **Cause**: Gemini API key invalid
- **Fix**: Verify API key from Google AI Studio

### Redis Connection Failed
- **Cause**: Upstash URL incorrect or network issue
- **Fix**: Verify URL, check if IP whitelisting needed

## 📊 Cost Estimates

**Monthly costs for 50 meetings (30 min avg):**
- Cloud Run Backend: $10-20
- Cloud Run Jobs (Bot): $30-50
- Cloud Storage: $2-5
- Supabase: $0-25
- Upstash Redis: $0-10
- OpenAI Whisper: ~$9 (25 hours × $0.006/min)
- Google Gemini: ~$1
- **Total: ~$50-120/month**

## 🎯 Success Criteria

- [ ] Backend health endpoint returns 200
- [ ] Bot successfully joins Google Meet
- [ ] Audio is captured and uploaded to GCS
- [ ] Transcripts appear in real-time
- [ ] Summary is generated after meeting ends
- [ ] RAG chat works with transcript
- [ ] No errors in logs
- [ ] All services properly authenticated

## 📝 Next Steps After Deployment

1. Set up monitoring and alerts
2. Configure CI/CD with GitHub Actions
3. Add Sentry for error tracking
4. Implement cost optimization
5. Add more AI features (sentiment, topics)
6. Scale to handle concurrent meetings

---

**Total Setup Time: ~90 minutes**

Once deployed, your bot will be production-ready and actually joining Google Meet meetings!
