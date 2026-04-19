import { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { supabase } from '../db/supabase.js';
import { logger } from '../utils/logger.js';

const visitSchema = z.object({
  page: z.string().max(200).default('/'),
  referrer: z.string().max(500).optional(),
  fingerprint: z.string().max(64).optional(),
});

export async function analyticsRoutes(fastify: FastifyInstance) {
  // ── POST /api/analytics/visit — log a page visit (public, no auth) ──────────
  fastify.post('/visit', async (request, reply) => {
    try {
      const body = visitSchema.safeParse(request.body);
      if (!body.success) {
        return reply.code(400).send({ error: 'Invalid payload' });
      }

      // Extract client IP (respects Cloudflare / GCP load balancer headers)
      const ip =
        (request.headers['cf-connecting-ip'] as string) ||
        (request.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
        request.ip ||
        'unknown';

      const country =
        (request.headers['cf-ipcountry'] as string) ||
        (request.headers['x-country-code'] as string) ||
        null;

      const { error } = await supabase.from('page_visits').insert({
        page_path: body.data.page,
        referrer: body.data.referrer ?? null,
        fingerprint: body.data.fingerprint ?? null,
        ip_address: ip.substring(0, 45), // truncate to fit VARCHAR(45)
        country: country?.substring(0, 10) ?? null,
        user_agent: request.headers['user-agent']?.substring(0, 500) ?? null,
      } as any);

      if (error) {
        // Don't crash — analytics failure is non-fatal
        logger.warn({ err: error }, 'Failed to log page visit');
      }

      return reply.code(204).send();
    } catch (err) {
      logger.warn({ err }, 'Analytics visit log error');
      return reply.code(204).send(); // always return 204 to not break clients
    }
  });

  // ── GET /api/analytics/stats — visitor stats (requires Firebase auth) ───────
  // This route is intentionally NOT wrapped in the auth middleware at the
  // Fastify level — auth is checked inline so unauthenticated requests get
  // a 401 rather than crashing the route.
  fastify.get('/stats', async (request, reply) => {
    const authHeader = request.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return reply.code(401).send({ error: 'Unauthorized' });
    }

    try {
      // Verify Firebase token
      const admin = (await import('firebase-admin')).default;
      const token = authHeader.substring(7);
      await admin.auth().verifyIdToken(token);
    } catch {
      return reply.code(401).send({ error: 'Unauthorized', message: 'Invalid token' });
    }

    try {
      const now = new Date();
      const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      const last7Days  = new Date(now.getTime() -  7 * 24 * 60 * 60 * 1000).toISOString();
      const last24h    = new Date(now.getTime() -      24 * 60 * 60 * 1000).toISOString();

      const [total30, unique7, total24h, recentResult] = await Promise.all([
        // Total visits last 30 days
        supabase.from('page_visits').select('id', { count: 'exact', head: true })
          .gte('created_at', last30Days),

        // Unique fingerprints last 7 days
        supabase.from('page_visits').select('fingerprint', { count: 'exact', head: true })
          .gte('created_at', last7Days)
          .not('fingerprint', 'is', null),

        // Visits in last 24h
        supabase.from('page_visits').select('id', { count: 'exact', head: true })
          .gte('created_at', last24h),

        // Recent 10 visits for the table
        supabase.from('page_visits')
          .select('id, page_path, referrer, country, created_at')
          .order('created_at', { ascending: false })
          .limit(10),
      ]);

      return reply.send({
        visits30Days:  total30.count  ?? 0,
        uniqueVisitors7Days: unique7.count ?? 0,
        visits24h:     total24h.count ?? 0,
        recentVisits:  recentResult.data ?? [],
      });
    } catch (err) {
      logger.error({ err }, 'Failed to fetch analytics stats');
      return reply.code(500).send({ error: 'Internal Server Error' });
    }
  });
}
