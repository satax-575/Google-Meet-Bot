import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { RAGService } from '../services/rag.service.js';
import { logger } from '../utils/logger.js';

const chatRequestSchema = z.object({
  query: z.string().min(1).max(500),
  conversationHistory: z.array(z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string(),
  })).optional().default([]),
});

const ragService = new RAGService();

export async function chatRoutes(fastify: FastifyInstance) {
  fastify.post('/:sessionId', async (request, reply) => {
    const { sessionId } = z.object({ sessionId: z.string().uuid() }).parse(request.params);
    const { query, conversationHistory } = chatRequestSchema.parse(request.body);
    const userId = request.user!.id;

    try {
      // Verify session belongs to user
      const { data: session, error: sessionError } = await supabase
        .from('sessions')
        .select('*')
        .eq('id', sessionId)
        .single();

      const sessionData = session as any;

      if (sessionError || !session || sessionData.user_id !== userId) {
        return reply.code(403).send({
          error: 'Forbidden',
          message: 'Access denied',
        });
      }

      // Check if session has transcripts
      const { data: transcripts, error: transcriptError } = await supabase
        .from('transcript_chunks')
        .select('id')
        .eq('session_id', sessionId)
        .limit(1);

      if (transcriptError || !transcripts || transcripts.length === 0) {
        return reply.code(400).send({
          error: 'Bad Request',
          message: 'No transcript available for this session yet',
        });
      }

      // Use RAG service to generate answer
      const response = await ragService.chat(sessionId, query, conversationHistory);

      logger.info({ sessionId, userId, query: query.substring(0, 50) }, 'Chat query processed');

      return reply.send({
        answer: response.answer,
        sources: response.sources.map(source => ({
          text: source.text,
          startTime: source.startTime,
          endTime: source.endTime,
          similarity: source.similarity,
        })),
      });
    } catch (error) {
      logger.error({ err: error, sessionId, query }, 'Chat query failed');
      return reply.code(500).send({
        error: 'Internal Server Error',
        message: 'Failed to process chat query',
      });
    }
  });
}
