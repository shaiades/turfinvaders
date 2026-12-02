-- ═══════════════════════════════════════════════════════════════════════════
-- DAILY AREA ASSIGNMENT ENGINE (owner ask 2026-12-02): "start assigning areas
-- to each canvasser in each van — the van's areas all together, split by
-- canvasser. Assign territories and make sure we start scrubbing zip codes
-- all the way through; we move way too quickly to be knocking every door at
-- least twice in a couple days. Do this daily, playing chess not checkers."
--
-- Three pieces:
--   1. zip_performance — per-ZIP market intelligence, seeded from a one-time
--      Monday.com backfill (6,916 Incoming Leads + the 2026 SD/OC Block-board
--      dispositions). Lead-side columns (volume, recency, peak hours) are
--      refreshed weekly by the daily-area-assignment edge function
--      (?task=refresh); dispo columns (sits/sold/revenue) are the slow-moving
--      prior from the backfill.
--   2. assignment_runs / assignment_run_items — the audit trail of every
--      engine run: which van got which ZIP, which canvasser got which turf,
--      and WHY (score components in reasons jsonb).
--   3. A pg_cron job that fires the engine each morning (5:30 AM PT) and a
--      weekly stats refresh. The engine itself lives in
--      supabase/functions/daily-area-assignment (pg_net POST, same
--      notify_secret vault pattern as the OOH watchdog).
--
-- The engine ONLY ever fills what is empty (unassigned turfs), mirroring the
-- 9pm-Plan philosophy on the Block boards: a manager's manual assignment is
-- never overridden, and the engine never unassigns. Rested ground =
-- field_pins inside the turf over the last daily_assignment_rest_days days
-- stays under a threshold, so nobody re-knocks doors hit a couple days ago.
--
-- Gated on system_settings.daily_assignment_enabled (default OFF — the owner
-- flips it on from the My Territory panel or by SQL).
--
-- Idempotent — safe to run more than once.
-- Apply via: supabase db query --linked --file supabase/migrations/20261202190000_daily_area_assignment.sql
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- ── 1. Turf provenance: where a turf sits and who minted it ──────────────────
-- zip is a cache stamped by the engine (centroid-in-ZCTA); manual turfs get
-- theirs filled in lazily as the engine encounters them. source tells the
-- map/history views whether a turf was drawn by a manager ('manual'),
-- promoted from a RepCard history ring ('history'), or minted by the engine.
ALTER TABLE public.turfs
  ADD COLUMN IF NOT EXISTS zip text,
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual';

CREATE INDEX IF NOT EXISTS idx_turfs_zip ON public.turfs (zip);

-- ── 2. ZIP market intelligence ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.zip_performance (
  zip text PRIMARY KEY CHECK (zip ~ '^\d{5}$'),
  office text,                                  -- 'San Diego' | 'Orange County' (zip-prefix inferred)
  top_city text,
  leads_all integer NOT NULL DEFAULT 0,         -- all-time canvass leads set in this ZIP
  confirmed integer NOT NULL DEFAULT 0,         -- snapshot of end-state Lead Status (most leads cycle out)
  bad integer NOT NULL DEFAULT 0,
  leads_30d integer NOT NULL DEFAULT 0,         -- recent canvass pressure
  leads_90d integer NOT NULL DEFAULT 0,
  last_lead_at timestamptz,                     -- recency clock for the rest multiplier
  appts integer NOT NULL DEFAULT 0,             -- Block-board appointments (dispo prior)
  issued integer NOT NULL DEFAULT 0,
  sits integer NOT NULL DEFAULT 0,
  sold integer NOT NULL DEFAULT 0,
  revenue numeric NOT NULL DEFAULT 0,
  peak_hours integer[] NOT NULL DEFAULT '{}',   -- top lead-set hours of day (LA time), best first
  source text NOT NULL DEFAULT 'monday_backfill',
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT ALL ON public.zip_performance TO service_role;
GRANT SELECT ON public.zip_performance TO authenticated;
ALTER TABLE public.zip_performance ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "zip_performance read managers" ON public.zip_performance;
CREATE POLICY "zip_performance read managers" ON public.zip_performance
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'captain')
    OR public.has_role(auth.uid(), 'office_staff')
  );

-- ── 3. Run audit trail ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.assignment_runs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  run_date date NOT NULL,                       -- LA calendar day the plan is for
  ran_at timestamptz NOT NULL DEFAULT now(),
  mode text NOT NULL DEFAULT 'auto' CHECK (mode IN ('auto','manual','dry_run')),
  triggered_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'ok',            -- ok | no_inventory | skipped | error
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,   -- per-van plan + ZIPs flagged "needs turf cutting"
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assignment_runs_date_idx ON public.assignment_runs (run_date DESC, ran_at DESC);

CREATE TABLE IF NOT EXISTS public.assignment_run_items (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  run_id uuid NOT NULL REFERENCES public.assignment_runs(id) ON DELETE CASCADE,
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  team_name text,                               -- denormalized so the plan outlives roster edits
  zip text,
  turf_id uuid REFERENCES public.turfs(id) ON DELETE SET NULL,
  turf_name text,
  assigned_user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  assigned_user_name text,
  score numeric,
  reasons jsonb NOT NULL DEFAULT '{}'::jsonb,   -- zip score components, rest pins, peak hours
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assignment_run_items_run_idx ON public.assignment_run_items (run_id);

GRANT ALL ON public.assignment_runs, public.assignment_run_items TO service_role;
GRANT SELECT ON public.assignment_runs, public.assignment_run_items TO authenticated;
ALTER TABLE public.assignment_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_run_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "assignment_runs read managers" ON public.assignment_runs;
CREATE POLICY "assignment_runs read managers" ON public.assignment_runs
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'captain')
    OR public.has_role(auth.uid(), 'office_staff')
  );
DROP POLICY IF EXISTS "assignment_run_items read managers" ON public.assignment_run_items;
CREATE POLICY "assignment_run_items read managers" ON public.assignment_run_items
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'captain')
    OR public.has_role(auth.uid(), 'office_staff')
  );

-- ── 4. Settings ──────────────────────────────────────────────────────────────
ALTER TABLE public.system_settings
  ADD COLUMN IF NOT EXISTS daily_assignment_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS daily_assignment_rest_days integer NOT NULL DEFAULT 14,
  ADD COLUMN IF NOT EXISTS daily_assignment_turfs_per_canvasser integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS daily_assignment_excluded_teams text[] NOT NULL DEFAULT '{Confirmation}';

-- ── 5. Cron: morning assignment + weekly stats refresh ───────────────────────
-- Same vault-secret + pg_net pattern as run_ooh_watchdog. The edge function
-- self-gates on daily_assignment_enabled, so the cron can stay scheduled.
CREATE OR REPLACE FUNCTION public.run_daily_area_assignment(_task text DEFAULT 'assign')
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _secret text;
BEGIN
  SELECT decrypted_secret INTO _secret
  FROM vault.decrypted_secrets WHERE name = 'notify_secret' LIMIT 1;
  IF _secret IS NULL OR _secret = '' THEN RETURN; END IF;

  PERFORM net.http_post(
    url := 'https://xogitpqeuwalerxygvjw.supabase.co/functions/v1/daily-area-assignment?task=' || _task,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-notify-secret', _secret
    ),
    body := jsonb_build_object('task', _task)
  );
EXCEPTION WHEN OTHERS THEN
  NULL; -- an engine hiccup must never surface as a cron error storm
END $$;

REVOKE ALL ON FUNCTION public.run_daily_area_assignment(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_daily_area_assignment(text) TO service_role;

DO $$
BEGIN
  -- 15:00 UTC = 7:00 AM PST / 8:00 AM PDT — the plan (and each canvasser's
  -- "new turf" push) lands at a civilized hour, and managers still have
  -- hours to override by hand on the map before the vans roll (~10–11 AM).
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-area-assignment') THEN
    PERFORM cron.unschedule('daily-area-assignment');
  END IF;
  PERFORM cron.schedule(
    'daily-area-assignment',
    '0 15 * * *',
    $CRON$ SELECT public.run_daily_area_assignment('assign'); $CRON$
  );
  -- Sunday 12:00 UTC: refresh lead-side ZIP stats from Monday's Incoming
  -- Leads board so the rest multiplier tracks reality.
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'daily-area-assignment-refresh') THEN
    PERFORM cron.unschedule('daily-area-assignment-refresh');
  END IF;
  PERFORM cron.schedule(
    'daily-area-assignment-refresh',
    '0 12 * * 0',
    $CRON$ SELECT public.run_daily_area_assignment('refresh'); $CRON$
  );
END $$;

-- ── 6. Seed: Monday.com backfill (2026-12-02) ────────────────────────────────
-- 6,916 Incoming Leads (board 4155518549) + 881 Block-board appointments
-- (SD 10/19–11/30, OC 10/26–11/30). peak_hours are LA-time lead-set hours.
INSERT INTO public.zip_performance
  (zip, office, top_city, leads_all, confirmed, bad, leads_30d, leads_90d, last_lead_at, appts, issued, sits, sold, revenue, peak_hours)
VALUES
  ('92114','San Diego','San Diego',198,1,197,4,41,'2026-11-23T16:43:57-08:00',71,55,17,2,49400,'{12,15,13}'),
  ('92056','San Diego','Oceanside',171,1,169,0,33,'2026-09-26T12:14:21-07:00',14,5,4,3,40690,'{12,16,15}'),
  ('92129','San Diego','San Diego',156,1,155,0,7,'2026-10-07T17:15:55-07:00',7,2,2,0,0,'{13,15,16}'),
  ('92117','San Diego','San Diego',139,0,138,3,18,'2026-12-01T13:57:00-08:00',26,17,8,2,61819,'{12,15,13}'),
  ('92020','San Diego','El Cajon',111,0,111,5,12,'2026-11-20T17:24:34-08:00',47,37,18,6,124842,'{12,16,15}'),
  ('91911','San Diego','Chula Vista',110,0,110,17,17,'2026-11-06T15:38:30-08:00',48,39,18,5,127307,'{12,13,15}'),
  ('91977','San Diego','Spring Valley',108,3,105,9,23,'2026-11-30T16:48:34-08:00',41,31,12,4,79454,'{13,12,16}'),
  ('92064','San Diego','Poway',103,1,102,0,1,'2026-09-02T14:04:18-07:00',1,0,0,0,0,'{15,13,16}'),
  ('92119','San Diego','San Diego',99,0,99,2,4,'2026-11-20T12:53:39-08:00',14,13,4,0,0,'{12,13,16}'),
  ('92154','San Diego','San Diego',98,0,98,31,31,'2026-11-12T16:57:38-08:00',48,35,11,5,124087,'{13,12,16}'),
  ('91910','San Diego','Chula Vista',95,0,95,14,14,'2026-11-16T15:45:09-08:00',32,25,14,3,30944,'{15,16,13}'),
  ('92126','San Diego','San Diego',88,0,88,0,5,'2026-10-02T13:04:05-07:00',11,1,2,2,59050,'{12,15,13}'),
  ('91945','San Diego','Lemon Grove',78,1,76,14,22,'2026-11-30T16:38:45-08:00',33,22,7,1,39349,'{12,13,15}'),
  ('92120','San Diego','San Diego',76,0,76,0,1,'2026-10-10T15:58:25-07:00',4,2,1,1,32201,'{12,13,16}'),
  ('92123','San Diego','San Diego',74,0,74,2,11,'2026-11-21T13:13:04-08:00',9,6,2,0,0,'{15,13,16}'),
  ('91942','San Diego','La Mesa',74,0,74,4,12,'2026-11-19T16:57:40-08:00',19,16,9,1,29000,'{12,13,15}'),
  ('92024','San Diego','Encinitas',71,0,71,0,4,'2026-10-08T17:17:19-07:00',2,1,0,0,0,'{13,15,12}'),
  ('92122','San Diego','San Diego',67,1,65,2,14,'2026-11-28T16:08:57-08:00',10,4,0,0,0,'{13,12,16}'),
  ('92111','San Diego','San Diego',66,2,61,11,12,'2026-12-01T16:48:44-08:00',19,14,6,1,18930,'{13,12,16}'),
  ('92071','San Diego','Santee',66,0,66,0,2,'2026-10-28T16:58:14-07:00',4,3,1,0,0,'{12,13,15}'),
  ('92027','San Diego','Escondido',65,0,65,0,8,'2026-09-15T15:17:44-07:00',2,1,0,0,0,'{12,15,16}'),
  ('92057','San Diego','Oceanside',61,0,61,0,9,'2026-09-22T17:39:35-07:00',0,0,0,0,0,'{16,15,13}'),
  ('92139','San Diego','San Diego',59,0,59,8,8,'2026-11-14T13:15:54-08:00',10,7,4,2,36160,'{13,12,15}'),
  ('92054','San Diego','Oceanside',57,0,57,0,8,'2026-09-23T13:39:35-07:00',2,0,0,0,0,'{12,13,16}'),
  ('92128','San Diego','San Diego',51,0,51,0,8,'2026-09-04T13:01:42-07:00',3,0,0,0,0,'{12,13,11}'),
  ('92630','Orange County','Lake Forest',50,1,49,2,20,'2026-11-19T17:20:20-08:00',22,14,9,5,138815,'{16,12,13}'),
  ('92691','Orange County','Mission Viejo',48,1,47,7,27,'2026-11-19T17:16:31-08:00',24,16,7,1,45221,'{16,12,13}'),
  ('92083','San Diego','Vista',48,0,48,0,7,'2026-09-25T15:22:29-07:00',0,0,0,0,0,'{12,13,16}'),
  ('92019','San Diego','El Cajon',47,0,47,0,6,'2026-10-29T15:43:14-07:00',19,12,8,3,49484,'{13,12,15}'),
  ('92105','San Diego','San Diego',45,0,45,1,1,'2026-11-28T12:24:16-08:00',4,4,2,0,0,'{12,13,15}'),
  ('92646','Orange County','Huntington Beach',45,0,45,4,14,'2026-11-06T07:28:16-08:00',29,20,9,1,10000,'{12,13,11}'),
  ('92131','San Diego','San Diego',42,1,41,0,1,'2026-10-02T16:31:48-07:00',1,0,0,0,0,'{13,12,16}'),
  ('92009','San Diego','Carlsbad',42,0,42,0,4,'2026-10-12T13:35:36-07:00',2,2,1,0,0,'{13,15,11}'),
  ('92008','San Diego','Carlsbad',41,0,41,0,21,'2026-10-13T11:58:22-07:00',3,2,0,0,0,'{16,11,12}'),
  ('92069','San Diego','San Marcos',39,0,39,0,0,'2026-05-19T16:43:10-07:00',0,0,0,0,0,'{13,16,12}'),
  ('91941','San Diego','La Mesa',37,2,35,4,4,'2026-11-28T13:22:10-08:00',2,2,0,0,0,'{12,13,16}'),
  ('92124','San Diego','San Diego',36,0,36,1,7,'2026-11-19T12:42:48-08:00',2,1,1,0,0,'{13,12,15}'),
  ('92010','San Diego','Carlsbad',35,0,35,0,12,'2026-09-22T12:54:48-07:00',5,2,3,2,4349,'{11,12,13}'),
  ('92026','San Diego','Escondido',35,0,35,0,1,'2026-09-09T13:06:03-07:00',2,1,1,0,0,'{16,12,15}'),
  ('91902','San Diego','Bonita',33,1,32,6,6,'2026-11-17T13:44:13-08:00',7,5,2,1,3284,'{12,16,13}'),
  ('92115','San Diego','San Diego',32,0,32,2,2,'2026-11-23T16:55:51-08:00',1,1,0,0,0,'{16,12,15}'),
  ('92021','San Diego','El Cajon',29,0,29,3,6,'2026-11-24T15:25:01-08:00',28,25,10,4,107605,'{12,13,15}'),
  ('92113','San Diego','San Diego',29,0,29,2,6,'2026-11-21T16:12:16-08:00',9,6,4,0,0,'{13,15,12}'),
  ('92058','San Diego','Oceanside',28,0,28,0,2,'2026-09-23T14:07:49-07:00',0,0,0,0,0,'{16,11,12}'),
  ('92084','San Diego','Vista',27,0,27,0,5,'2026-09-21T16:32:04-07:00',6,4,0,0,0,'{12,16,13}'),
  ('92127','San Diego','San Diego',26,0,26,0,2,'2026-09-03T16:52:45-07:00',3,1,1,0,0,'{15,12,13}'),
  ('92110','San Diego','San Diego',26,0,26,0,2,'2026-10-03T15:21:59-07:00',0,0,0,0,0,'{16,12,15}'),
  ('92704','Orange County','Santa Ana',23,2,20,5,22,'2026-12-01T13:26:37-08:00',12,8,2,0,0,'{12,16,13}'),
  ('92173','San Diego','San Ysidro',23,0,23,4,4,'2026-11-13T16:51:10-08:00',7,6,3,2,36500,'{12,15,13}'),
  ('92692','Orange County','Mission Viejo',21,0,21,2,14,'2026-11-10T11:57:22-08:00',5,5,2,0,0,'{12,15,11}'),
  ('92708','Orange County','Fountain Valley',21,0,21,9,15,'2026-12-01T15:13:06-08:00',36,28,18,3,102799,'{12,15,16}'),
  ('92081','San Diego','Vista',20,0,20,0,0,'2026-02-18T16:02:28-08:00',0,0,0,0,0,'{13,16,17}'),
  ('92025','San Diego','Escondido',19,0,19,0,7,'2026-09-08T17:05:01-07:00',0,0,0,0,0,'{13,17,15}'),
  ('91978','San Diego','Spring Valley',19,0,19,0,0,'2026-06-18T16:45:50-07:00',0,0,0,0,0,'{13,15,12}'),
  ('92629','Orange County','Dana Point',18,1,17,2,8,'2026-11-23T12:33:18-08:00',12,6,3,0,0,'{13,12,16}'),
  ('91950','San Diego','National City',18,0,18,0,1,'2026-10-29T12:49:05-07:00',3,2,1,1,9152,'{12,13,14}'),
  ('92653','Orange County','Laguna Hills',17,1,16,3,5,'2026-11-19T12:56:16-08:00',3,3,1,1,24000,'{12,11,13}'),
  ('92672','Orange County','San Clemente',17,1,16,6,11,'2026-11-24T17:13:48-08:00',14,6,1,0,0,'{12,15,13}'),
  ('92011','San Diego','Carlsbad',17,0,17,2,3,'2026-11-11T12:58:55-08:00',3,3,1,0,0,'{11,12,15}'),
  ('92007','San Diego','Cardiff',16,0,16,0,5,'2026-09-28T13:57:19-07:00',0,0,0,0,0,'{13,11,12}'),
  ('92833','Orange County','Fullerton',16,0,16,0,5,'2026-10-24T16:12:24-07:00',4,3,0,0,0,'{15,16,13}'),
  ('91932','San Diego','Imperial Beach',15,0,15,3,3,'2026-11-10T15:36:25-08:00',2,2,1,0,0,'{13,12,15}'),
  ('92647','Orange County','Huntington Beach',15,0,15,0,2,'2026-10-03T12:48:28-07:00',5,5,2,0,0,'{17,11,12}'),
  ('92870','Orange County','Placentia',13,0,13,2,2,'2026-11-18T16:53:09-08:00',6,6,3,1,55000,'{17,15,12}'),
  ('91913','San Diego','Chula Vista',12,0,12,0,0,'2026-07-07T16:10:08-07:00',1,1,0,0,0,'{12,16,11}'),
  ('92620','Orange County','Irvine',12,0,12,0,4,'2026-10-14T15:10:12-07:00',0,0,0,0,0,'{12,15,16}'),
  ('92867','Orange County','Orange',11,0,11,0,8,'2026-10-28T17:06:25-07:00',4,2,1,1,7800,'{12,11,16}'),
  ('92626','Orange County','Costa Mesa',11,0,11,2,11,'2026-11-14T13:21:06-08:00',4,4,3,1,29824,'{11,13,15}'),
  ('92604','Orange County','Irvine',10,0,10,0,1,'2026-10-15T17:44:21-07:00',0,0,0,0,0,'{13,11,15}'),
  ('92624','Orange County','Dana Point',10,0,10,0,5,'2026-10-13T13:52:57-07:00',6,3,1,0,0,'{16,12,13}'),
  ('92078','San Diego','San Marcos',9,0,9,0,0,'2025-11-25T13:17:20-08:00',0,0,0,0,0,'{12,13,15}'),
  ('92104','San Diego','San Diego',9,0,9,0,0,'2026-08-15T16:10:44-07:00',0,0,0,0,0,'{12,11,16}'),
  ('92706','Orange County','Santa Ana',9,1,8,0,7,'2026-09-22T16:27:02-07:00',2,0,0,0,0,'{13,16,15}'),
  ('92675','Orange County','San Juan Capistrano',9,0,9,0,2,'2026-10-02T13:04:17-07:00',6,4,2,2,81474,'{13,16,11}'),
  ('92869','Orange County','Orange',9,0,9,2,9,'2026-11-17T16:06:07-08:00',9,7,3,1,4997,'{12,13,15}'),
  ('92106','San Diego','San Diego',8,0,8,0,0,'2026-08-15T13:03:21-07:00',1,0,0,0,0,'{12,16,13}'),
  ('90630','Orange County','Cypress',8,0,8,0,1,'2026-10-08T15:50:57-07:00',0,0,0,0,0,'{12,13,14}'),
  ('92040','San Diego','Lakeside',7,0,7,0,0,'2025-06-26T13:12:10-07:00',0,0,0,0,0,'{13,15,12}'),
  ('92865','Orange County','Orange',7,0,7,1,3,'2026-11-17T14:19:11-08:00',1,1,1,0,0,'{16,12,13}'),
  ('90623','Orange County','La Palma',7,0,7,1,1,'2026-11-20T12:39:06-08:00',5,3,1,1,77779,'{17,12,13}'),
  ('92707','Orange County','Santa Ana',7,0,7,0,7,'2026-10-27T17:06:12-07:00',3,2,0,0,0,'{16,11,12}'),
  ('92116','San Diego','San Diego',6,0,6,0,0,'2026-04-25T11:37:11-07:00',0,0,0,0,0,'{12,13,11}'),
  ('92807','Orange County','Anaheim',6,0,6,0,0,'2026-08-07T14:03:25-07:00',0,0,0,0,0,'{13,11,12}'),
  ('90631','Orange County','La Habra',6,0,6,2,5,'2026-11-02T15:49:20-08:00',19,15,6,0,0,'{16,13,15}'),
  ('92804','Orange County','Anaheim',6,0,6,0,0,'2026-07-05T13:37:51-07:00',0,0,0,0,0,'{13,12,14}'),
  ('92832','Orange County','Fullerton',6,0,6,0,0,'2026-08-12T14:03:31-07:00',0,0,0,0,0,'{13,12,14}'),
  ('92029','San Diego','Escondido',5,0,5,0,2,'2026-09-09T13:01:13-07:00',0,0,0,0,0,'{12,11,13}'),
  ('92102','San Diego','San Diego',5,0,5,0,0,'2025-07-07T15:17:06-07:00',0,0,0,0,0,'{12,15,13}'),
  ('92075','San Diego','Solana Beach',5,0,5,0,0,'2026-04-17T16:56:34-07:00',0,0,0,0,0,'{11,13,14}'),
  ('92705','Orange County','Santa Ana',5,0,5,1,1,'2026-11-17T12:59:44-08:00',5,4,1,0,0,'{12,11,13}'),
  ('92840','Orange County','Garden Grove',5,0,5,1,1,'2026-11-21T12:52:23-08:00',2,2,2,1,5619,'{12,13,11}'),
  ('92843','Orange County','Garden Grove',5,0,5,1,1,'2026-11-21T13:24:26-08:00',2,1,1,0,0,'{13,11}'),
  ('92649','Orange County','Huntington Beach',5,0,5,0,1,'2026-09-08T12:47:42-07:00',1,0,0,0,0,'{12,14,15}'),
  ('92130','San Diego','San Diego',4,0,4,0,0,'2026-02-06T12:21:07-08:00',0,0,0,0,0,'{12,13,15}'),
  ('92841','Orange County','Garden Grove',4,0,4,2,2,'2026-11-21T15:38:40-08:00',0,0,0,0,0,'{14,15}'),
  ('92627','Orange County','Costa Mesa',4,0,4,0,4,'2026-09-23T16:16:04-07:00',0,0,0,0,0,'{13,12,16}'),
  ('92014','San Diego','Del Mar',3,0,3,0,0,'2025-02-01T16:35:20-08:00',0,0,0,0,0,'{15,16}'),
  ('92656','Orange County','Aliso Viejo',3,0,3,0,0,'2026-08-25T12:20:48-07:00',0,0,0,0,0,'{12,11}'),
  ('92821','Orange County','Brea',3,0,3,1,1,'2026-11-02T13:55:41-08:00',0,0,0,0,0,'{15,13}'),
  ('92703','Orange County','Santa Ana',3,0,3,0,3,'2026-10-28T13:55:20-07:00',2,2,1,0,0,'{13,15}'),
  ('90603','Orange County','Whittier',3,0,3,0,3,'2026-10-29T16:02:31-07:00',3,3,1,0,0,'{12,15,16}'),
  ('92107','San Diego','San Diego',2,0,2,1,1,'2026-11-16T16:04:08-08:00',0,0,0,0,0,'{11,16}'),
  ('92028','San Diego','Fallbrook',2,0,2,0,1,'2026-10-30T17:47:45-07:00',0,0,0,0,0,'{13,17}'),
  ('92780','Orange County','CA 92780',2,0,2,0,1,'2026-10-26T15:59:42-07:00',0,0,0,0,0,'{15,16}'),
  ('90620','Orange County','Buena Park',2,0,2,0,0,'2026-07-11T12:02:55-07:00',0,0,0,0,0,'{12}'),
  ('92677','Orange County','Laguna Niguel',2,0,2,0,0,'2026-07-28T16:51:26-07:00',0,0,0,0,0,'{16}'),
  ('92660','Orange County','Newport Beach',2,0,2,0,2,'2026-09-23T12:40:55-07:00',0,0,0,0,0,'{12}'),
  ('90720','Orange County','Los Alamitos',2,0,2,2,2,'2026-11-16T14:56:54-08:00',4,2,0,0,0,'{12,14}'),
  ('92324',NULL,'Colton',1,0,1,0,0,'2025-03-12T15:03:10-07:00',0,0,0,0,0,'{15}'),
  ('91914','San Diego','Chula Vista',1,0,1,0,0,'2025-09-12T12:41:37-07:00',0,0,0,0,0,'{12}'),
  ('91912','San Diego','Chula Vista',1,0,1,0,0,'2025-05-30T17:02:11-07:00',0,0,0,0,0,'{17}'),
  ('92037','San Diego','CA 92037',1,0,1,0,0,'2026-01-26T13:45:53-08:00',0,0,0,0,0,'{13}'),
  ('92823','Orange County','Brea',1,0,1,0,0,'2026-06-11T11:46:34-07:00',0,0,0,0,0,'{11}'),
  ('92886','Orange County','CA 92886',1,0,1,0,0,'2026-06-11T15:40:05-07:00',0,0,0,0,0,'{15}'),
  ('90638','Orange County','La Mirada',1,0,1,0,0,'2026-07-07T13:38:08-07:00',0,0,0,0,0,'{13}'),
  ('92805','Orange County','Anaheim',1,0,1,0,0,'2026-07-08T17:54:39-07:00',0,0,0,0,0,'{17}'),
  ('90703','Orange County','Cerritos',1,0,1,0,0,'2026-07-10T17:29:25-07:00',0,0,0,0,0,'{17}'),
  ('92801','Orange County','Anaheim',1,0,1,0,0,'2026-08-12T16:23:35-07:00',0,0,0,0,0,'{16}'),
  ('92121','San Diego','San Diego',1,0,1,0,0,'2026-08-29T12:21:57-07:00',0,0,0,0,0,'{12}'),
  ('92683','Orange County','Westminster',1,0,1,0,1,'2026-10-01T13:21:36-07:00',2,2,1,0,0,'{13}'),
  ('92673','Orange County','San Clemente',1,0,1,0,1,'2026-10-13T12:47:16-07:00',2,0,0,0,0,'{12}'),
  ('92701','Orange County','Santa Ana',1,0,1,0,1,'2026-10-23T13:26:07-07:00',3,1,1,0,0,'{13}'),
  ('92879','Orange County','Corona',1,0,1,0,1,'2026-10-17T15:35:39-07:00',0,0,0,0,0,'{15}'),
  ('92866','Orange County','Orange',1,0,1,0,1,'2026-10-28T15:02:01-07:00',1,1,1,0,0,'{15}'),
  ('90604','Orange County','CA 90604',1,0,1,0,1,'2026-10-30T17:14:11-07:00',0,0,0,0,0,'{17}'),
  ('92101','San Diego','San Diego',1,0,1,1,1,'2026-11-02T13:01:06-08:00',0,0,0,0,0,'{13}')
ON CONFLICT (zip) DO UPDATE SET
  office = EXCLUDED.office, top_city = EXCLUDED.top_city,
  leads_all = EXCLUDED.leads_all, confirmed = EXCLUDED.confirmed, bad = EXCLUDED.bad,
  leads_30d = EXCLUDED.leads_30d, leads_90d = EXCLUDED.leads_90d,
  last_lead_at = EXCLUDED.last_lead_at, appts = EXCLUDED.appts, issued = EXCLUDED.issued,
  sits = EXCLUDED.sits, sold = EXCLUDED.sold, revenue = EXCLUDED.revenue,
  peak_hours = EXCLUDED.peak_hours, updated_at = now();
