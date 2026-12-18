-- ═══════════════════════════════════════════════════════════════════════════
-- HR-ONLY FLAG APPROVAL, ENFORCED IN SQL (owner decision 2026-12-18).
--
-- PR #467 moved the flagged-punch approval queue off the mentor Command view
-- so Zuleyma (HR) owns time-clock approval — but that was UI-only: the
-- approve_time_entry function (v3, 20261025130000) still carried a captain
-- arm, so a Mentor could approve their own van's flagged entries by calling
-- the RPC directly. The owner's call: enforce it in the database too.
--
-- approve_time_entry v4 — identical to v3 except the caller gate: the
-- captain path is gone; only the time-admin tier (Owner, Manager, HR —
-- is_time_admin) approves. Nothing else about the flow changes: the audit
-- row still reads 'approved in review queue', and no UI calls this as a
-- captain (the queue renders only on the unscoped HR/owner Timesheets
-- surface since #467).
--
-- Mentors keep every other crew time power unchanged: recording absences,
-- reviewing their van's day-off requests, and audited timesheet edits.
--
-- Idempotent — safe to re-paste.
-- Apply via: supabase db query --linked --file supabase/migrations/20261219150000_hr_only_flag_approval.sql
-- ═══════════════════════════════════════════════════════════════════════════

CREATE OR REPLACE FUNCTION public.approve_time_entry(_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _row record;
BEGIN
  SELECT user_id, needs_correction, voided_at INTO _row
  FROM public.time_entries WHERE id = _id;
  IF _row.user_id IS NULL THEN RAISE EXCEPTION 'time entry not found'; END IF;
  IF _row.voided_at IS NOT NULL THEN RAISE EXCEPTION 'entry is voided'; END IF;

  IF NOT public.is_time_admin(auth.uid()) THEN
    RAISE EXCEPTION 'flagged punches are approved by HR or a Manager';
  END IF;

  PERFORM set_config('app.edit_reason', 'approved in review queue', true);
  UPDATE public.time_entries
  SET needs_correction = false,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  WHERE id = _id;
END $$;

REVOKE ALL ON FUNCTION public.approve_time_entry(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.approve_time_entry(uuid) TO authenticated, service_role;
