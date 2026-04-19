import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';

const transcriptQuerySchema = z.object({
  sessionId: z.string().uuid(),
  page: z.string().transform(Number).optional().default('1'),
  limit: z.string().transform(Number).optional().default('100'),
});

export async function transcriptRoutes(fastify: FastifyInstance) {
  fastify.get('/:sessionId', async (request, reply) => {
    const params = request.params as { sessionId: string };
    const query = request.query as { page?: string; limit?: string };
    
    const { sessionId, page, limit } = transcriptQuerySchema.parse({
      sessionId: params.sessionId,
      page: query.page,
      limit: query.limit,
    });
    
    const userId = request.user!.id;

    // Verify session belongs to user
    const { data: session } = await supabase
      .from('sessions')
      .select('*')
      .eq('id', sessionId)
      .single();

    const sessionData = session as any;

    if (!session || sessionData.user_id !== userId) {
      return reply.code(403).send({
        error: 'Forbidden',
        message: 'Access denied',
      });
    }

    const offset = (page - 1) * limit;
    const { data: transcripts } = await supabase
      .from('transcript_chunks')
      .select('*')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true })
      .range(offset, offset + limit - 1);

    return reply.send({
      transcripts: transcripts || [],
      page,
      limit,
      total: transcripts?.length || 0,
    });
  });
}
