import { FastifyInstance } from 'fastify';
import { supabase } from '../db/supabase.js';

export async function healthRoutes(fastify: FastifyInstance) {
  fastify.get('/health', async (_request, reply) => {
    const health = {
      status: 'ok',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      checks: {
        database: 'unknown',
      },
    };

    try {
      // Check database connection
      const { error } = await supabase.from('users').select('count').limit(1);
      health.checks.database = error ? 'error' : 'ok';
    } catch (error) {
      health.checks.database = 'error';
      health.status = 'degraded';
    }

    const statusCode = health.status === 'ok' ? 200 : 503;
    return reply.code(statusCode).send(health);
  });

  fastify.get('/health/liveness', async (_request, reply) => {
    return reply.code(200).send({ status: 'alive' });
  });

  fastify.get('/health/readiness', async (_request, reply) => {
    try {
      const { error } = await supabase.from('users').select('count').limit(1);
      if (error) throw error;
      return reply.code(200).send({ status: 'ready' });
    } catch (error) {
      return reply.code(503).send({ status: 'not ready' });
    }
  });
}
