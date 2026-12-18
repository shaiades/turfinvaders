-- ═══════════════════════════════════════════════════════════════════════════
-- ATTENDANCE ENGINE (owner audit 2026-12-18, Phase 2+3). "I want to have
-- attendance on here" — scored automatically from the time clock, with
-- mentor/HR corrections. Owner decision 2026-12-18: auto from the clock.
--
-- WHO IS SCORED: active CD Reps and Mentors on a van (user_roles canvasser or
-- captain, profiles.team_id set). Sales reps' schedule lives on the Monday
-- attendance boards (Respawn writes it) and office staff were not opted in —
-- both out of scope here. Confirmers (desk) are skipped even if seated on a
-- van row.
--
-- THE RULEBOOK (field standard, role cards: shifts Mon–Sat, 10 AM meeting):
--   scheduled day  = Monday–Saturday, America/Los_Angeles
--   excused        = an APPROVED day_off_requests row for that LA day
--   present        = first clock-in at or before 10:15 AM LA (10:00 + 15 grace)
--   late           = first clock-in after 10:15 (minutes_late from 10:00)
--   absent         = scheduled, not excused, no punch at all
-- Sundays get no row. Constants (10:00 start, 15-min grace) live here on
-- purpose — one place to change, and corrections go through overrides.
--
-- HOW ROWS ARE WRITTEN (all SECURITY DEFINER; the table takes no direct writes):
--   • on every clock-in            → that person's day is re-scored instantly
--   • on a day-off approval        → that day flips to excused
--   • nightly 9 PM PT cron         → scores today for everyone (catches
--     absences — nobody punched, so no trigger ever fired) + re-scores
--     yesterday (late approvals/edits)
--   • set_attendance_override()    → mentor (own van) or time admin
--     (owner/Manager/HR) pins a status with a reason; auto never overwrites
--     an override; passing NULL status reverts to auto.
--
-- ALERTS: nightly scorer pushes the van's Mentor(s) + HR + Managers when
-- someone hits 2 unexcused no-shows in a row or 3 lates in a row
-- (attendance_alert_log dedupes — one push per person per day). Delivery =
-- deployed notify-money edge fn (scorecard_followthrough precedent): NO edge
-- deploy needed.
--
-- Cron clone of 20260922230100_weekly_goal_push: one job, two DST-straddling
-- UTC slots ('0 4,5 * * *' = 9 PM PDT / 9 PM PST), in-function LA-hour guard.
--
-- Idempotent — safe to re-paste.
-- Apply via: supabase db query --linked --file supabase/migrations/20261219130000_attendance_engine.sql
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- ── 1) The record ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.attendance_days (
  user_id uuid NOT NULL,
  day date NOT NULL,                          -- LA calendar day
  status text NOT NULL CHECK (status IN ('present','late','absent','excused')),
  minutes_late integer NOT NULL DEFAULT 0,
  first_in timestamptz,                       -- evidence: the punch that scored it
  source text NOT NULL DEFAULT 'auto' CHECK (source IN ('auto','override')),
  override_reason text CHECK (override_reason IS NULL OR char_length(override_reason) <= 300),
  override_by uuid,
  computed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day)
);

CREATE INDEX IF NOT EXISTS attendance_days_day_idx ON public.attendance_days(day);

ALTER TABLE public.attendance_days ENABLE ROW LEVEL SECURITY;

-- Reads: yourself; owner/Manager/HR company-wide; Mentor their own van.
DROP POLICY IF EXISTS "Attendance readable" ON public.attendance_days;
CREATE POLICY "Attendance readable" ON public.attendance_days
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR public.is_time_admin(auth.uid())
    OR (
      public.has_role(auth.uid(), 'captain'::app_role)
      AND public.my_team_id(auth.uid()) IS NOT NULL
      AND public.my_team_id(user_id) = public.my_team_id(auth.uid())
    )
  );
-- No INSERT/UPDATE/DELETE policies: definer functions only.

CREATE TABLE IF NOT EXISTS public.attendance_alert_log (
  user_id uuid NOT NULL,
  day date NOT NULL,
  recipient_id uuid NOT NULL,
  pushed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, day, recipient_id)
);
ALTER TABLE public.attendance_alert_log ENABLE ROW LEVEL SECURITY; -- definer only

-- ── 2) Score one person's one day ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.score_attendance_day(_user_id uuid, _day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _first_in timestamptz;
  _first_in_la time;
  _status text;
  _late int := 0;
  _shift_start time := time '10:00';
  _grace_until time := time '10:15';
BEGIN
  -- Sundays are off for everyone in scope; the future is not scored (a
  -- day-off approval for next week fires the trigger — nothing to write yet,
  -- and any stale auto row from a mis-set clock goes away).
  IF EXTRACT(ISODOW FROM _day)::int = 7 THEN RETURN; END IF;
  IF _day > (now() AT TIME ZONE 'America/Los_Angeles')::date THEN
    DELETE FROM public.attendance_days
    WHERE user_id = _user_id AND day = _day AND source = 'auto';
    RETURN;
  END IF;

  -- Never run over a human correction.
  IF EXISTS (
    SELECT 1 FROM public.attendance_days
    WHERE user_id = _user_id AND day = _day AND source = 'override'
  ) THEN RETURN; END IF;

  -- Only active vanned CD Reps / Mentors are scored.
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id
      AND ur.role IN ('canvasser'::app_role, 'captain'::app_role)
    WHERE p.id = _user_id
      AND COALESCE(p.is_active, true)
      AND p.team_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles d
        WHERE d.user_id = p.id AND d.role = 'confirmer'::app_role
      )
  ) THEN
    -- Out of scope now: drop any stale auto row (e.g. archived mid-week).
    DELETE FROM public.attendance_days
    WHERE user_id = _user_id AND day = _day AND source = 'auto';
    RETURN;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.day_off_requests r
    WHERE r.user_id = _user_id AND r.absence_date = _day AND r.status = 'approved'
  ) THEN
    _status := 'excused';
  ELSE
    SELECT MIN(te.clock_in) INTO _first_in
    FROM public.time_entries te
    WHERE te.user_id = _user_id AND te.log_date = _day;

    IF _first_in IS NULL THEN
      _status := 'absent';
    ELSE
      _first_in_la := (_first_in AT TIME ZONE 'America/Los_Angeles')::time;
      IF _first_in_la <= _grace_until THEN
        _status := 'present';
      ELSE
        _status := 'late';
        _late := GREATEST(0, (EXTRACT(EPOCH FROM (_first_in_la - _shift_start)) / 60)::int);
      END IF;
    END IF;
  END IF;

  INSERT INTO public.attendance_days (user_id, day, status, minutes_late, first_in, source, computed_at)
  VALUES (_user_id, _day, _status, _late, _first_in, 'auto', now())
  ON CONFLICT (user_id, day) DO UPDATE
    SET status = EXCLUDED.status,
        minutes_late = EXCLUDED.minutes_late,
        first_in = EXCLUDED.first_in,
        computed_at = now(),
        override_reason = NULL,
        override_by = NULL
    WHERE public.attendance_days.source = 'auto';
END $$;

REVOKE ALL ON FUNCTION public.score_attendance_day(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.score_attendance_day(uuid, date) TO service_role;

-- ── 3) Instant re-score on a punch and on a day-off decision ────────────────
CREATE OR REPLACE FUNCTION public.attendance_on_punch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    PERFORM public.score_attendance_day(NEW.user_id, NEW.log_date);
  EXCEPTION WHEN OTHERS THEN
    NULL; -- attendance must never block a clock-in
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS attendance_on_punch ON public.time_entries;
CREATE TRIGGER attendance_on_punch
AFTER INSERT ON public.time_entries
FOR EACH ROW EXECUTE FUNCTION public.attendance_on_punch();

CREATE OR REPLACE FUNCTION public.attendance_on_day_off()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    -- Approval excuses the day; a cancel/deny re-scores it from the clock.
    -- Future days only matter once scored, and the upsert handles both.
    PERFORM public.score_attendance_day(NEW.user_id, NEW.absence_date);
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS attendance_on_day_off ON public.day_off_requests;
CREATE TRIGGER attendance_on_day_off
AFTER INSERT OR UPDATE OF status ON public.day_off_requests
FOR EACH ROW EXECUTE FUNCTION public.attendance_on_day_off();

-- ── 4) Nightly scorer + streak alerts ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.run_attendance_nightly()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _now_la timestamp := now() AT TIME ZONE 'America/Los_Angeles';
  _today date := _now_la::date;
  _secret text;
  _rep record;
  _recip record;
  _absent_streak int;
  _late_streak int;
  _title text;
  _body text;
  _name text;
BEGIN
  -- DST guard: two UTC slots fire; only the real 9 PM LA hour runs.
  IF EXTRACT(HOUR FROM _now_la)::int <> 21 THEN RETURN; END IF;
  IF EXTRACT(ISODOW FROM _today)::int = 7 THEN RETURN; END IF;

  -- Score today for everyone in scope (catches no-shows: no punch, no trigger),
  -- and re-score yesterday (late approvals / timesheet edits land after close).
  FOR _rep IN
    SELECT DISTINCT p.id
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id
      AND ur.role IN ('canvasser'::app_role, 'captain'::app_role)
    WHERE COALESCE(p.is_active, true)
      AND p.team_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.user_roles d
        WHERE d.user_id = p.id AND d.role = 'confirmer'::app_role
      )
  LOOP
    PERFORM public.score_attendance_day(_rep.id, _today);
    IF EXTRACT(ISODOW FROM (_today - 1))::int <> 7 THEN
      PERFORM public.score_attendance_day(_rep.id, _today - 1);
    END IF;
  END LOOP;

  -- Streak alerts: 2 no-shows in a row, or 3 lates in a row, ending today.
  SELECT decrypted_secret INTO _secret
  FROM vault.decrypted_secrets WHERE name = 'notify_secret' LIMIT 1;
  IF _secret IS NULL OR _secret = '' THEN RETURN; END IF;

  FOR _rep IN
    SELECT a.user_id, p.display_name, p.team_id
    FROM public.attendance_days a
    JOIN public.profiles p ON p.id = a.user_id
    WHERE a.day = _today AND a.status IN ('absent','late')
      AND COALESCE(p.is_active, true)
  LOOP
    -- Walk back over scheduled days (Sundays absent from the table by design).
    _absent_streak := 0; _late_streak := 0;
    FOR _recip IN
      SELECT status FROM public.attendance_days
      WHERE user_id = _rep.user_id AND day > _today - 14 AND day <= _today
      ORDER BY day DESC
    LOOP
      EXIT WHEN _recip.status NOT IN ('absent');
      _absent_streak := _absent_streak + 1;
    END LOOP;
    FOR _recip IN
      SELECT status FROM public.attendance_days
      WHERE user_id = _rep.user_id AND day > _today - 14 AND day <= _today
      ORDER BY day DESC
    LOOP
      EXIT WHEN _recip.status NOT IN ('late');
      _late_streak := _late_streak + 1;
    END LOOP;

    IF _absent_streak < 2 AND _late_streak < 3 THEN CONTINUE; END IF;

    _name := COALESCE(_rep.display_name, 'A rep');
    IF _absent_streak >= 2 THEN
      _title := '🚨 ' || _name || ': ' || _absent_streak || ' no-shows in a row';
      _body := 'No punch and no approved day off. Check in with them tonight.';
    ELSE
      _title := '⏰ ' || _name || ': late ' || _late_streak || ' days straight';
      _body := 'Clocking in after 10:15 three days running. Worth a word at the 10 AM.';
    END IF;

    -- Recipients: the van's Mentor(s) + every active Manager + HR.
    FOR _recip IN
      SELECT DISTINCT p.id
      FROM public.profiles p
      JOIN public.user_roles ur ON ur.user_id = p.id
      WHERE COALESCE(p.is_active, true)
        AND p.id <> _rep.user_id
        AND (
          ur.role IN ('owner'::app_role, 'office_staff'::app_role, 'hr'::app_role)
          OR (ur.role = 'captain'::app_role AND p.team_id = _rep.team_id)
        )
    LOOP
      INSERT INTO public.attendance_alert_log (user_id, day, recipient_id)
      VALUES (_rep.user_id, _today, _recip.id)
      ON CONFLICT DO NOTHING;
      IF NOT FOUND THEN CONTINUE; END IF;
      BEGIN
        PERFORM net.http_post(
          url := 'https://xogitpqeuwalerxygvjw.supabase.co/functions/v1/notify-money',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-notify-secret', _secret
          ),
          body := jsonb_build_object(
            'user_id', _recip.id,
            'title', _title,
            'body', _body,
            'url', '/canvassers/' || _rep.user_id,
            'tag', 'attendance-alert-' || _rep.user_id || '-' || _today
          )
        );
      EXCEPTION WHEN OTHERS THEN
        NULL;
      END;
    END LOOP;
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.run_attendance_nightly() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.run_attendance_nightly() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'attendance-nightly-score') THEN
    PERFORM cron.unschedule('attendance-nightly-score');
  END IF;
  PERFORM cron.schedule(
    'attendance-nightly-score',
    '0 4,5 * * *',
    $CRON$ SELECT public.run_attendance_nightly(); $CRON$
  );
END $$;

-- ── 5) Corrections: mentor own-van, time admin anyone ───────────────────────
CREATE OR REPLACE FUNCTION public.set_attendance_override(
  _user_id uuid,
  _day date,
  _status text,          -- present | late | absent | excused, or NULL = back to auto
  _reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _is_admin boolean := public.is_time_admin(auth.uid());
  _is_van_mentor boolean :=
    public.has_role(auth.uid(), 'captain'::app_role)
    AND public.my_team_id(auth.uid()) IS NOT NULL
    AND public.my_team_id(_user_id) = public.my_team_id(auth.uid());
BEGIN
  IF NOT (_is_admin OR _is_van_mentor) THEN
    RAISE EXCEPTION 'Only a Mentor (own van), Owner, Manager, or HR can correct attendance.';
  END IF;
  IF EXTRACT(ISODOW FROM _day)::int = 7 THEN
    RAISE EXCEPTION 'Sundays are not scheduled days.';
  END IF;
  IF _day > (now() AT TIME ZONE 'America/Los_Angeles')::date THEN
    RAISE EXCEPTION 'That day has not happened yet.';
  END IF;

  IF _status IS NULL THEN
    DELETE FROM public.attendance_days WHERE user_id = _user_id AND day = _day;
    PERFORM public.score_attendance_day(_user_id, _day);
    RETURN;
  END IF;

  IF _status NOT IN ('present','late','absent','excused') THEN
    RAISE EXCEPTION 'Unknown status %', _status;
  END IF;
  IF _reason IS NULL OR btrim(_reason) = '' THEN
    RAISE EXCEPTION 'A correction needs a reason.';
  END IF;

  INSERT INTO public.attendance_days
    (user_id, day, status, minutes_late, source, override_reason, override_by, computed_at)
  VALUES
    (_user_id, _day, _status, 0, 'override', btrim(_reason), auth.uid(), now())
  ON CONFLICT (user_id, day) DO UPDATE
    SET status = EXCLUDED.status,
        minutes_late = 0,
        source = 'override',
        override_reason = EXCLUDED.override_reason,
        override_by = EXCLUDED.override_by,
        computed_at = now();
END $$;

REVOKE ALL ON FUNCTION public.set_attendance_override(uuid, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_attendance_override(uuid, date, text, text) TO authenticated, service_role;

-- ── 6) Backfill: score the current week so the boards wake up populated ─────
DO $$
DECLARE
  _today date := (now() AT TIME ZONE 'America/Los_Angeles')::date;
  _monday date := _today - ((EXTRACT(ISODOW FROM _today)::int + 6) % 7);
  _d date;
  _rep record;
BEGIN
  _d := _monday;
  WHILE _d <= _today LOOP
    IF EXTRACT(ISODOW FROM _d)::int <> 7 THEN
      FOR _rep IN
        SELECT DISTINCT p.id
        FROM public.profiles p
        JOIN public.user_roles ur ON ur.user_id = p.id
          AND ur.role IN ('canvasser'::app_role, 'captain'::app_role)
        WHERE COALESCE(p.is_active, true)
          AND p.team_id IS NOT NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.user_roles x
            WHERE x.user_id = p.id AND x.role = 'confirmer'::app_role
          )
      LOOP
        PERFORM public.score_attendance_day(_rep.id, _d);
      END LOOP;
    END IF;
    _d := _d + 1;
  END LOOP;
END $$;
