import Fastify from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import { config } from './config/index.js';
import { healthRoutes } from './routes/health.js';
import { sessionRoutes } from './routes/sessions.js';
import { authRoutes } from './routes/auth.js';
import { transcriptRoutes } from './routes/transcripts.js';
import { summaryRoutes } from './routes/summaries.js';
import { chatRoutes } from './routes/chat.js';
import { botWebhookRoutes } from './routes/bot-webhook.js';
import { analyticsRoutes } from './routes/analytics.js';
import { authMiddleware } from './middleware/auth.js';
import { errorHandler } from './middleware/error-handler.js';
import { workers, shutdownWorkers, startJobProcessor } from './workers/index.js';
import { closeQueues } from './lib/queue.js';

const fastify = Fastify({
  logger: {
    level: config.nodeEnv === 'production' ? 'info' : 'debug',
    transport:
      config.nodeEnv === 'development'
        ? {
            target: 'pino-pretty',
            options: { colorize: true, translateTime: 'HH:MM:ss Z', ignore: 'pid,hostname' },
          }
        : undefined,
  },
  requestIdHeader: 'x-request-id',
  requestIdLogLabel: 'reqId',
});

async function start() {
  try {
    // Security plugins
    await fastify.register(helmet, {
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https:'],
        },
      },
    });

    await fastify.register(cors, {
      origin: config.corsOrigins,
      credentials: true,
    });

    // In-memory rate limiting (no Redis dependency)
    await fastify.register(rateLimit, {
      max: config.rateLimitMax,
      timeWindow: config.rateLimitWindow,
    });

    // ── Public routes (no JWT required) ──────────────────────────────────────
    await fastify.register(healthRoutes,   { prefix: '/api' });
    await fastify.register(authRoutes,     { prefix: '/api/auth' });
    await fastify.register(analyticsRoutes, { prefix: '/api/analytics' }); // visitor tracking

    // ── Bot webhook (secret-based auth, not JWT) ──────────────────────────────
    await fastify.register(botWebhookRoutes, { prefix: '/api/bot' });

    // ── Protected routes (Firebase JWT) ──────────────────────────────────────
    await fastify.register(async (protectedInstance) => {
      protectedInstance.addHook('onRequest', authMiddleware);
      await protectedInstance.register(sessionRoutes,    { prefix: '/api/sessions' });
      await protectedInstance.register(transcriptRoutes, { prefix: '/api/transcripts' });
      await protectedInstance.register(summaryRoutes,    { prefix: '/api/summaries' });
      await protectedInstance.register(chatRoutes,       { prefix: '/api/chat' });
    });

    fastify.setErrorHandler(errorHandler);

    await fastify.listen({ port: config.port, host: config.host });

    fastify.log.info(`🚀 Backend running on http://${config.host}:${config.port}`);
    fastify.log.info(`📝 Environment: ${config.nodeEnv}`);

    // Start background processing AFTER the server is listening
    try {
      startJobProcessor();
      fastify.log.info(`⚙️  Job processor: ${workers.processor} is active`);
    } catch (err) {
      fastify.log.error({ err }, 'Failed to start job processor');
    }
  } catch (err) {
    fastify.log.error(err);
    process.exit(1);
  }
}

// Graceful shutdown
['SIGINT', 'SIGTERM'].forEach((signal) => {
  process.on(signal, async () => {
    fastify.log.info(`Received ${signal} — shutting down gracefully...`);
    await shutdownWorkers();
    await closeQueues();
    await fastify.close();
    process.exit(0);
  });
});

start();
