import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.string().transform(Number).default('3001'),
  HOST: z.string().default('0.0.0.0'),

  SUPABASE_URL: z.string().url(),
  SUPABASE_SERVICE_ROLE_KEY: z.string(),

  FIREBASE_PROJECT_ID: z.string(),
  FIREBASE_CLIENT_EMAIL: z.string().email(),
  FIREBASE_PRIVATE_KEY: z.string(),


  GCP_PROJECT_ID: z.string(),
  GCP_STORAGE_BUCKET_AUDIO: z.string(),
  GCP_STORAGE_BUCKET_EXPORTS: z.string(),
  // Bucket where bot Google auth cookies are stored (uploaded via setup-auth.ts)
  GCS_AUTH_BUCKET: z.string(),

  OPENAI_API_KEY: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),

  SENTRY_DSN: z.string().optional(),

  BOT_WEBHOOK_SECRET: z.string(),
  CLOUD_RUN_BOT_JOB_NAME: z.string(),
  CLOUD_RUN_REGION: z.string().default('us-central1'),

  // REQUIRED in production — must be set to the backend Cloud Run URL
  // e.g. https://meet-bot-backend-11260929195.asia-south1.run.app
  BACKEND_URL: z.string().url(),

  RATE_LIMIT_MAX: z.string().transform(Number).default('100'),
  RATE_LIMIT_WINDOW: z.string().transform(Number).default('60000'),

  CORS_ORIGIN: z.string().default('http://localhost:3000,http://localhost:3001'),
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
  nodeEnv: env.NODE_ENV,
  port: env.PORT,
  host: env.HOST,

  supabase: {
    url: env.SUPABASE_URL,
    serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY,
  },

  firebase: {
    projectId: env.FIREBASE_PROJECT_ID,
    clientEmail: env.FIREBASE_CLIENT_EMAIL,
    privateKey: env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n'),
  },


  gcp: {
    projectId: env.GCP_PROJECT_ID,
    storageBucketAudio: env.GCP_STORAGE_BUCKET_AUDIO,
    storageBucketExports: env.GCP_STORAGE_BUCKET_EXPORTS,
    // Bucket containing pre-authenticated Google cookies for the bot
    authBucket: env.GCS_AUTH_BUCKET,
  },

  openai: {
    apiKey: env.OPENAI_API_KEY,
  },

  gemini: {
    apiKey: env.GEMINI_API_KEY,
  },

  sentry: {
    dsn: env.SENTRY_DSN,
  },

  bot: {
    webhookSecret: env.BOT_WEBHOOK_SECRET,
    cloudRunJobName: env.CLOUD_RUN_BOT_JOB_NAME,
    cloudRunRegion: env.CLOUD_RUN_REGION,
  },

  // The public URL of this backend service — MUST be set in production
  backendUrl: env.BACKEND_URL,

  rateLimitMax: env.RATE_LIMIT_MAX,
  rateLimitWindow: env.RATE_LIMIT_WINDOW,

  corsOrigins: env.CORS_ORIGIN.split(',').map((o) => o.trim()).filter(Boolean),
} as const;
