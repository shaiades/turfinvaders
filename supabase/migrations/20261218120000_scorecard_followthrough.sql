-- ═══════════════════════════════════════════════════════════════════════════
-- SCORECARD FOLLOW-THROUGH (owner audit 2026-12-18, Phase 0). Three holes in
-- the weekly 1-on-1 loop, closed:
--   1. The rep never hears back: when the mentor signs the card, push the rep
--      ("signed off — verdict Green"), deep-linking to Mission ▸ 1-on-1.
--   2. A Red verdict / "Take it to the manager" next step escalated to nobody:
--      push every active owner + Manager (office_staff), excluding the signer.
--   3. Nobody is reminded: Monday 9 AM PT, every active CD Rep on a van whose
--      current-week card is unsigned gets "fill in your half" (the 10 AM
--      meeting follows at 10 — the card is the sit-down's homework).
--
-- Delivery rides the ALREADY-DEPLOYED notify-money edge function (one
-- {user_id,title,body,url,tag} per call — scorecard_ready_push precedent), so
-- NO edge deploy. Dedupe is scorecard_signoff_push_log, keyed (kind, user_id,
-- canvasser_id, week_start): a re-sign or verdict flip-flop can never spam —
-- one push per kind per person per rep-week, ever.
--
-- Cron clone of 20260922230100_weekly_goal_push: ONE job, TWO DST-straddling
-- UTC slots ('0 16,17 * * 1' = 9:00 PDT / 9:00 PST), in-function LA-hour
-- guard lets exactly one through.
--
-- Idempotent — safe to re-paste.
-- Apply via: supabase db query --linked --file supabase/migrations/20261218120000_scorecard_followthrough.sql
-- ═══════════════════════════════════════════════════════════════════════════

CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;

CREATE TABLE IF NOT EXISTS public.scorecard_signoff_push_log (
  kind text NOT NULL CHECK (kind IN ('mentor_signed', 'escalation', 'reminder')),
  user_id uuid NOT NULL,
  canvasser_id uuid NOT NULL,
  week_start date NOT NULL,
  pushed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (kind, user_id, canvasser_id, week_start)
);
ALTER TABLE public.scorecard_signoff_push_log ENABLE ROW LEVEL SECURITY; -- definer only

-- ── 1 + 2) Mentor signs → tell the rep; Red / to-manager → tell the bosses ──
CREATE OR REPLACE FUNCTION public.notify_scorecard_mentor_signed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _secret text;
  _name text;
  _rep_active boolean;
  _admin record;
  _signed_now boolean;
  _was_escalatable boolean;
  _is_escalatable boolean;
  _flag text;
BEGIN
  IF NEW.mentor_signed_at IS NULL THEN RETURN NEW; END IF;

  _signed_now := TG_OP = 'INSERT' OR OLD.mentor_signed_at IS NULL;
  _is_escalatable := NEW.verdict = 'red' OR NEW.next_step = 'to_manager';
  _was_escalatable := TG_OP = 'UPDATE'
    AND OLD.mentor_signed_at IS NOT NULL
    AND (OLD.verdict = 'red' OR OLD.next_step = 'to_manager');

  IF NOT _signed_now AND NOT (_is_escalatable AND NOT _was_escalatable) THEN
    RETURN NEW;
  END IF;

  BEGIN
    SELECT decrypted_secret INTO _secret
    FROM vault.decrypted_secrets WHERE name = 'notify_secret' LIMIT 1;
    IF _secret IS NULL OR _secret = '' THEN RETURN NEW; END IF;

    SELECT display_name, COALESCE(is_active, true) INTO _name, _rep_active
    FROM public.profiles WHERE id = NEW.canvasser_id;

    -- The rep hears back the first time the signature lands.
    IF _signed_now AND COALESCE(_rep_active, false) THEN
      INSERT INTO public.scorecard_signoff_push_log (kind, user_id, canvasser_id, week_start)
      VALUES ('mentor_signed', NEW.canvasser_id, NEW.canvasser_id, NEW.week_start)
      ON CONFLICT DO NOTHING;
      IF FOUND THEN
        PERFORM net.http_post(
          url := 'https://xogitpqeuwalerxygvjw.supabase.co/functions/v1/notify-money',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-notify-secret', _secret
          ),
          body := jsonb_build_object(
            'user_id', NEW.canvasser_id,
            'title', '✍️ Your 1-on-1 is signed off',
            'body', 'Week of ' || to_char(NEW.week_start, 'FMMon FMDD') ||
                    CASE NEW.verdict
                      WHEN 'green'  THEN ' — verdict: Green. Keep it rolling.'
                      WHEN 'yellow' THEN ' — verdict: Yellow. You and your mentor have a fix.'
                      WHEN 'red'    THEN ' — verdict: Red. Your mentor is on it with you.'
                      ELSE ' is on record.'
                    END,
            'url', '/dashboard?tab=scorecard',
            'tag', 'scorecard-signed-' || NEW.canvasser_id || '-' || NEW.week_start
          )
        );
      END IF;
    END IF;

    -- Red / to-manager goes up the chain: every active owner + Manager,
    -- never the signer (they already know — they wrote it).
    IF _is_escalatable AND NOT _was_escalatable THEN
      _flag := CASE
        WHEN NEW.verdict = 'red' AND NEW.next_step = 'to_manager' THEN 'Red · take it to the manager'
        WHEN NEW.verdict = 'red' THEN 'Red week'
        ELSE 'Take it to the manager'
      END;
      FOR _admin IN
        SELECT DISTINCT p.id
        FROM public.profiles p
        JOIN public.user_roles ur ON ur.user_id = p.id
          AND ur.role IN ('owner'::app_role, 'office_staff'::app_role)
        WHERE COALESCE(p.is_active, true)
          AND p.id <> NEW.canvasser_id
          AND (NEW.mentor_id IS NULL OR p.id <> NEW.mentor_id)
      LOOP
        INSERT INTO public.scorecard_signoff_push_log (kind, user_id, canvasser_id, week_start)
        VALUES ('escalation', _admin.id, NEW.canvasser_id, NEW.week_start)
        ON CONFLICT DO NOTHING;
        IF NOT FOUND THEN CONTINUE; END IF;

        PERFORM net.http_post(
          url := 'https://xogitpqeuwalerxygvjw.supabase.co/functions/v1/notify-money',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'x-notify-secret', _secret
          ),
          body := jsonb_build_object(
            'user_id', _admin.id,
            'title', '🚨 1-on-1 flag: ' || COALESCE(_name, 'a CD Rep'),
            'body', 'Week of ' || to_char(NEW.week_start, 'FMMon FMDD') || ' — ' || _flag ||
                    '. Open their card and get in the fight.',
            'url', '/canvassers/' || NEW.canvasser_id,
            'tag', 'scorecard-escalate-' || NEW.canvasser_id || '-' || NEW.week_start
          )
        );
      END LOOP;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- a notification must NEVER break the mentor's save
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS cd_scorecards_mentor_signed_notify ON public.cd_scorecards;
CREATE TRIGGER cd_scorecards_mentor_signed_notify
  AFTER INSERT OR UPDATE ON public.cd_scorecards
  FOR EACH ROW EXECUTE FUNCTION public.notify_scorecard_mentor_signed();

-- ── 3) Monday 9 AM PT: unsigned-card reminder to every active CD Rep ────────
CREATE OR REPLACE FUNCTION public.send_scorecard_reminders()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _now_la timestamp;
  _today date;
  _secret text;
  _rep record;
BEGIN
  _now_la := now() AT TIME ZONE 'America/Los_Angeles';
  _today  := _now_la::date;

  -- Exactly one of the two Monday UTC slots is 9 AM in LA; manual SELECTs on
  -- other days stay honest too.
  IF extract(hour FROM _now_la) <> 9 THEN RETURN; END IF;
  IF extract(isodow FROM _today) <> 1 THEN RETURN; END IF;

  SELECT decrypted_secret INTO _secret
  FROM vault.decrypted_secrets WHERE name = 'notify_secret' LIMIT 1;
  IF _secret IS NULL OR _secret = '' THEN RETURN; END IF;

  FOR _rep IN
    SELECT p.id
    FROM public.profiles p
    JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'canvasser'::app_role
    WHERE COALESCE(p.is_active, true)
      AND p.is_placeholder IS NOT TRUE
      AND p.team_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.cd_scorecards c
        WHERE c.canvasser_id = p.id
          AND c.week_start = _today
          AND c.rep_signed_at IS NOT NULL
      )
  LOOP
    -- One reminder per rep per week, ever (idempotent under manual SELECTs).
    INSERT INTO public.scorecard_signoff_push_log (kind, user_id, canvasser_id, week_start)
    VALUES ('reminder', _rep.id, _rep.id, _today)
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
          'user_id', _rep.id,
          'title', '📋 New week — your 1-on-1 card is waiting',
          'body', 'Fill in your half before you sit down with your mentor. Two minutes, week on record.',
          'url', '/dashboard?tab=scorecard',
          'tag', 'scorecard-reminder-' || _today
        )
      );
    EXCEPTION WHEN OTHERS THEN
      NULL; -- one rep's push failure must not stop the loop
    END;
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.send_scorecard_reminders() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_scorecard_reminders() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'scorecard-reminder-push') THEN
    PERFORM cron.unschedule('scorecard-reminder-push');
  END IF;
  PERFORM cron.schedule(
    'scorecard-reminder-push',
    '0 16,17 * * 1',
    $CRON$ SELECT public.send_scorecard_reminders(); $CRON$
  );
END $$;
