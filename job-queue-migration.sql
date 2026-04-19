-- ============================================================
-- Job Queue Migration
-- Run this in the Supabase SQL Editor to enable the job queue
-- ============================================================

-- 1. Create the job_queue table
CREATE TABLE IF NOT EXISTS public.job_queue (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  type          TEXT        NOT NULL,
  data          JSONB       NOT NULL DEFAULT '{}',
  status        TEXT        NOT NULL DEFAULT 'pending'
                            CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  attempts      INTEGER     NOT NULL DEFAULT 0,
  max_attempts  INTEGER     NOT NULL DEFAULT 3,
  error_message TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  scheduled_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Index for efficient polling of pending jobs
CREATE INDEX IF NOT EXISTS idx_job_queue_pending
  ON public.job_queue (status, scheduled_at ASC)
  WHERE status = 'pending';

-- 3. Row-level security — service role only (backend uses service_role key)
ALTER TABLE public.job_queue ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role full access to job_queue"
  ON public.job_queue
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- 4. Auto-update updated_at timestamp trigger
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_job_queue_updated_at ON public.job_queue;
CREATE TRIGGER set_job_queue_updated_at
  BEFORE UPDATE ON public.job_queue
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Cleanup function — remove old completed/failed jobs (run periodically)
CREATE OR REPLACE FUNCTION public.cleanup_old_jobs(days_old INTEGER DEFAULT 7)
RETURNS INTEGER LANGUAGE plpgsql AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.job_queue
  WHERE status IN ('completed', 'failed')
    AND updated_at < NOW() - (days_old || ' days')::INTERVAL;
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;
