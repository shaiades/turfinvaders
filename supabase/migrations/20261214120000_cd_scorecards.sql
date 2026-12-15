-- ═══════════════════════════════════════════════════════════════════════════
-- CD SCORECARDS (owner ask 2026-12-14): the weekly 1-on-1 scorecard the
-- Customer Development Rep used to fill out on paper before meeting their
-- mentor — now a row per (rep, week) so nobody loses the sheet and both
-- sides can look back at past 1-on-1s. Mirrors the printed card
-- (claude.ai/artifact/KJqcnGaT2n6iecoXeUtmk3, ScoreCDR): the rep fills the
-- top half (week numbers, the six musts, win / blocker / fix), the mentor
-- fills the bottom half with them (last week's fix done, Green/Yellow/Red
-- verdict, how they'll help, what happens next), both "sign" with a
-- timestamp.
--
-- Vocabulary: "mentor" is the captain role, "CD rep" the canvasser role —
-- the enum values stay (they're baked into user_roles and RLS), only the
-- words changed (owner ask 2026-12-14).
--
-- RLS (adapted from coaching_notes, 20261028130000):
--   read    subject (their own cards), owner/office_staff (everyone),
--           captain (their OWN van only — strict same-team),
--   write   subject (own card), owner/office_staff anywhere, captain only
--           their own van. A guard trigger keeps the halves honest: the
--           subject can never write the mentor_* columns of their own card
--           (even a captain on their own row), and once the mentor signs,
--           the subject's half is locked.
--   delete  owner only.
--
-- mentor_id carries NO FK on purpose (coaching_notes.author_user_id
-- precedent): mentors are auth-backed, and a missing FK can't block a
-- profile hard-delete.
--
-- Idempotent — safe to re-paste.
-- Apply via: supabase db query --linked --file supabase/migrations/20261214120000_cd_scorecards.sql
-- ═══════════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS public.cd_scorecards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  canvasser_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  -- LA Monday of the scorecard week (weekStartOfISO convention).
  week_start date NOT NULL CHECK (EXTRACT(ISODOW FROM week_start) = 1),

  -- ── Rep half ("You — fill this in before your 1-on-1") ──────────────────
  rep_confirmed_leads integer CHECK (rep_confirmed_leads BETWEEN 0 AND 999),
  rep_sits integer CHECK (rep_sits BETWEEN 0 AND 999),
  -- Whole percent, 0–100 (sits ÷ confirmed leads).
  rep_sit_rate numeric(5,1) CHECK (rep_sit_rate BETWEEN 0 AND 100),
  -- The six musts, keyed by SCORECARD_MUSTS ids (src/lib/scorecard.ts):
  -- {"shifts":true,"meeting":false,...} — jsonb so the card can evolve
  -- without a migration.
  rep_musts jsonb NOT NULL DEFAULT '{}'::jsonb,
  rep_win text CHECK (char_length(rep_win) <= 500),
  rep_blocker text CHECK (char_length(rep_blocker) <= 500),
  rep_fix text CHECK (char_length(rep_fix) <= 500),
  rep_signed_at timestamptz,

  -- ── Mentor half ("Fill this in with them in the 1-on-1") ────────────────
  mentor_id uuid,
  last_fix_done boolean,
  verdict text CHECK (verdict IN ('green', 'yellow', 'red')),
  mentor_help text CHECK (char_length(mentor_help) <= 500),
  next_step text CHECK (
    next_step IN ('call_it_out', 'coach', 'training_plan', 'comeback_plan', 'to_manager')
  ),
  mentor_signed_at timestamptz,

  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (canvasser_id, week_start)
);
CREATE INDEX IF NOT EXISTS cd_scorecards_canvasser_idx
  ON public.cd_scorecards (canvasser_id, week_start DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.cd_scorecards TO authenticated;
GRANT ALL ON public.cd_scorecards TO service_role;
ALTER TABLE public.cd_scorecards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cd_scorecards read" ON public.cd_scorecards;
CREATE POLICY "cd_scorecards read"
  ON public.cd_scorecards FOR SELECT TO authenticated
  USING (
    canvasser_id = auth.uid()
    OR public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR (
      public.has_role(auth.uid(), 'captain'::app_role)
      AND public.my_team_id(auth.uid()) IS NOT NULL
      AND public.my_team_id(canvasser_id) = public.my_team_id(auth.uid())
    )
  );

DROP POLICY IF EXISTS "cd_scorecards write" ON public.cd_scorecards;
CREATE POLICY "cd_scorecards write"
  ON public.cd_scorecards FOR INSERT TO authenticated
  WITH CHECK (
    canvasser_id = auth.uid()
    OR public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR (
      public.has_role(auth.uid(), 'captain'::app_role)
      AND public.my_team_id(auth.uid()) IS NOT NULL
      AND public.my_team_id(canvasser_id) = public.my_team_id(auth.uid())
    )
  );

DROP POLICY IF EXISTS "cd_scorecards update" ON public.cd_scorecards;
CREATE POLICY "cd_scorecards update"
  ON public.cd_scorecards FOR UPDATE TO authenticated
  USING (
    canvasser_id = auth.uid()
    OR public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR (
      public.has_role(auth.uid(), 'captain'::app_role)
      AND public.my_team_id(auth.uid()) IS NOT NULL
      AND public.my_team_id(canvasser_id) = public.my_team_id(auth.uid())
    )
  )
  WITH CHECK (
    canvasser_id = auth.uid()
    OR public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR (
      public.has_role(auth.uid(), 'captain'::app_role)
      AND public.my_team_id(auth.uid()) IS NOT NULL
      AND public.my_team_id(canvasser_id) = public.my_team_id(auth.uid())
    )
  );

DROP POLICY IF EXISTS "cd_scorecards delete" ON public.cd_scorecards;
CREATE POLICY "cd_scorecards delete"
  ON public.cd_scorecards FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role));

-- ── Column guard: keep the two halves honest ────────────────────────────────
-- RLS says WHO may touch a row; this says WHICH half. The subject never
-- writes the mentor_* columns of their own card (a captain holds the captain
-- role on their own row too — the uid check, not the role, decides), and
-- once the mentor signs, the subject's half is locked for the subject.
-- Admins (owner/office_staff) bypass; service_role (uid NULL) bypasses.
CREATE OR REPLACE FUNCTION public.cd_scorecards_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
BEGIN
  IF uid IS NULL THEN RETURN NEW; END IF; -- service role / owner-run SQL
  IF public.has_role(uid, 'owner'::app_role)
     OR public.has_role(uid, 'office_staff'::app_role) THEN
    RETURN NEW;
  END IF;

  IF uid = NEW.canvasser_id THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.mentor_id IS NOT NULL
         OR NEW.last_fix_done IS NOT NULL
         OR NEW.verdict IS NOT NULL
         OR NEW.mentor_help IS NOT NULL
         OR NEW.next_step IS NOT NULL
         OR NEW.mentor_signed_at IS NOT NULL THEN
        RAISE EXCEPTION 'Only your mentor can fill the mentor half';
      END IF;
    ELSE
      IF NEW.mentor_id        IS DISTINCT FROM OLD.mentor_id
         OR NEW.last_fix_done IS DISTINCT FROM OLD.last_fix_done
         OR NEW.verdict       IS DISTINCT FROM OLD.verdict
         OR NEW.mentor_help   IS DISTINCT FROM OLD.mentor_help
         OR NEW.next_step     IS DISTINCT FROM OLD.next_step
         OR NEW.mentor_signed_at IS DISTINCT FROM OLD.mentor_signed_at THEN
        RAISE EXCEPTION 'Only your mentor can fill the mentor half';
      END IF;
      IF OLD.mentor_signed_at IS NOT NULL THEN
        RAISE EXCEPTION 'This week is signed off — ask your mentor to reopen it';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS cd_scorecards_guard ON public.cd_scorecards;
CREATE TRIGGER cd_scorecards_guard BEFORE INSERT OR UPDATE ON public.cd_scorecards
  FOR EACH ROW EXECUTE FUNCTION public.cd_scorecards_guard();

DROP TRIGGER IF EXISTS cd_scorecards_touch ON public.cd_scorecards;
CREATE TRIGGER cd_scorecards_touch BEFORE UPDATE ON public.cd_scorecards
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
