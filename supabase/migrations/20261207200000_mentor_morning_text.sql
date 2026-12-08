-- ═══════════════════════════════════════════════════════════════════════════
-- MENTOR MORNING TEXT (owner ask 2026-12-07): "text each mentor their area
-- every day and give them an exact list of each rep and what address to drop
-- them off at, in exact order. Tell the mentor approx how many doors are in a
-- given area. Each area should be approx 75–150 doors depending how far they
-- go from office — the closer they are, the more doors."
--
-- Schema pieces (the texting itself lives in the daily-area-assignment edge
-- function; SMS goes out via Twilio using TWILIO_* function secrets):
--   1. mentor_contacts — captain cell numbers, manager-only. Seeded from the
--      Monday "Current Employees" board (4155536529, "Cell" column).
--   2. turfs.doors_est / doors_src — cached door estimate per turf
--      ('osm' = OpenStreetMap building count, 'area' = polygon-area fallback)
--      so Overpass is only asked once per turf, ever.
--   3. system_settings.mentor_text_enabled — gate, default OFF until the
--      Twilio secrets are set and a dry run looks right.
--   4. Roster facts confirmed by the owner 2026-12-07:
--      · Ernie Ruiz is the mentor of the "Ernie" van → set captain_id.
--      · Bobby is no longer with the company → clear his captaincy and
--        exclude the "Bobby" van from the engine until it's reorganized.
--
-- Idempotent — safe to run more than once.
-- Apply via: supabase db query --linked --file supabase/migrations/20261207200000_mentor_morning_text.sql
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1. Mentor cell numbers (separate table: profiles is broadly readable,
--       phone numbers are not for every signed-in rep) ────────────────────────
CREATE TABLE IF NOT EXISTS public.mentor_contacts (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  phone text NOT NULL, -- E.164, e.g. +17609083267
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.mentor_contacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Managers read mentor contacts" ON public.mentor_contacts;
CREATE POLICY "Managers read mentor contacts"
  ON public.mentor_contacts FOR SELECT
  USING (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'captain')
    OR public.has_role(auth.uid(), 'office_staff')
  );

DROP POLICY IF EXISTS "Managers manage mentor contacts" ON public.mentor_contacts;
CREATE POLICY "Managers manage mentor contacts"
  ON public.mentor_contacts FOR ALL
  USING (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'captain')
    OR public.has_role(auth.uid(), 'office_staff')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'captain')
    OR public.has_role(auth.uid(), 'office_staff')
  );

-- Seed: cells pulled from the Monday "Current Employees" board 2026-12-07.
-- LATERAL + LIMIT keeps the insert deterministic even if a display name is
-- ever duplicated.
INSERT INTO public.mentor_contacts (user_id, phone)
SELECT p.id, v.phone
FROM (VALUES
  ('Miguel Munoz', '+17609083267'),
  ('Logan Temple', '+17144037311'),
  ('Ernie Ruiz',   '+17605730327'),
  ('Eric Iriqui',  '+14422578689')
) AS v(name, phone)
JOIN LATERAL (
  SELECT id FROM public.profiles pr
  WHERE lower(pr.display_name) = lower(v.name)
    AND coalesce(pr.is_placeholder, false) = false
  ORDER BY pr.id
  LIMIT 1
) p ON true
ON CONFLICT (user_id) DO UPDATE
  SET phone = EXCLUDED.phone, updated_at = now();

-- ── 2. Door estimates cached on the turf ─────────────────────────────────────
ALTER TABLE public.turfs
  ADD COLUMN IF NOT EXISTS doors_est integer,
  ADD COLUMN IF NOT EXISTS doors_src text;

-- ── 3. The gate ──────────────────────────────────────────────────────────────
ALTER TABLE public.system_settings
  ADD COLUMN IF NOT EXISTS mentor_text_enabled boolean NOT NULL DEFAULT false;

-- ── 4. Roster facts (owner, 2026-12-07) ──────────────────────────────────────
-- Ernie Ruiz mentors the "Ernie" van.
UPDATE public.teams
SET captain_id = (
  SELECT id FROM public.profiles
  WHERE lower(display_name) = 'ernie ruiz'
    AND coalesce(is_placeholder, false) = false
  ORDER BY id
  LIMIT 1
)
WHERE name = 'Ernie' AND captain_id IS NULL;

-- Bobby is no longer with the company: clear the captaincy and keep the
-- engine out of his van until it's reorganized in the app.
UPDATE public.teams SET captain_id = NULL WHERE name = 'Bobby';

UPDATE public.system_settings
SET daily_assignment_excluded_teams = (
  SELECT array_agg(DISTINCT t)
  FROM unnest(coalesce(daily_assignment_excluded_teams, '{}') || ARRAY['Bobby']) AS t
)
WHERE id = true;
