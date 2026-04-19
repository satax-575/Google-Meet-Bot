/**
 * Workers module — now powered by the Supabase job processor.
 *
 * No Redis, no BullMQ. All job processing happens via the Supabase
 * `job_queue` table polled by `job-processor.ts`.
 */

import { logger } from '../utils/logger.js';
import { startJobProcessor, stopJobProcessor } from '../lib/job-processor.js';

// Do not start immediately on import — index.ts will call it after listen
// startJobProcessor();

/** Exposed so callers in index.ts can reference the "workers" object. */
export const workers = {
  processor: 'supabase-job-processor',
};

/** Gracefully stop the job processor on shutdown. */
export async function shutdownWorkers(): Promise<void> {
  logger.info('Shutting down job processor...');
  await stopJobProcessor();
  logger.info('✅ Job processor shut down');
}

export { startJobProcessor };
