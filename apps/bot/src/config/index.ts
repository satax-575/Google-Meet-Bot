import { z } from 'zod';

const envSchema = z.object({
  SESSION_ID: z.string().uuid(),
  MEET_URL: z.string().url(),
  BOT_NAME: z.string().default('Meeting Bot'),
  BACKEND_WEBHOOK_URL: z.string().url(),
  WEBHOOK_SECRET: z.string(),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  GCP_PROJECT_ID: z.string().optional(),
});

const parseEnv = () => {
  try {
    return envSchema.parse(process.env);
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error('❌ Invalid environment variables:');
      error.errors.forEach((err) => {
        console.error(`  ${err.path.join('.')}: ${err.message}`);
      });
      process.exit(1);
    }
    throw error;
  }
};

const env = parseEnv();

export const config = {
  sessionId: env.SESSION_ID,
  meetUrl: env.MEET_URL,
  botName: env.BOT_NAME,
  backendWebhookUrl: env.BACKEND_WEBHOOK_URL,
  webhookSecret: env.WEBHOOK_SECRET,
  nodeEnv: env.NODE_ENV,
  gcpProjectId: env.GCP_PROJECT_ID || 'meet-bot-app',
} as const;
