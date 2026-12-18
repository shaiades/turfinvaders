-- ═══════════════════════════════════════════════════════════════════════════
-- HR CONSOLE + EMPLOYMENT RECORDS (owner decision 2026-12-18, Phase 1 of the
-- full-app audit): "HR has final say and viewing privilege to everything."
--
-- 1) HR SEES EVERYTHING PEOPLE: hr joins the read policies that walled her
--    off — cd_scorecards, coaching_notes, respawn_requests/_recurring,
--    attendance_overrides. (purpose_leadership_notes stays owner-only on
--    purpose: My Purpose is the owner's personal-coaching surface.)
-- 2) HR MANAGES PEOPLE: set_user_role v5, archive_agent v2 and
--    reactivate_agent v2 admit hr with the office_staff ("Manager") powers —
--    never on privileged (Owner/Manager) targets; owner-granted roles (hr,
--    bookkeeper, production_manager, owner, office_staff) stay owner-only
--    to grant. Mirrors PEOPLE_ADMIN_ROLES in src/lib/role-policy.ts.
-- 3) RESPAWN: hr joins the sales-rep time-off approver tier (policies here;
--    the server fns' userIsAdmin gains hr in the same commit).
-- 4) CAPTAIN READS GET A FENCE (audit finding): every captain could read the
--    WHOLE COMPANY's time records at the DB level (time_entries,
--    meal_periods, rest_breaks, day_off_requests, sick_leave_ledger,
--    time_week_attestations, time_clock_exceptions, time_entry_audit) — only
--    the UI scoped them to the van. The captain arm now requires same-team,
--    the cd_scorecards / coaching_notes precedent. Mentor surfaces
--    (VanClockConsole, DayOffQueue, TimesheetEditor teamId-scoped) only ever
--    query the own van, so nothing visible changes for mentors.
-- 5) EMPLOYMENT RECORD: profiles.hire_date + employment_events (hired /
--    role_granted / role_revoked / archived / reactivated / terminated,
--    with reason + rehire_eligible + actor). Triggers on profiles.is_active
--    and user_roles write the trail no matter which path flips them (Remove,
--    deleteProfile's archive branch, the nightly sweep, merges). The new
--    offboard_person() is the one-tap offboarding: reason + rehire flag in,
--    archive + 'terminated' event out, atomically. set_hire_date() lets the
--    admins + hr stamp the start date without widening profiles UPDATE.
--
-- Idempotent — safe to re-paste. The respawn_recurring section self-skips
-- while PR #434's migration is unapplied (the table doesn't exist in prod
-- yet — see PR #474's notes).
-- Apply via: supabase db query --linked --file supabase/migrations/20261219120000_hr_console.sql
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 1) HR reads the coaching surfaces ────────────────────────────────────────

DROP POLICY IF EXISTS "cd_scorecards read" ON public.cd_scorecards;
CREATE POLICY "cd_scorecards read"
  ON public.cd_scorecards FOR SELECT TO authenticated
  USING (
    canvasser_id = auth.uid()
    OR public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
    OR (
      public.has_role(auth.uid(), 'captain'::app_role)
      AND public.my_team_id(auth.uid()) IS NOT NULL
      AND public.my_team_id(canvasser_id) = public.my_team_id(auth.uid())
    )
  );

DROP POLICY IF EXISTS "coaching_notes read" ON public.coaching_notes;
CREATE POLICY "coaching_notes read"
  ON public.coaching_notes FOR SELECT TO authenticated
  USING (
    canvasser_id = auth.uid()
    OR author_user_id = auth.uid()
    OR public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
    OR (
      public.has_role(auth.uid(), 'captain'::app_role)
      AND public.my_team_id(auth.uid()) IS NOT NULL
      AND public.my_team_id(canvasser_id) = public.my_team_id(auth.uid())
    )
  );

DROP POLICY IF EXISTS "attendance overrides read admin" ON public.attendance_overrides;
CREATE POLICY "attendance overrides read admin" ON public.attendance_overrides
  FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
  );

-- The rep profile's numbers (confirmed-by-day, pins): hr already reads
-- daily_logs + leads (20261026120000); these two additive policies finish
-- the set.
DROP POLICY IF EXISTS "HR reads daily metrics" ON public.daily_metrics;
CREATE POLICY "HR reads daily metrics" ON public.daily_metrics
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'hr'::app_role));

DROP POLICY IF EXISTS "HR reads field pins" ON public.field_pins;
CREATE POLICY "HR reads field pins" ON public.field_pins
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'hr'::app_role));

-- ── 2) Respawn: hr joins the approver tier ───────────────────────────────────

DROP POLICY IF EXISTS "respawn read own or admin" ON public.respawn_requests;
CREATE POLICY "respawn read own or admin" ON public.respawn_requests
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'office_staff')
    OR public.has_role(auth.uid(), 'hr')
  );

DROP POLICY IF EXISTS "respawn update admin" ON public.respawn_requests;
CREATE POLICY "respawn update admin" ON public.respawn_requests
  FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'office_staff')
    OR public.has_role(auth.uid(), 'hr')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'office_staff')
    OR public.has_role(auth.uid(), 'hr')
  );

DROP POLICY IF EXISTS "respawn delete own pending or admin" ON public.respawn_requests;
CREATE POLICY "respawn delete own pending or admin" ON public.respawn_requests
  FOR DELETE TO authenticated
  USING (
    (user_id = auth.uid() AND status = 'pending')
    OR public.has_role(auth.uid(), 'owner')
    OR public.has_role(auth.uid(), 'office_staff')
    OR public.has_role(auth.uid(), 'hr')
  );

-- respawn_recurring may not exist yet (PR #434's migration is unapplied in
-- prod) — guard, and re-run this file after that lands.
DO $$
BEGIN
  IF to_regclass('public.respawn_recurring') IS NULL THEN RETURN; END IF;

  DROP POLICY IF EXISTS "respawn_recurring read own or admin" ON public.respawn_recurring;
  CREATE POLICY "respawn_recurring read own or admin" ON public.respawn_recurring
    FOR SELECT TO authenticated
    USING (
      user_id = auth.uid()
      OR public.has_role(auth.uid(), 'owner')
      OR public.has_role(auth.uid(), 'office_staff')
      OR public.has_role(auth.uid(), 'hr')
    );

  DROP POLICY IF EXISTS "respawn_recurring update admin" ON public.respawn_recurring;
  CREATE POLICY "respawn_recurring update admin" ON public.respawn_recurring
    FOR UPDATE TO authenticated
    USING (
      public.has_role(auth.uid(), 'owner')
      OR public.has_role(auth.uid(), 'office_staff')
      OR public.has_role(auth.uid(), 'hr')
    )
    WITH CHECK (
      public.has_role(auth.uid(), 'owner')
      OR public.has_role(auth.uid(), 'office_staff')
      OR public.has_role(auth.uid(), 'hr')
    );

  DROP POLICY IF EXISTS "respawn_recurring delete own pending or admin" ON public.respawn_recurring;
  CREATE POLICY "respawn_recurring delete own pending or admin" ON public.respawn_recurring
    FOR DELETE TO authenticated
    USING (
      (user_id = auth.uid() AND status = 'pending')
      OR public.has_role(auth.uid(), 'owner')
      OR public.has_role(auth.uid(), 'office_staff')
      OR public.has_role(auth.uid(), 'hr')
    );
END $$;

-- ── 3) Captain reads fenced to the van (hr already on every list) ────────────
-- Bodies from 20261125130000 (time_entries, meal_periods, day_off_requests —
-- the production_manager arm rides along) and 20261025130000 (the rest);
-- the bare captain arm becomes same-team.

DROP POLICY IF EXISTS "Users view own time entries" ON public.time_entries;
CREATE POLICY "Users view own time entries" ON public.time_entries
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()
         OR public.has_role(auth.uid(), 'owner')
         OR public.has_role(auth.uid(), 'office_staff')
         OR (public.has_role(auth.uid(), 'captain')
             AND public.my_team_id(auth.uid()) IS NOT NULL
             AND public.my_team_id(user_id) = public.my_team_id(auth.uid()))
         OR public.has_role(auth.uid(), 'bookkeeper')
         OR public.has_role(auth.uid(), 'hr')
         OR (public.has_role(auth.uid(), 'production_manager')
             AND public.has_role(user_id, 'production')));

DROP POLICY IF EXISTS "meal read own or staff" ON public.meal_periods;
CREATE POLICY "meal read own or staff" ON public.meal_periods
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()
         OR public.has_role(auth.uid(), 'owner')
         OR public.has_role(auth.uid(), 'office_staff')
         OR (public.has_role(auth.uid(), 'captain')
             AND public.my_team_id(auth.uid()) IS NOT NULL
             AND public.my_team_id(user_id) = public.my_team_id(auth.uid()))
         OR public.has_role(auth.uid(), 'bookkeeper')
         OR public.has_role(auth.uid(), 'hr')
         OR (public.has_role(auth.uid(), 'production_manager')
             AND public.has_role(user_id, 'production')));

DROP POLICY IF EXISTS "day off read own or staff" ON public.day_off_requests;
CREATE POLICY "day off read own or staff" ON public.day_off_requests
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()
         OR public.has_role(auth.uid(), 'owner')
         OR public.has_role(auth.uid(), 'office_staff')
         OR (public.has_role(auth.uid(), 'captain')
             AND public.my_team_id(auth.uid()) IS NOT NULL
             AND public.my_team_id(user_id) = public.my_team_id(auth.uid()))
         OR public.has_role(auth.uid(), 'bookkeeper')
         OR public.has_role(auth.uid(), 'hr')
         OR (public.has_role(auth.uid(), 'production_manager')
             AND public.has_role(user_id, 'production')));

DROP POLICY IF EXISTS "breaks read own or staff" ON public.rest_breaks;
CREATE POLICY "breaks read own or staff" ON public.rest_breaks
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()
         OR public.has_role(auth.uid(), 'owner')
         OR public.has_role(auth.uid(), 'office_staff')
         OR (public.has_role(auth.uid(), 'captain')
             AND public.my_team_id(auth.uid()) IS NOT NULL
             AND public.my_team_id(user_id) = public.my_team_id(auth.uid()))
         OR public.has_role(auth.uid(), 'bookkeeper')
         OR public.has_role(auth.uid(), 'hr'));

DROP POLICY IF EXISTS "attestations read own or staff" ON public.time_week_attestations;
CREATE POLICY "attestations read own or staff" ON public.time_week_attestations
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()
         OR public.has_role(auth.uid(), 'owner')
         OR public.has_role(auth.uid(), 'office_staff')
         OR (public.has_role(auth.uid(), 'captain')
             AND public.my_team_id(auth.uid()) IS NOT NULL
             AND public.my_team_id(user_id) = public.my_team_id(auth.uid()))
         OR public.has_role(auth.uid(), 'bookkeeper')
         OR public.has_role(auth.uid(), 'hr'));

DROP POLICY IF EXISTS "sick ledger read own or staff" ON public.sick_leave_ledger;
CREATE POLICY "sick ledger read own or staff" ON public.sick_leave_ledger
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()
         OR public.has_role(auth.uid(), 'owner')
         OR public.has_role(auth.uid(), 'office_staff')
         OR (public.has_role(auth.uid(), 'captain')
             AND public.my_team_id(auth.uid()) IS NOT NULL
             AND public.my_team_id(user_id) = public.my_team_id(auth.uid()))
         OR public.has_role(auth.uid(), 'bookkeeper')
         OR public.has_role(auth.uid(), 'hr'));

DROP POLICY IF EXISTS "passes read own or staff" ON public.time_clock_exceptions;
CREATE POLICY "passes read own or staff" ON public.time_clock_exceptions
  FOR SELECT TO authenticated
  USING (user_id = auth.uid()
         OR public.has_role(auth.uid(), 'owner')
         OR public.has_role(auth.uid(), 'office_staff')
         OR (public.has_role(auth.uid(), 'captain')
             AND public.my_team_id(auth.uid()) IS NOT NULL
             AND public.my_team_id(user_id) = public.my_team_id(auth.uid()))
         OR public.has_role(auth.uid(), 'bookkeeper')
         OR public.has_role(auth.uid(), 'hr'));

DROP POLICY IF EXISTS "audit read own or staff" ON public.time_entry_audit;
CREATE POLICY "audit read own or staff" ON public.time_entry_audit
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.time_entries te
                 WHERE te.id = time_entry_audit.time_entry_id
                   AND (te.user_id = auth.uid()
                        OR (public.has_role(auth.uid(), 'captain')
                            AND public.my_team_id(auth.uid()) IS NOT NULL
                            AND public.my_team_id(te.user_id) = public.my_team_id(auth.uid()))))
         OR public.has_role(auth.uid(), 'owner')
         OR public.has_role(auth.uid(), 'office_staff')
         OR public.has_role(auth.uid(), 'bookkeeper')
         OR public.has_role(auth.uid(), 'hr'));

-- ── 4) People admin: hr joins the Manager tier ───────────────────────────────

-- set_user_role v5: identical to v4 (20261124190000) except hr joins the
-- non-owner arm with the Manager grant list.
CREATE OR REPLACE FUNCTION public.set_user_role(_target_user uuid, _new_role app_role)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _caller uuid := auth.uid();
  _caller_is_owner boolean;
  _owner_count int;
BEGIN
  IF _caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  _caller_is_owner := public.has_role(_caller, 'owner'::app_role);

  IF NOT _caller_is_owner THEN
    -- Managers (office_staff) run day-to-day role changes (owner decision
    -- 2026-09-16); HR joins them (owner decision 2026-12-18: full HR
    -- console). Captains still create new Canvassers/Sales Reps via the
    -- server fns only.
    IF NOT (public.has_role(_caller, 'office_staff'::app_role)
            OR public.has_role(_caller, 'hr'::app_role)) THEN
      RAISE EXCEPTION 'Only Owners, Managers, and HR can change roles';
    END IF;
    -- Never on Owner/Manager accounts (mirrors canManageTarget + the
    -- archive/reactivate/rename/merge target rules).
    IF public.is_privileged_account(_target_user) THEN
      RAISE EXCEPTION 'Only Owners can change Owner or Manager accounts';
    END IF;
    -- Field + office tiers only: minting Owners/Managers (and the
    -- owner-granted HR/bookkeeper roles) stays owner-only.
    IF _new_role NOT IN (
      'captain'::app_role, 'sales_rep'::app_role,
      'confirmer'::app_role, 'canvasser'::app_role,
      'office'::app_role, 'production'::app_role, 'receptionist'::app_role
    ) THEN
      RAISE EXCEPTION 'Managers can grant up to Captain — Owner and Manager roles are Owner-only';
    END IF;
  END IF;

  -- Serialize role swaps so the last-owner check can't be raced by a
  -- concurrent demotion.
  PERFORM pg_advisory_xact_lock(hashtext('user_roles_swap'));

  -- Last-owner protection (owner arm only — Managers can't reach owner
  -- targets past the privileged check above). Counts login-capable owners.
  IF public.has_role(_target_user, 'owner'::app_role) AND _new_role <> 'owner'::app_role THEN
    _owner_count := public.real_owner_count();
    IF _owner_count <= 1 THEN
      RAISE EXCEPTION 'Cannot remove the last Owner';
    END IF;
  END IF;

  -- Atomic swap: the UI's one-role-per-user invariant is enforced here.
  DELETE FROM public.user_roles WHERE user_id = _target_user;
  INSERT INTO public.user_roles (user_id, role) VALUES (_target_user, _new_role);
END $$;

REVOKE ALL ON FUNCTION public.set_user_role(uuid, app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_user_role(uuid, app_role) TO authenticated, service_role;

-- archive_agent v2: hr joins the caller tier; the privileged-target fence
-- already covers her (identical to 20260811010000 otherwise).
CREATE OR REPLACE FUNCTION public.archive_agent(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _caller uuid := auth.uid();
  _caller_is_owner boolean;
BEGIN
  IF _caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;

  _caller_is_owner := public.has_role(_caller, 'owner'::app_role);
  IF NOT (
    _caller_is_owner
    OR public.has_role(_caller, 'captain'::app_role)
    OR public.has_role(_caller, 'office_staff'::app_role)
    OR public.has_role(_caller, 'hr'::app_role)
  ) THEN
    RAISE EXCEPTION 'Only Owners, Captains, Admins, or HR can remove agents';
  END IF;

  IF public.has_role(_user_id, 'owner'::app_role) THEN
    RAISE EXCEPTION 'Owner accounts cannot be archived';
  END IF;

  IF NOT _caller_is_owner AND public.is_privileged_account(_user_id) THEN
    RAISE EXCEPTION 'Only Owners can archive Admin accounts';
  END IF;

  UPDATE public.profiles
  SET is_active = false,
      team_id = NULL,
      updated_at = now()
  WHERE id = _user_id;
END $$;

REVOKE ALL ON FUNCTION public.archive_agent(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.archive_agent(uuid) TO authenticated, service_role;

-- reactivate_agent v2: hr joins (identical to 20260715042655 otherwise).
CREATE OR REPLACE FUNCTION public.reactivate_agent(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (
    public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'captain'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
  ) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  UPDATE public.profiles
  SET is_active = true, updated_at = now()
  WHERE id = _user_id;
END;
$$;

REVOKE ALL ON FUNCTION public.reactivate_agent(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reactivate_agent(uuid) TO authenticated, service_role;

-- ── 5) Employment record ─────────────────────────────────────────────────────

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS hire_date date;

CREATE TABLE IF NOT EXISTS public.employment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,          -- no FK on purpose: the trail survives a hard delete
  event text NOT NULL CHECK (event IN (
    'hired', 'role_granted', 'role_revoked',
    'archived', 'reactivated', 'terminated', 'note'
  )),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,  -- e.g. {"role":"canvasser"}
  reason text CHECK (char_length(reason) <= 500),
  rehire_eligible boolean,
  actor_id uuid,                  -- NULL = system (cron sweep, service role)
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS employment_events_user_idx
  ON public.employment_events (user_id, created_at DESC);

GRANT SELECT ON public.employment_events TO authenticated;
GRANT ALL ON public.employment_events TO service_role;
ALTER TABLE public.employment_events ENABLE ROW LEVEL SECURITY;

-- Reads: the people admins. Writes: triggers/definer fns only (no policy).
DROP POLICY IF EXISTS "employment events read" ON public.employment_events;
CREATE POLICY "employment events read"
  ON public.employment_events FOR SELECT TO authenticated
  USING (
    public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
  );

-- is_active flips → archived / reactivated / terminated. offboard_person
-- plants app.offboard_reason/_rehire (txn-local), turning the generic
-- 'archived' into a 'terminated' with the reason — ONE write path, every
-- caller (Remove button, deleteProfile's archive branch, the nightly sweep)
-- leaves a trail.
CREATE OR REPLACE FUNCTION public.log_employment_activity()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _reason text := NULLIF(current_setting('app.offboard_reason', true), '');
  _rehire text := NULLIF(current_setting('app.offboard_rehire', true), '');
BEGIN
  IF COALESCE(OLD.is_active, true) AND NOT COALESCE(NEW.is_active, true) THEN
    INSERT INTO public.employment_events (user_id, event, reason, rehire_eligible, actor_id)
    VALUES (
      NEW.id,
      CASE WHEN _reason IS NOT NULL THEN 'terminated' ELSE 'archived' END,
      _reason,
      CASE WHEN _rehire IS NULL THEN NULL ELSE _rehire = 'true' END,
      auth.uid()
    );
  ELSIF NOT COALESCE(OLD.is_active, true) AND COALESCE(NEW.is_active, true) THEN
    INSERT INTO public.employment_events (user_id, event, actor_id)
    VALUES (NEW.id, 'reactivated', auth.uid());
  END IF;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS profiles_employment_activity ON public.profiles;
CREATE TRIGGER profiles_employment_activity
  AFTER UPDATE OF is_active ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.log_employment_activity();

-- Role grants/revocations → the trail (set_user_role's delete+insert swap
-- shows as revoke + grant, which reads naturally on the timeline).
CREATE OR REPLACE FUNCTION public.log_role_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.employment_events (user_id, event, detail, actor_id)
    VALUES (NEW.user_id, 'role_granted', jsonb_build_object('role', NEW.role::text), auth.uid());
    RETURN NEW;
  ELSE
    INSERT INTO public.employment_events (user_id, event, detail, actor_id)
    VALUES (OLD.user_id, 'role_revoked', jsonb_build_object('role', OLD.role::text), auth.uid());
    RETURN OLD;
  END IF;
END $$;

DROP TRIGGER IF EXISTS user_roles_employment_log ON public.user_roles;
CREATE TRIGGER user_roles_employment_log
  AFTER INSERT OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.log_role_event();

-- One-tap offboarding: reason + rehire flag in; archive + 'terminated' out.
CREATE OR REPLACE FUNCTION public.offboard_person(
  _user_id uuid, _reason text, _rehire_eligible boolean DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _caller uuid := auth.uid();
  _caller_is_owner boolean;
BEGIN
  IF _caller IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF _reason IS NULL OR btrim(_reason) = '' THEN
    RAISE EXCEPTION 'Offboarding needs a reason — it goes on the record';
  END IF;

  _caller_is_owner := public.has_role(_caller, 'owner'::app_role);
  IF NOT (
    _caller_is_owner
    OR public.has_role(_caller, 'office_staff'::app_role)
    OR public.has_role(_caller, 'hr'::app_role)
  ) THEN
    RAISE EXCEPTION 'Only Owners, Managers, or HR can offboard';
  END IF;
  IF public.has_role(_user_id, 'owner'::app_role) THEN
    RAISE EXCEPTION 'Owner accounts cannot be offboarded';
  END IF;
  IF NOT _caller_is_owner AND public.is_privileged_account(_user_id) THEN
    RAISE EXCEPTION 'Only Owners can offboard Admin accounts';
  END IF;

  -- Txn-local flags the is_active trigger reads: the flip below logs ONE
  -- 'terminated' event carrying the reason.
  PERFORM set_config('app.offboard_reason', btrim(_reason), true);
  PERFORM set_config('app.offboard_rehire',
                     CASE WHEN _rehire_eligible IS NULL THEN ''
                          ELSE _rehire_eligible::text END, true);

  UPDATE public.profiles
  SET is_active = false,
      team_id = NULL,
      updated_at = now()
  WHERE id = _user_id
    AND COALESCE(is_active, true);

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Already archived — reactivate first to offboard with a reason';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.offboard_person(uuid, text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.offboard_person(uuid, text, boolean) TO authenticated, service_role;

-- Hire date without widening profiles UPDATE: a definer setter for the
-- people admins.
CREATE OR REPLACE FUNCTION public.set_hire_date(_user_id uuid, _hire_date date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (
    public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
  ) THEN
    RAISE EXCEPTION 'Only Owners, Managers, or HR can set hire dates';
  END IF;

  UPDATE public.profiles
  SET hire_date = _hire_date, updated_at = now()
  WHERE id = _user_id;
END $$;

REVOKE ALL ON FUNCTION public.set_hire_date(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_hire_date(uuid, date) TO authenticated, service_role;
