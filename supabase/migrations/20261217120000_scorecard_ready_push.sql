-- "Your rep's 1-on-1 half is in" push to the van's mentor (owner ask
-- 2026-12-17). When a CD Rep signs their half of the weekly scorecard
-- (cd_scorecards.rep_signed_at lands), every active captain on the rep's van
-- gets a Web Push pointing at the rep's profile, where the card sits on top.
--
-- Delivery reuses the ALREADY-DEPLOYED notify-money edge function — it
-- delivers one {user_id, title, body, url, tag} to one user's devices and
-- knows nothing about kinds — so this ships with no edge deploy. Dedupe is a
-- dedicated log (NOT money_push_log: rows there count against the arcade
-- pushes' per-person daily cap, and a mentor's operational pings must never
-- eat a knocker's nudges, nor be silenced by the arcade feed_push flag —
-- day-off precedent: workflow pushes have no arcade gate).

CREATE EXTENSION IF NOT EXISTS pg_net;

-- Exactly-once per (mentor, rep, week): a re-sign edits the card but does
-- not ping again.
CREATE TABLE IF NOT EXISTS public.scorecard_push_log (
  mentor_id uuid NOT NULL,
  canvasser_id uuid NOT NULL,
  week_start date NOT NULL,
  pushed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mentor_id, canvasser_id, week_start)
);
ALTER TABLE public.scorecard_push_log ENABLE ROW LEVEL SECURITY; -- definer only

CREATE OR REPLACE FUNCTION public.notify_scorecard_rep_signed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _secret text;
  _team uuid;
  _name text;
  _mentor record;
BEGIN
  -- Only the moment the rep's signature FIRST lands on this week's card.
  IF NEW.rep_signed_at IS NULL THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.rep_signed_at IS NOT NULL THEN RETURN NEW; END IF;
  -- Mentor already signed (manager back-fill of a closed week): nothing owed.
  IF NEW.mentor_signed_at IS NOT NULL THEN RETURN NEW; END IF;

  BEGIN
    SELECT team_id, display_name INTO _team, _name
    FROM public.profiles WHERE id = NEW.canvasser_id;
    IF _team IS NULL THEN RETURN NEW; END IF;

    SELECT decrypted_secret INTO _secret
    FROM vault.decrypted_secrets WHERE name = 'notify_secret' LIMIT 1;
    IF _secret IS NULL OR _secret = '' THEN RETURN NEW; END IF;

    -- Every active captain on the rep's van, never the rep themself.
    FOR _mentor IN
      SELECT p.id
      FROM public.profiles p
      JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'captain'
      WHERE p.team_id = _team
        AND COALESCE(p.is_active, true)
        AND p.id <> NEW.canvasser_id
    LOOP
      INSERT INTO public.scorecard_push_log (mentor_id, canvasser_id, week_start)
      VALUES (_mentor.id, NEW.canvasser_id, NEW.week_start)
      ON CONFLICT DO NOTHING;
      IF NOT FOUND THEN CONTINUE; END IF;

      PERFORM net.http_post(
        url := 'https://xogitpqeuwalerxygvjw.supabase.co/functions/v1/notify-money',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'x-notify-secret', _secret
        ),
        body := jsonb_build_object(
          'user_id', _mentor.id,
          'title', '📋 ' || COALESCE(_name, 'Your CD Rep') || '''s 1-on-1 half is in',
          'body', 'Their card for the week of ' ||
                  to_char(NEW.week_start, 'FMMon FMDD') ||
                  ' is ready — sit down together and sign it off.',
          'url', '/canvassers/' || NEW.canvasser_id,
          'tag', 'scorecard-' || NEW.canvasser_id || '-' || NEW.week_start
        )
      );
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    NULL; -- a notification must NEVER break the rep's save
  END;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS cd_scorecards_rep_signed_notify ON public.cd_scorecards;
CREATE TRIGGER cd_scorecards_rep_signed_notify
  AFTER INSERT OR UPDATE OF rep_signed_at ON public.cd_scorecards
  FOR EACH ROW EXECUTE FUNCTION public.notify_scorecard_rep_signed();
