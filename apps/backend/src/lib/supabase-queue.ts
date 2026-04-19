/**
 * Supabase-backed job queue — production replacement for Redis/BullMQ.
 *
 * Uses PostgreSQL optimistic locking via Supabase to ensure jobs are
 * processed exactly once. No Redis or external queue required.
 *
 * Job lifecycle:  pending → running → completed | failed
 *                 failed (with retries remaining) → pending (after backoff delay)
 */

import { supabase } from '../db/supabase.js';
import { logger } from '../utils/logger.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type JobType = 'bot-launch' | 'transcription' | 'ai-pipeline' | 'export';
export type JobStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface QueueJob<T = Record<string, unknown>> {
  id: string;
  type: JobType;
  data: T;
  status: JobStatus;
  attempts: number;
  maxAttempts: number;
  errorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  scheduledAt: string;
}

export interface EnqueueOptions {
  maxAttempts?: number;
  /** Schedule job to run after this many milliseconds (default: immediately) */
  delayMs?: number;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Insert a new job into the queue.
 * Returns the new job's ID.
 */
export async function enqueue<T extends Record<string, unknown>>(
  type: JobType,
  data: T,
  options: EnqueueOptions = {}
): Promise<{ id: string }> {
  const { maxAttempts = 3, delayMs = 0 } = options;
  const scheduledAt = new Date(Date.now() + delayMs).toISOString();

  const { data: job, error } = await supabase
    .from('job_queue')
    .insert({
      type,
      data: data as any,
      status: 'pending',
      attempts: 0,
      max_attempts: maxAttempts,
      scheduled_at: scheduledAt,
    } as any)
    .select('id')
    .single();

  if (error || !job) {
    logger.error({ err: error, type }, 'Failed to enqueue job');
    throw new Error(`Failed to enqueue job "${type}": ${error?.message ?? 'Unknown error'}`);
  }

  logger.info({ jobId: (job as any).id, type }, '📥 Job enqueued');
  return { id: (job as any).id };
}

/**
 * Atomically claim the next pending job of the given types.
 *
 * Uses optimistic locking:
 *   1. SELECT the next eligible pending job
 *   2. UPDATE its status to 'running' WHERE status IS STILL 'pending'
 *   3. If the UPDATE returns 0 rows, another replica claimed it — skip
 *
 * This is safe for single-instance deployments and low concurrency.
 */
export async function claimNextJob(types: JobType[]): Promise<QueueJob | null> {
  // Step 1: find next eligible job
  const { data: candidates, error: selectErr } = await supabase
    .from('job_queue')
    .select('*')
    .in('type', types as string[])
    .eq('status', 'pending')
    .lte('scheduled_at', new Date().toISOString())
    .order('scheduled_at', { ascending: true })
    .limit(1);

  if (selectErr) {
    logger.error({ err: selectErr }, 'Failed to query job queue');
    return null;
  }

  if (!candidates || candidates.length === 0) {
    return null;
  }

  const candidate = candidates[0] as any;

  // Step 2: atomically claim it (optimistic lock)
  const { data: claimed, error: updateErr } = await supabase
    .from('job_queue')
    .update({
      status: 'running',
      attempts: candidate.attempts + 1,
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', candidate.id)
    .eq('status', 'pending') // Guard: only claim if still pending
    .select()
    .single();

  if (updateErr || !claimed) {
    // Someone else claimed it concurrently — not an error
    return null;
  }

  logger.info({ jobId: candidate.id, type: candidate.type, attempts: candidate.attempts + 1 }, '🔒 Job claimed');
  return mapRow(claimed as any);
}

/**
 * Mark a job as successfully completed.
 */
export async function completeJob(jobId: string): Promise<void> {
  const { error } = await supabase
    .from('job_queue')
    .update({
      status: 'completed',
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', jobId);

  if (error) {
    logger.error({ err: error, jobId }, 'Failed to mark job completed');
  } else {
    logger.info({ jobId }, '✅ Job completed');
  }
}

/**
 * Mark a job as failed.
 * If attempts < maxAttempts, reschedule it with exponential backoff.
 */
export async function failJob(
  jobId: string,
  errorMessage: string,
  attempts: number,
  maxAttempts: number
): Promise<void> {
  const willRetry = attempts < maxAttempts;
  const backoffMs = Math.min(attempts * 10_000, 120_000); // 10s, 20s, 30s … max 2 min
  const scheduledAt = new Date(Date.now() + backoffMs).toISOString();

  const updateData: Record<string, any> = {
    status: willRetry ? 'pending' : 'failed',
    error_message: errorMessage,
    updated_at: new Date().toISOString(),
  };
  if (willRetry) {
    updateData.scheduled_at = scheduledAt;
  }

  const { error } = await supabase
    .from('job_queue')
    .update(updateData as any)
    .eq('id', jobId);

  if (error) {
    logger.error({ err: error, jobId }, 'Failed to update failed job');
  } else if (willRetry) {
    logger.warn({ jobId, attempts, maxAttempts, backoffMs }, '🔄 Job failed — queued for retry');
  } else {
    logger.error({ jobId, errorMessage }, '❌ Job permanently failed');
  }
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

function mapRow(row: any): QueueJob {
  return {
    id: row.id,
    type: row.type as JobType,
    data: row.data,
    status: row.status as JobStatus,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    scheduledAt: row.scheduled_at,
  };
}
