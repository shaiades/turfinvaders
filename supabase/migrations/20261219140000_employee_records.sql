-- ═══════════════════════════════════════════════════════════════════════════
-- EMPLOYEE RECORDS (owner audit 2026-12-18, Phase 4). "Need this hub for
-- 1-1, coaching forms etc" — and the role cards' governor ladder references
-- Coach conversations, Comeback Plans and write-ups "with HR" that nothing in
-- the app backed. This is the paper trail:
--
--   write_up        formal — the role cards' "write-ups with HR"
--   comeback_plan   governor week 2: the plan to get back above the line
--   training_plan   skills plan (new rep, post-coaching)
--   recognition     the positive paper trail — promotions cite these
--   review          periodic review notes
--   note            anything else worth keeping on record
--
-- RULES:
--   • Records are IMMUTABLE once written (a paper trail you can edit is not
--     a paper trail). No UPDATE path except the subject's acknowledgment and
--     no DELETE except the owner.
--   • Who writes: owner / Manager / HR for anyone; a Mentor for their own
--     van (never themselves).
--   • Who reads: owner / Manager / HR everything; a Mentor their own van;
--     the subject their own rows where visible_to_subject (write-ups should
--     be seen — that's the point — but a manager-only note stays private).
--   • Acknowledgment: the subject taps "I've read this" once; the stamp is
--     definer-set and cannot be unset. A visible record pushes the subject.
--
-- Idempotent — safe to re-paste.
-- Apply via: supabase db query --linked --file supabase/migrations/20261219140000_employee_records.sql
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE TABLE IF NOT EXISTS public.employee_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN
    ('write_up','comeback_plan','training_plan','recognition','review','note')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
  body text CHECK (body IS NULL OR char_length(body) <= 4000),
  visible_to_subject boolean NOT NULL DEFAULT true,
  acknowledged_at timestamptz,
  created_by uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS employee_records_user_idx
  ON public.employee_records(user_id, created_at DESC);

ALTER TABLE public.employee_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Employee records readable" ON public.employee_records;
CREATE POLICY "Employee records readable" ON public.employee_records
  FOR SELECT TO authenticated
  USING (
    (user_id = auth.uid() AND visible_to_subject)
    OR public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
    OR (
      -- A Mentor reads their van's records, but a manager-only (hidden) note
      -- stays between its author and the office.
      public.has_role(auth.uid(), 'captain'::app_role)
      AND public.my_team_id(auth.uid()) IS NOT NULL
      AND public.my_team_id(user_id) = public.my_team_id(auth.uid())
      AND (visible_to_subject OR created_by = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Employee records writable" ON public.employee_records;
CREATE POLICY "Employee records writable" ON public.employee_records
  FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND acknowledged_at IS NULL
    AND user_id <> auth.uid()
    AND (
      public.has_role(auth.uid(), 'owner'::app_role)
      OR public.has_role(auth.uid(), 'office_staff'::app_role)
      OR public.has_role(auth.uid(), 'hr'::app_role)
      OR (
        public.has_role(auth.uid(), 'captain'::app_role)
        AND public.my_team_id(auth.uid()) IS NOT NULL
        AND public.my_team_id(user_id) = public.my_team_id(auth.uid())
      )
    )
  );

-- Immutable: no UPDATE policy (ack goes through the definer RPC below).
DROP POLICY IF EXISTS "Employee records owner delete" ON public.employee_records;
CREATE POLICY "Employee records owner delete" ON public.employee_records
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'owner'::app_role));

-- ── Acknowledgment: the subject, once, forward-only ─────────────────────────
CREATE OR REPLACE FUNCTION public.acknowledge_employee_record(_record_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.employee_records
  SET acknowledged_at = now()
  WHERE id = _record_id
    AND user_id = auth.uid()
    AND visible_to_subject
    AND acknowledged_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Nothing to acknowledge.';
  END IF;
END $$;

REVOKE ALL ON FUNCTION public.acknowledge_employee_record(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acknowledge_employee_record(uuid) TO authenticated, service_role;

-- ── Push: a visible record pings the subject to read + acknowledge ──────────
CREATE OR REPLACE FUNCTION public.notify_employee_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _secret text;
  _title text;
BEGIN
  IF NOT NEW.visible_to_subject THEN RETURN NEW; END IF;
  BEGIN
    SELECT decrypted_secret INTO _secret
    FROM vault.decrypted_secrets WHERE name = 'notify_secret' LIMIT 1;
    IF _secret IS NULL OR _secret = '' THEN RETURN NEW; END IF;

    _title := CASE NEW.type
      WHEN 'write_up'      THEN '📋 A write-up was added to your record'
      WHEN 'comeback_plan' THEN '🎯 Your Comeback Plan is ready'
      WHEN 'training_plan' THEN '📚 A training plan was set for you'
      WHEN 'recognition'   THEN '🏆 Recognition added to your record'
      WHEN 'review'        THEN '📝 A review was added to your record'
      ELSE '🗒️ A note was added to your record'
    END;

    PERFORM net.http_post(
      url := 'https://xogitpqeuwalerxygvjw.supabase.co/functions/v1/notify-money',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-notify-secret', _secret
      ),
      body := jsonb_build_object(
        'user_id', NEW.user_id,
        'title', _title,
        'body', NEW.title || ' — open it and tap "I''ve read this".',
        'url', '/dashboard?tab=scorecard',
        'tag', 'employee-record-' || NEW.id
      )
    );
  EXCEPTION WHEN OTHERS THEN
    NULL; -- a push failure must never block the record itself
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS notify_employee_record ON public.employee_records;
CREATE TRIGGER notify_employee_record
AFTER INSERT ON public.employee_records
FOR EACH ROW EXECUTE FUNCTION public.notify_employee_record();
