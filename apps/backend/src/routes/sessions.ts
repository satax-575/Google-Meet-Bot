import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { launchBot, transcribeAudio, processAIPipeline } from '../lib/queue.js';
import { audioBucket } from '../lib/storage.js';
import { logger } from '../utils/logger.js';

const createSessionSchema = z.object({
  meetUrl: z.string().url('Must be a valid meeting URL'),
  botName: z.string().min(1).max(50),
  language: z.string().optional().default('en'),
  autoExport: z.boolean().optional().default(false),
});

const sessionIdSchema = z.object({
  id: z.string().uuid(),
});

/** List GCS audio chunks and queue transcription + AI pipeline jobs */
export async function triggerPipelineForSession(sessionId: string) {
  try {
    logger.info({ sessionId }, '🚀 Starting post-session AI pipeline...');
    const [files] = await audioBucket.getFiles({ prefix: `${sessionId}/` });
    const audioFiles = files.filter((f: any) => f.name.endsWith('.webm'));

    if (audioFiles.length > 0) {
      logger.info({ sessionId, chunkCount: audioFiles.length }, '🎙️ Queueing transcription jobs');
      await Promise.allSettled(
        audioFiles.map(async (file: any, idx: number) => {
          const match = file.name.match(/chunk-(\d+)\.webm$/);
          const chunkIndex = match ? parseInt(match[1], 10) : idx;
          return transcribeAudio({
            sessionId,
            audioChunkId: file.name,
            audioUrl: `gs://${file.bucket.name}/${file.name}`,
            chunkIndex,
          });
        })
      );
      logger.info({ sessionId }, '✅ Transcription jobs queued — AI pipeline will run after 90s');
      // Wait for transcription to complete then run AI pipeline
      setTimeout(() => {
        processAIPipeline({ sessionId, transcriptId: sessionId, tasks: ['summarize', 'embed'] })
          .catch(err => logger.error({ err, sessionId }, 'AI pipeline trigger failed'));
      }, 90000);
    } else {
      logger.info({ sessionId }, 'No audio chunks — trying to summarize existing transcripts');
      await processAIPipeline({ sessionId, transcriptId: sessionId, tasks: ['summarize', 'embed'] });
    }
  } catch (err) {
    logger.error({ err, sessionId }, 'triggerPipelineForSession failed');
  }
}

export async function sessionRoutes(fastify: FastifyInstance) {
  // Create new session
  fastify.post('/', async (request, reply) => {
    const body = createSessionSchema.parse(request.body);
    const userId = request.user!.id;

    const { data: session, error } = await supabase
      .from('sessions')
      .insert({
        user_id: userId,
        meet_url: body.meetUrl,
        bot_name: body.botName,
        language: body.language,
        status: 'pending',
      } as any)
      .select()
      .single();

    if (error || !session) {
      logger.error({ err: error }, 'Failed to create session');
      return reply.code(500).send({ error: 'Internal Server Error', message: 'Failed to create session' });
    }

    const sessionData = session as any;

    try {
      await launchBot({
        sessionId: sessionData.id,
        meetUrl: body.meetUrl,
        userId,
        botName: body.botName,
      });
      logger.info({ sessionId: sessionData.id, userId }, 'Session created and bot launch queued');
    } catch (err) {
      logger.error({ err, sessionId: sessionData.id }, 'Failed to queue bot launch');
    }

    return reply.code(201).send({
      sessionId: sessionData.id,
      status: sessionData.status,
      message: 'Session created successfully. Bot will join shortly.',
    });
  });

  // List user's sessions
  fastify.get('/', async (request, reply) => {
    const userId = request.user!.id;
    const { data: sessions, error } = await supabase
      .from('sessions')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error({ err: error, userId }, 'Failed to fetch sessions');
      return reply.code(500).send({ error: 'Internal Server Error', message: 'Failed to fetch sessions' });
    }

    return reply.send({ sessions: sessions || [], total: sessions?.length || 0 });
  });

  // Get session details
  fastify.get('/:id', async (request, reply) => {
    const { id } = sessionIdSchema.parse(request.params);
    const userId = request.user!.id;

    const { data: session, error } = await supabase
      .from('sessions')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !session) {
      return reply.code(404).send({ error: 'Not Found', message: 'Session not found' });
    }

    const sessionData = session as any;
    if (sessionData.user_id !== userId) {
      return reply.code(403).send({ error: 'Forbidden', message: 'You do not have access to this session' });
    }

    const { data: transcripts } = await supabase
      .from('transcript_chunks')
      .select('*')
      .eq('session_id', id)
      .order('chunk_index', { ascending: true })
      .limit(10);

    const { data: summary } = await supabase
      .from('summaries')
      .select('*')
      .eq('session_id', id)
      .single();

    return reply.send({ session, transcriptCount: transcripts?.length || 0, summary });
  });

  // Stop session — mark interrupted, trigger AI pipeline
  fastify.delete('/:id/stop', async (request, reply) => {
    const { id } = sessionIdSchema.parse(request.params);
    const userId = request.user!.id;

    const { data: session, error } = await supabase
      .from('sessions')
      .select('*')
      .eq('id', id)
      .single();

    if (error || !session) {
      return reply.code(404).send({ error: 'Not Found', message: 'Session not found' });
    }

    const sessionData = session as any;
    if (sessionData.user_id !== userId) {
      return reply.code(403).send({ error: 'Forbidden', message: 'You do not have access to this session' });
    }

    if (['completed', 'failed', 'interrupted'].includes(sessionData.status)) {
      return reply.code(400).send({ error: 'Bad Request', message: 'Session is already completed or failed' });
    }

    await supabase
      .from('sessions')
      .update({
        status: 'interrupted',
        ended_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as any)
      .eq('id', id);

    logger.info({ sessionId: id, userId }, 'Session stopped by user — triggering AI pipeline');

    setImmediate(() => {
      triggerPipelineForSession(id).catch(err =>
        logger.error({ err, sessionId: id }, 'Pipeline trigger on stop failed')
      );
    });

    return reply.send({ message: 'Session stopped. Processing audio and generating summary...' });
  });
}
