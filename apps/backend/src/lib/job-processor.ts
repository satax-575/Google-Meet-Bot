/**
 * Unified job processor — Supabase job queue replacement for BullMQ workers.
 *
 * Polls the `job_queue` table every POLL_INTERVAL_MS and processes jobs:
 *   - bot-launch      → triggers Cloud Run Job to run the bot container
 *   - transcription   → downloads audio from GCS and transcribes via Whisper
 *   - ai-pipeline     → generates summaries (Gemini) and embeddings (OpenAI)
 *   - export          → generates PDF/markdown/JSON exports
 *
 * Runs inside the backend server process. No Redis or external queue service needed.
 */

import { JobsClient } from '@google-cloud/run';
import { config } from '../config/index.js';
import { logger } from '../utils/logger.js';
import { supabase } from '../db/supabase.js';

import { claimNextJob, completeJob, failJob, QueueJob } from './supabase-queue.js';
import { GeminiService } from '../services/gemini.service.js';
import { EmbeddingsService } from '../services/embeddings.service.js';
import { WhisperService } from '../services/whisper.service.js';
import { downloadAudioChunk } from './storage.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const POLL_INTERVAL_MS = 5_000; // poll every 5 seconds
const ALL_JOB_TYPES = ['bot-launch', 'transcription', 'ai-pipeline', 'export'] as const;

// ---------------------------------------------------------------------------
// Lazy-initialised services (avoid startup crash if keys not set)
// ---------------------------------------------------------------------------

let geminiService: GeminiService | null = null;
let embeddingsService: EmbeddingsService | null = null;
let whisperService: WhisperService | null = null;
let cloudRunClient: JobsClient | null = null;

function getGeminiService(): GeminiService {
  if (!geminiService) geminiService = new GeminiService();
  return geminiService;
}
function getEmbeddingsService(): EmbeddingsService {
  if (!embeddingsService) embeddingsService = new EmbeddingsService();
  return embeddingsService;
}
function getWhisperService(): WhisperService {
  if (!whisperService) whisperService = new WhisperService();
  return whisperService;
}
function getCloudRunClient(): JobsClient {
  if (!cloudRunClient) cloudRunClient = new JobsClient();
  return cloudRunClient;
}

// ---------------------------------------------------------------------------
// Job Handlers
// ---------------------------------------------------------------------------

/** Launch the bot as a Cloud Run Job */
async function handleBotLaunch(job: QueueJob): Promise<void> {
  const { sessionId, meetUrl, botName } = job.data as {
    sessionId: string;
    meetUrl: string;
    botName?: string;
  };

  logger.info({ jobId: job.id, sessionId, meetUrl }, '🤖 Processing bot-launch job');

  // Mark session as 'joining' immediately so the UI updates
  await supabase
    .from('sessions')
    .update({ status: 'joining', updated_at: new Date().toISOString() } as any)
    .eq('id', sessionId);

  // ---------------------------------------------------------------------------
  // CRITICAL: BACKEND_URL MUST be set — never rely on a generated fallback.
  // The generated URL (using project ID) is wrong because GCP URLs use the
  // project NUMBER not the project ID string.
  // ---------------------------------------------------------------------------
  const backendUrl = config.backendUrl;
  if (!backendUrl) {
    const errMsg =
      'BACKEND_URL environment variable is not set. ' +
      'Set it to the backend Cloud Run URL (e.g. https://meet-bot-backend-XXXXX.REGION.run.app)';
    logger.error({ sessionId }, errMsg);
    await supabase
      .from('sessions')
      .update({
        status: 'failed',
        error_message: errMsg,
        updated_at: new Date().toISOString(),
      } as any)
      .eq('id', sessionId);
    throw new Error(errMsg);
  }

  const jobName = `projects/${config.gcp.projectId}/locations/${config.bot.cloudRunRegion}/jobs/${config.bot.cloudRunJobName}`;
  logger.info({ jobName, sessionId, webhookUrl: `${backendUrl}/api/bot/webhook` }, '🚀 Triggering Cloud Run Job for bot');

  try {
    const client = getCloudRunClient();
    const [operation] = await client.runJob({
      name: jobName,
      overrides: {
        containerOverrides: [
          {
            env: [
              { name: 'SESSION_ID',               value: sessionId },
              { name: 'MEET_URL',                 value: meetUrl },
              { name: 'BOT_NAME',                 value: botName ?? 'Meeting Bot' },
              { name: 'BACKEND_WEBHOOK_URL',       value: `${backendUrl}/api/bot/webhook` },
              { name: 'WEBHOOK_SECRET',            value: config.bot.webhookSecret },
              { name: 'NODE_ENV',                 value: config.nodeEnv },
              { name: 'GCP_PROJECT_ID',           value: config.gcp.projectId },
              // Pass storage bucket so the bot uploads to the SAME bucket the backend reads from
              { name: 'GCP_STORAGE_BUCKET_AUDIO', value: config.gcp.storageBucketAudio },
              // Auth bucket: bot downloads pre-authenticated Google cookies from here on startup
              { name: 'GCS_AUTH_BUCKET',          value: config.gcp.authBucket },
            ],
          },
        ],
        taskCount: 1,
        timeout: { seconds: 3600 }, // 1 hour max
      },
    });

    logger.info({ jobId: job.id, sessionId, operationName: operation.name }, '✅ Cloud Run Job launched');
  } catch (err: any) {
    const errMsg = `Cloud Run Job launch failed: ${err?.message ?? String(err)}`;
    logger.error({ err, sessionId, jobName }, errMsg);

    // Persist error so the user sees it in the UI dashboard
    await supabase
      .from('sessions')
      .update({
        status: 'failed',
        error_message: errMsg,
        updated_at: new Date().toISOString(),
      } as any)
      .eq('id', sessionId);

    throw new Error(errMsg);
  }
}

/** Transcribe one audio chunk from GCS via Whisper */
async function handleTranscription(job: QueueJob): Promise<void> {
  const { sessionId, audioChunkId, chunkIndex } = job.data as {
    sessionId: string;
    audioChunkId: string;
    audioUrl: string;
    chunkIndex: number;
  };

  logger.info({ jobId: job.id, sessionId, chunkIndex }, '🎙️ Processing transcription job');

  const audioBuffer = await downloadAudioChunk(sessionId, chunkIndex);
  const whisper = getWhisperService();
  const segments = await whisper.transcribeChunk(audioBuffer, chunkIndex);

  for (const segment of segments) {
    const { error } = await supabase.from('transcript_chunks').insert({
      session_id: sessionId,
      text: segment.text,
      metadata: {
        chunkIndex,
        startTime: segment.start,
        endTime: segment.end,
        confidence: segment.confidence ?? 0.95,
        audioChunkId,
      },
    } as any);

    if (error) {
      throw new Error(`Failed to store transcript segment: ${error.message}`);
    }
  }

  logger.info({ jobId: job.id, sessionId, chunkIndex, segments: segments.length }, '✅ Transcription stored');
}

/** Run summarize + embed tasks via Gemini / OpenAI */
async function handleAIPipeline(job: QueueJob): Promise<void> {
  const { sessionId, tasks } = job.data as {
    sessionId: string;
    transcriptId: string;
    tasks: ('summarize' | 'diarize' | 'embed')[];
  };

  logger.info({ jobId: job.id, sessionId, tasks }, '🤖 Processing AI pipeline job');

  for (const task of tasks) {
    if (task === 'summarize') {
      const { data: chunks, error } = await supabase
        .from('transcript_chunks')
        .select('text')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });

      if (error || !chunks || chunks.length === 0) {
        throw new Error('No transcript chunks found for summarization');
      }

      const fullTranscript = (chunks as any[]).map((c) => c.text).join('\n\n');
      const summary = await getGeminiService().summarize(fullTranscript);

      // Upsert summary
      const { data: existing } = await supabase
        .from('summaries')
        .select('id')
        .eq('session_id', sessionId)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('summaries')
          .update({
            executive_summary: summary.executiveSummary,
            key_topics: summary.keyTopics,
            action_items: summary.actionItems,
            decisions_made: summary.decisions,
            updated_at: new Date().toISOString(),
          } as any)
          .eq('session_id', sessionId);
      } else {
        await supabase.from('summaries').insert({
          session_id: sessionId,
          executive_summary: summary.executiveSummary,
          key_topics: summary.keyTopics,
          action_items: summary.actionItems,
          decisions_made: summary.decisions,
          sentiment_arc: [{ sentiment: summary.sentiment, score: summary.confidenceScore, timestamp: 0 }],
        } as any);
      }

      // Mark session completed
      await supabase
        .from('sessions')
        .update({ status: 'completed', updated_at: new Date().toISOString() } as any)
        .eq('id', sessionId);

      logger.info({ sessionId }, '✅ Summary generated and stored');
    }

    if (task === 'embed') {
      const { data: chunks } = await supabase
        .from('transcript_chunks')
        .select('id, text')
        .eq('session_id', sessionId)
        .is('embedding', null)
        .order('created_at', { ascending: true });

      if (chunks && chunks.length > 0) {
        const embedService = getEmbeddingsService();
        const embeddings = await embedService.generateTranscriptEmbeddings(chunks as any);
        for (const { id, embedding } of embeddings) {
          await supabase.from('transcript_chunks').update({ embedding } as any).eq('id', id);
        }
        logger.info({ sessionId, count: embeddings.length }, '✅ Embeddings stored');
      }
    }

    if (task === 'diarize') {
      logger.warn({ sessionId }, '⚠️ Diarization not implemented — skipping');
    }
  }
}

/** Generate a downloadable export for a session */
async function handleExport(job: QueueJob): Promise<void> {
  const { sessionId, format } = job.data as {
    sessionId: string;
    userId: string;
    format: 'pdf' | 'markdown' | 'json';
    includeTranscript: boolean;
    includeSummary: boolean;
  };

  logger.info({ jobId: job.id, sessionId, format }, '📄 Processing export job (stub)');
  logger.warn({ sessionId }, 'Export processing is a stub — not yet implemented');
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

async function dispatch(job: QueueJob): Promise<void> {
  switch (job.type) {
    case 'bot-launch':    return handleBotLaunch(job);
    case 'transcription': return handleTranscription(job);
    case 'ai-pipeline':   return handleAIPipeline(job);
    case 'export':        return handleExport(job);
    default:
      throw new Error(`Unknown job type: ${(job as any).type}`);
  }
}

// ---------------------------------------------------------------------------
// Processor (polling loop)
// ---------------------------------------------------------------------------

let pollTimer: ReturnType<typeof setInterval> | null = null;
let isProcessing = false;

/** Start the background polling processor. */
export function startJobProcessor(): void {
  if (pollTimer) {
    logger.warn('Job processor already running');
    return;
  }

  logger.info({ intervalMs: POLL_INTERVAL_MS }, '⚙️ Starting Supabase job processor');

  pollTimer = setInterval(async () => {
    if (isProcessing) return;
    isProcessing = true;

    try {
      let processed = 0;
      while (processed < 10) {
        const job = await claimNextJob(ALL_JOB_TYPES as any);
        if (!job) break;

        logger.info({ jobId: job.id, type: job.type, attempt: job.attempts }, '▶️ Running job');

        try {
          await dispatch(job);
          await completeJob(job.id);
          processed++;
        } catch (err: any) {
          const errorMessage = err?.message ?? String(err);
          logger.error({ err, jobId: job.id, type: job.type }, '❌ Job execution failed');
          await failJob(job.id, errorMessage, job.attempts, job.maxAttempts);
          break;
        }
      }
    } catch (err) {
      logger.error({ err }, '❌ Job processor tick failed');
    } finally {
      isProcessing = false;
    }
  }, POLL_INTERVAL_MS);

  logger.info('✅ Job processor started — polling every 5 seconds');
}

/** Stop the background polling processor gracefully. */
export async function stopJobProcessor(): Promise<void> {
  if (!pollTimer) return;

  clearInterval(pollTimer);
  pollTimer = null;

  const deadline = Date.now() + 30_000;
  while (isProcessing && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 500));
  }

  logger.info('✅ Job processor stopped');
}
