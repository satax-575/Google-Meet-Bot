-- ============================================================
-- Visitor Tracking Migration
-- Run this in the Supabase SQL Editor to enable analytics
-- ============================================================

-- 1. Create page_visits table
CREATE TABLE IF NOT EXISTS public.page_visits (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  page_path    TEXT        NOT NULL DEFAULT '/',
  referrer     TEXT,
  fingerprint  TEXT,          -- browser fingerprint (not user ID, privacy-safe)
  ip_address   VARCHAR(45),   -- IPv4 or IPv6
  country      VARCHAR(10),   -- ISO country code from CF-IPCountry header
  user_agent   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Indexes for efficient analytics queries
CREATE INDEX IF NOT EXISTS idx_page_visits_created_at
  ON public.page_visits (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_page_visits_fingerprint
  ON public.page_visits (fingerprint)
  WHERE fingerprint IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_page_visits_country
  ON public.page_visits (country)
  WHERE country IS NOT NULL;

-- 3. RLS — allow public INSERT (for visit logging), restrict SELECT to service role
ALTER TABLE public.page_visits ENABLE ROW LEVEL SECURITY;

-- Allow anyone (including unauthenticated) to insert visit records
CREATE POLICY "Public can log page visits"
  ON public.page_visits
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (true);

-- Only service role can read analytics data (backend uses service_role key)
CREATE POLICY "Service role can read all visits"
  ON public.page_visits
  FOR SELECT
  TO service_role
  USING (true);

-- 4. Auto-cleanup: retain only last 90 days (call periodically via cron or pg_cron)
CREATE OR REPLACE FUNCTION public.cleanup_old_visits()
RETURNS INTEGER LANGUAGE plpgsql AS $$
DECLARE deleted_count INTEGER;
BEGIN
  DELETE FROM public.page_visits WHERE created_at < NOW() - INTERVAL '90 days';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;
