import { FastifyInstance } from 'fastify';
import { authMiddleware } from '../middleware/auth.js';

export async function authRoutes(fastify: FastifyInstance) {
  // Get current user info
  fastify.get('/me', {
    onRequest: authMiddleware,
  }, async (request, reply) => {
    return reply.send({
      user: request.user,
    });
  });

  // Register/update user (called after Firebase auth)
  fastify.post('/register', {
    onRequest: authMiddleware,
  }, async (request, reply) => {
    return reply.send({
      user: request.user,
      message: 'User registered successfully',
    });
  });
}
