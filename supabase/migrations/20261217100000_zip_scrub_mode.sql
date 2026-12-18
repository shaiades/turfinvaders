-- Zip scrub mode (owner mandate 2026-12-17):
-- "Hit every door inside a zip code twice before moving to the next zip code.
--  We want to scrub an area... move like a team... don't bounce around."
--
-- Each van camps in ONE zip. The engine deals areas there day after day:
-- pass 1 until every area in the zip has been dealt once, pass 2 until every
-- area has been dealt twice, then the van moves to the nearest eligible
-- neighbor zip. van_scrub_state is the per-van position; zip_scrub_log is
-- the trophy wall (and the re-scrub cooldown source).
--
-- Also seeds Jorge Najera as the Jorge van's mentor text recipient
-- (owner-confirmed 2026-12-17, cell from the Monday Current Employees board).
--
-- Idempotent. Apply with:
--   supabase db query --linked --file supabase/migrations/20261217100000_zip_scrub_mode.sql

-- ── Tables ───────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.van_scrub_state (
  team_id uuid PRIMARY KEY REFERENCES public.teams(id) ON DELETE CASCADE,
  zip text NOT NULL,
  pass smallint NOT NULL DEFAULT 1 CHECK (pass IN (1, 2)),
  zip_started_at timestamptz NOT NULL DEFAULT now(),
  pass_started_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.zip_scrub_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  team_id uuid REFERENCES public.teams(id) ON DELETE SET NULL,
  zip text NOT NULL,
  completed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS zip_scrub_log_zip_completed_idx
  ON public.zip_scrub_log (zip, completed_at DESC);

-- ── RLS: managers read, only the engine (service role) writes ───────────────
ALTER TABLE public.van_scrub_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zip_scrub_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Managers can view scrub state" ON public.van_scrub_state;
CREATE POLICY "Managers can view scrub state"
  ON public.van_scrub_state FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'captain')
    OR public.has_role(auth.uid(), 'office_staff')
  );

DROP POLICY IF EXISTS "Managers can view scrub log" ON public.zip_scrub_log;
CREATE POLICY "Managers can view scrub log"
  ON public.zip_scrub_log FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'captain')
    OR public.has_role(auth.uid(), 'office_staff')
  );

-- ── Seed current positions (where each van already is on 2026-12-17) ────────
-- Logan has been working 92870 since 12/13; the SD vans landed on the
-- adjacent El Cajon zips today. Credit the knocking already done there.
INSERT INTO public.van_scrub_state (team_id, zip, pass, zip_started_at, pass_started_at)
SELECT t.id, seed.zip, 1, seed.since, seed.since
FROM (VALUES
  ('Logan',  '92870', timestamptz '2026-12-13 00:00:00-08'),
  ('Miguel', '92020', timestamptz '2026-12-17 00:00:00-08'),
  ('Ernie',  '92019', timestamptz '2026-12-17 00:00:00-08'),
  ('Jorge',  '92021', timestamptz '2026-12-17 00:00:00-08')
) AS seed(team_name, zip, since)
JOIN public.teams t ON t.name = seed.team_name
ON CONFLICT (team_id) DO NOTHING;

-- ── Jorge Najera gets the Jorge van's morning text ───────────────────────────
-- The text goes to the team's captain, so the Jorge van needs one.
UPDATE public.teams
SET captain_id = (
  SELECT p.id FROM public.profiles p
  WHERE lower(p.display_name) = 'jorge najera'
    AND coalesce(p.is_placeholder, false) = false
  ORDER BY p.id LIMIT 1
)
WHERE name = 'Jorge' AND captain_id IS NULL;

INSERT INTO public.mentor_contacts (user_id, phone)
SELECT p.id, '+16197174342'
FROM public.profiles p
WHERE lower(p.display_name) = 'jorge najera'
  AND coalesce(p.is_placeholder, false) = false
ORDER BY p.id
LIMIT 1
ON CONFLICT (user_id) DO UPDATE SET phone = excluded.phone, updated_at = now();
