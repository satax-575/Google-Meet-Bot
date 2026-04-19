/**
 * Queue API — thin wrapper over the Supabase job queue.
 *
 * Replaces BullMQ / Redis. All queue operations are backed by the
 * `job_queue` table in Supabase PostgreSQL.
 *
 * The actual job processing is handled by `job-processor.ts`.
 */

import { enqueue } from './supabase-queue.js';
import { logger } from '../utils/logger.js';

// ---------------------------------------------------------------------------
// Job data types (re-exported for consumers)
// ---------------------------------------------------------------------------

export interface BotLaunchJobData {
  sessionId: string;
  meetUrl: string;
  userId: string;
  botName?: string;
}

export interface TranscriptionJobData {
  sessionId: string;
  audioChunkId: string;
  audioUrl: string;
  chunkIndex: number;
}

export interface AIPipelineJobData {
  sessionId: string;
  transcriptId: string;
  tasks: ('summarize' | 'diarize' | 'embed')[];
  delayMs?: number;
}

export interface ExportJobData {
  sessionId: string;
  userId: string;
  format: 'pdf' | 'markdown' | 'json';
  includeTranscript: boolean;
  includeSummary: boolean;
}

// ---------------------------------------------------------------------------
// Helper functions to enqueue each job type
// ---------------------------------------------------------------------------

/** Enqueue a bot-launch job for a new session. */
export async function launchBot(data: BotLaunchJobData) {
  try {
    const job = await enqueue('bot-launch', data as any, { maxAttempts: 3 });
    logger.info({ jobId: job.id, sessionId: data.sessionId }, '🤖 Bot launch job queued');
    return job;
  } catch (error) {
    logger.error({ err: error, sessionId: data.sessionId }, '❌ Failed to queue bot launch job');
    throw error;
  }
}

/** Enqueue a transcription job for one audio chunk. */
export async function transcribeAudio(data: TranscriptionJobData) {
  try {
    const job = await enqueue('transcription', data as any, { maxAttempts: 5 });
    logger.info({ jobId: job.id, audioChunkId: data.audioChunkId }, '🎙️ Transcription job queued');
    return job;
  } catch (error) {
    logger.error({ err: error, audioChunkId: data.audioChunkId }, '❌ Failed to queue transcription job');
    throw error;
  }
}

/** Enqueue an AI pipeline job (summarize / embed / diarize). */
export async function processAIPipeline(data: AIPipelineJobData) {
  try {
    const job = await enqueue('ai-pipeline', data as any, {
      maxAttempts: 3,
      // Favor explicit delayMs if provided, else use default wait
      delayMs: data.delayMs ?? (data.tasks.includes('summarize') ? 5_000 : 0),
    });
    logger.info({ jobId: job.id, sessionId: data.sessionId, tasks: data.tasks }, '🤖 AI pipeline job queued');
    return job;
  } catch (error) {
    logger.error({ err: error, sessionId: data.sessionId }, '❌ Failed to queue AI pipeline job');
    throw error;
  }
}

/** Enqueue an export generation job. */
export async function generateExport(data: ExportJobData) {
  try {
    const job = await enqueue('export', data as any, { maxAttempts: 2 });
    logger.info({ jobId: job.id, sessionId: data.sessionId, format: data.format }, '📄 Export job queued');
    return job;
  } catch (error) {
    logger.error({ err: error, sessionId: data.sessionId }, '❌ Failed to queue export job');
    throw error;
  }
}

/**
 * No-op: kept for backwards compatibility with index.ts shutdown handler.
 * The Supabase queue has no persistent connections to close.
 */
export async function closeQueues(): Promise<void> {
  logger.info('Supabase queue: no connections to close');
}
