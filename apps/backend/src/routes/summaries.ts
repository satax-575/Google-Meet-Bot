import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';

const sessionIdSchema = z.object({
  sessionId: z.string().uuid(),
});

export async function summaryRoutes(fastify: FastifyInstance) {
  fastify.get('/:sessionId', async (request, reply) => {
    const { sessionId } = sessionIdSchema.parse(request.params);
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

    const { data: summary } = await supabase
      .from('summaries')
      .select('*')
      .eq('session_id', sessionId)
      .single();

    if (!summary) {
      return reply.code(404).send({
        error: 'Not Found',
        message: 'Summary not yet available',
      });
    }

    return reply.send({
      summary,
      session,
    });
  });
}
