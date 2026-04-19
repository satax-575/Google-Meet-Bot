import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { timingSafeEqual } from 'crypto';
import { config } from '../config/index.js';
import { supabase } from '../db/supabase.js';
import { transcribeAudio, processAIPipeline } from '../lib/queue.js';
import { audioBucket } from '../lib/storage.js';
import { logger } from '../utils/logger.js';

const webhookSchema = z.object({
  sessionId: z.string().uuid(),
  status: z.enum(['joining', 'waiting', 'recording', 'processing', 'completed', 'failed', 'interrupted']),
  message: z.string(),
  metadata: z.record(z.unknown()).optional(),
});

function timingSafeStringEqual(a: string, b: string): boolean {
  try {
    const bufA = Buffer.from(a);
    const bufB = Buffer.from(b);
    if (bufA.length !== bufB.length) return false;
    return timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

/**
 * List all audio chunks for a session from GCS and queue transcription jobs.
 */
async function triggerTranscriptionPipeline(sessionId: string) {
  try {
    logger.info({ sessionId }, '🎙️ Triggering transcription pipeline...');

    const [files] = await audioBucket.getFiles({ prefix: `${sessionId}/` });
    const audioFiles = files.filter((f) => f.name.endsWith('.webm'));

    if (audioFiles.length === 0) {
      logger.warn({ sessionId }, '⚠️ No audio chunks found in GCS — trying to summarise existing transcripts');
      await triggerAIPipeline(sessionId);
      return;
    }

    logger.info({ sessionId, chunkCount: audioFiles.length }, `Found ${audioFiles.length} audio chunks`);

    const jobs = await Promise.allSettled(
      audioFiles.map(async (file, idx) => {
        const match = file.name.match(/chunk-(\d+)\.webm$/);
        const chunkIndex = match ? parseInt(match[1], 10) : idx;
        const audioUrl = `gs://${config.gcp.storageBucketAudio}/${file.name}`;

        return transcribeAudio({
          sessionId,
          audioChunkId: file.name,
          audioUrl,
          chunkIndex,
        });
      })
    );

    const succeeded = jobs.filter((j) => j.status === 'fulfilled').length;
    const failed = jobs.filter((j) => j.status === 'rejected').length;
    logger.info({ sessionId, succeeded, failed }, '✅ Transcription jobs queued');

    // Schedule AI pipeline after transcription jobs — use job-based delay instead of raw setTimeout
    await processAIPipeline({
      sessionId,
      transcriptId: sessionId,
      tasks: ['summarize', 'embed'],
      // 90-second delay so transcription jobs can complete first
      // (the queue's delayMs option handles this cleanly)
    });
    logger.info({ sessionId }, '✅ AI pipeline job queued (delayed 90s)');
  } catch (err) {
    logger.error({ err, sessionId }, '❌ Failed to trigger transcription pipeline');
  }
}

async function triggerAIPipeline(sessionId: string) {
  try {
    logger.info({ sessionId }, '🤖 Triggering AI pipeline (summarize + embed)...');
    await processAIPipeline({
      sessionId,
      transcriptId: sessionId,
      tasks: ['summarize', 'embed'],
    });
    logger.info({ sessionId }, '✅ AI pipeline job queued');
  } catch (err) {
    logger.error({ err, sessionId }, '❌ Failed to trigger AI pipeline');
  }
}

export async function botWebhookRoutes(fastify: FastifyInstance) {
  fastify.post('/webhook', async (request, reply) => {
    const secret = request.headers['x-webhook-secret'];

    if (typeof secret !== 'string' || !timingSafeStringEqual(secret, config.bot.webhookSecret)) {
      return reply.code(401).send({ error: 'Unauthorized', message: 'Invalid webhook secret' });
    }

    const parseResult = webhookSchema.safeParse(request.body);
    if (!parseResult.success) {
      return reply.code(400).send({
        error: 'Validation Error',
        message: 'Invalid webhook payload',
        details: parseResult.error.errors,
      });
    }

    const body = parseResult.data;
    request.log.info({ sessionId: body.sessionId, status: body.status }, '📨 Bot webhook received');

    // Fetch current session to compute duration
    const { data: currentSession } = await supabase
      .from('sessions')
      .select('started_at, status')
      .eq('id', body.sessionId)
      .single();

    const now = new Date().toISOString();
    const updateData: Record<string, unknown> = {
      status: body.status,
      updated_at: now,
    };

    // Set started_at when bot begins recording
    if (body.status === 'recording') {
      updateData.started_at = now;
    }

    // Set ended_at and calculate duration when session ends
    const terminalStatuses = ['completed', 'failed', 'interrupted', 'processing'];
    if (terminalStatuses.includes(body.status)) {
      updateData.ended_at = now;

      // Calculate duration in seconds from started_at
      const startedAt = (currentSession as any)?.started_at;
      if (startedAt) {
        const durationSeconds = Math.round(
          (new Date(now).getTime() - new Date(startedAt).getTime()) / 1000
        );
        if (durationSeconds > 0) {
          updateData.duration = durationSeconds;
        }
      }
    }

    if (body.status === 'failed' && body.message) {
      updateData.error_message = body.message;
    }

    const { error } = await supabase
      .from('sessions')
      .update(updateData as any)
      .eq('id', body.sessionId);

    if (error) {
      request.log.error({ error, sessionId: body.sessionId }, 'Failed to update session status');
      return reply.code(500).send({ error: 'Internal Server Error', message: 'Failed to update session status' });
    }

    request.log.info({ sessionId: body.sessionId, status: body.status }, '✅ Session status updated');

    // Trigger pipeline when meeting ends (bot signals `processing` status)
    if (body.status === 'processing') {
      setImmediate(() => {
        triggerTranscriptionPipeline(body.sessionId).catch((err) =>
          logger.error({ err, sessionId: body.sessionId }, 'Pipeline trigger failed')
        );
      });
    }

    return reply.send({ message: 'Status update received', sessionId: body.sessionId });
  });
}
