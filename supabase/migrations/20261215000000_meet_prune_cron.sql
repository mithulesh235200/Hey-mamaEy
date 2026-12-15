-- Reliability round: a real CRON JOB for Meet housekeeping.
--
-- meet_join already reaps waiting rows older than 24 h — but ONLY when
-- somebody joins. This hourly job keeps both waiting-room tables tidy even
-- while the feature sits idle (abandoned tabs, stale sticky pairings).
--
-- Guarded exactly like the nightly prune in 20261013000000: a no-op when
-- pg_cron isn't available, and any scheduling error is swallowed.

CREATE OR REPLACE FUNCTION public.prune_meet_queue()
RETURNS void
LANGUAGE sql
AS $$
  DELETE FROM public.meet_queue WHERE seen_at < now() - interval '24 hours';
  DELETE FROM public.meet_recent WHERE matched_at < now() - interval '1 hour';
$$;

-- The waiting-room tables are written only through SECURITY DEFINER
-- functions; the pruner must not be reachable from the public API surface
-- either (pg_cron runs the job as the scheduling superuser).
REVOKE ALL ON FUNCTION public.prune_meet_queue() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.prune_meet_queue() FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prune_meet_queue() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule(
      'meet-prune-hourly',
      '47 * * * *',
      'SELECT public.prune_meet_queue()'
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END;
$$;
