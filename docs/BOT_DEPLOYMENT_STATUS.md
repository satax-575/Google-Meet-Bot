# Bot Deployment Status

## Current State (Development Mode)

### ⚠️ Bot is NOT Actually Launching

The bot launcher worker is currently in **simulation mode**. When you create a session:

1. ✅ Session is created in database (status: `pending`)
2. ✅ Bot launch job is queued in Redis
3. ✅ Worker processes the job and updates status to `joining`
4. ⚠️ **Bot container is NOT actually launched** (simulated)
5. ✅ Status updates to `recording` after 3 seconds
6. ❌ **No bot joins your Google Meet** (nothing visible in Meet)

### Why You Don't See the Bot

The bot code exists in `apps/bot/` but it's never executed because:

- The bot-launcher worker has a TODO comment for Cloud Run Jobs API integration
- It simulates the launch instead of actually calling GCP to start the bot container
- The bot needs to run as a Cloud Run Job with proper environment variables

### What's Working

✅ **Frontend**: Session UI, status updates, realtime subscriptions
✅ **Backend API**: All routes, authentication, job queueing
✅ **Database**: Schema, RLS policies, realtime channels
✅ **Workers**: Job processing (simulated), status updates
✅ **Bot Code**: Complete implementation (just not deployed)

### What's NOT Working

❌ **Actual bot deployment**: Bot container never starts
❌ **Google Meet joining**: No bot appears in your meeting
❌ **Audio capture**: No audio is recorded
❌ **Transcription**: No transcripts generated (no audio to transcribe)
❌ **Summary generation**: No summaries (no transcripts to summarize)

## How to Actually Deploy the Bot

### Option 1: Local Development (Quick Test)

Run the bot locally to test it:

```bash
cd apps/bot

# Set environment variables
export SESSION_ID="your-session-uuid"
export MEET_URL="https://meet.google.com/xxx-xxxx-xxx"
export BOT_NAME="Meeting Bot"
export BACKEND_WEBHOOK_URL="http://localhost:3001/api/bot/webhook"
export WEBHOOK_SECRET="your-webhook-secret"

# Install dependencies
npm install

# Run the bot
npm run dev
```

**Note**: This requires:
- Google account cookies (bot needs to be logged in)
- Playwright browsers installed (`npx playwright install chromium`)
- Backend running to receive webhooks

### Option 2: Cloud Run Jobs (Production)

1. **Build Docker image**:
```bash
cd apps/bot
docker build -t gcr.io/YOUR_PROJECT_ID/meet-bot:latest .
docker push gcr.io/YOUR_PROJECT_ID/meet-bot:latest
```

2. **Create Cloud Run Job**:
```bash
gcloud run jobs create meet-bot \
  --image gcr.io/YOUR_PROJECT_ID/meet-bot:latest \
  --region us-central1 \
  --memory 2Gi \
  --cpu 2 \
  --max-retries 0 \
  --task-timeout 3600s \
  --set-secrets SESSION_ID=SESSION_ID:latest,WEBHOOK_SECRET=WEBHOOK_SECRET:latest
```

3. **Update bot-launcher worker**:

Uncomment and configure the Cloud Run Jobs API call in:
`apps/backend/src/workers/bot-launcher.worker.ts`

```typescript
// Install dependency
npm install @google-cloud/run

// In processBotLaunch function:
const { JobsClient } = require('@google-cloud/run').v2;
const client = new JobsClient();

const [operation] = await client.runJob({
  name: `projects/${PROJECT_ID}/locations/${REGION}/jobs/meet-bot`,
  overrides: {
    containerOverrides: [{
      env: [
        { name: 'SESSION_ID', value: sessionId },
        { name: 'MEET_URL', value: meetUrl },
        { name: 'BOT_NAME', value: botName },
        { name: 'BACKEND_WEBHOOK_URL', value: config.backendUrl + '/api/bot/webhook' },
      ]
    }]
  }
});
```

### Option 3: Manual Testing

For quick testing without full deployment:

1. Create a session in the UI
2. Copy the session ID from the URL
3. Run the bot locally with that session ID
4. The bot will join the meeting and send webhooks to your backend

## Google Account Setup

The bot needs a Google account to join Meet. You have two options:

### Option A: Service Account (Recommended)

1. Create a dedicated Google Workspace account for the bot
2. Log in to Google Meet once manually
3. Extract session cookies using browser DevTools
4. Store cookies in GCP Secret Manager
5. Bot loads cookies on startup

### Option B: OAuth Flow (Complex)

1. Implement Google OAuth in bot
2. User authorizes bot to join meetings on their behalf
3. Bot uses OAuth tokens to authenticate
4. Requires user consent for each session

## Next Steps

To get the bot actually working:

1. **Immediate**: Test bot locally with manual session ID
2. **Short-term**: Set up Cloud Run Jobs and update worker
3. **Medium-term**: Implement Google account cookie management
4. **Long-term**: Add monitoring, error recovery, and scaling

## Status Messages Explained

| Status | Meaning | What's Happening |
|--------|---------|------------------|
| `pending` | Session created | Waiting for worker to pick up job |
| `joining` | Bot starting | Worker is launching bot (or simulating) |
| `recording` | Bot active | Bot should be in meeting capturing audio |
| `processing` | Meeting ended | AI pipeline generating summary |
| `completed` | Done | Summary ready |
| `failed` | Error | Something went wrong |
| `interrupted` | User stopped | User clicked "Stop Session" |

## Troubleshooting

### "Bot stuck on joining/launching"

- Check backend logs: `docker logs backend-container`
- Check worker is running: Look for "Bot launcher worker started"
- Check Redis connection: Worker needs Redis to process jobs

### "No bot appears in Google Meet"

- This is expected in dev mode (bot is simulated)
- To fix: Deploy bot to Cloud Run Jobs (see Option 2 above)

### "Summary not available"

- Summary only generates after meeting ends
- Requires actual transcripts (which require actual audio)
- In dev mode, no audio = no transcripts = no summary

---

**Last Updated**: April 14, 2026
