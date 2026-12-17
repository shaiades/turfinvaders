-- Role-cards cleanup for the money pushes (owner audit 2026-12-15).
-- The 20261029120000_money_game.sql pushes still spoke the LEGACY plan:
--   · volume_near chased the $100K/$1,500 monthly chest — retired with the
--     role-cards plan (weeks from 2026-12-07); November's payout was the last.
--   · tier_near fired at 2 and 6 points for "$30/hr" and "$35/hr" — the old
--     3/7 tiers. Role cards pay $28/hr from 4 points and $35/hr from 8
--     (commission steps 1% → 2% at 4), so the one-sit-away moments are 3 and 7.
--   · tier_near also skipped rate-locked ranks (Jr./Sr. Diamond, Captain) —
--     the rank ladder no longer touches pay, so the gate goes.
-- Everything else (money_push itself, lead_sold / lead_confirmed,
-- passed_today, the triggers) is unchanged and re-stated verbatim.

-- ── leads: confirmed / sold (volume_near removed) ────────────────────────────
CREATE OR REPLACE FUNCTION public.money_push_on_lead()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _sold boolean;
  _confirmed boolean;
BEGIN
  IF NEW.canvasser_id IS NULL THEN RETURN NEW; END IF;
  IF public.is_pseudo_source_name(
       (SELECT display_name FROM public.profiles WHERE id = NEW.canvasser_id)) THEN
    RETURN NEW; -- channel credit, not a person
  END IF;

  _sold := NEW.status = 'confirmed' AND COALESCE(NEW.is_sale, false)
    AND COALESCE(NEW.sale_amount, 0) > 0
    AND (TG_OP = 'INSERT'
         OR OLD.status IS DISTINCT FROM 'confirmed'
         OR COALESCE(OLD.is_sale, false) IS DISTINCT FROM true
         OR COALESCE(OLD.sale_amount, 0) <= 0);
  _confirmed := NOT _sold AND NEW.status = 'confirmed'
    AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'confirmed');

  IF _sold THEN
    PERFORM public.money_push(
      NEW.canvasser_id, 'lead_sold', COALESCE(NEW.monday_item_id, NEW.id::text),
      '💰 YOUR lead just SOLD',
      '$' || to_char(COALESCE(NEW.sale_amount, 0), 'FM999,999,999') ||
        ' on the board — commission is coming.',
      '/leaderboard'
    );
    -- volume_near ($100K chest chase) retired here: the role-cards plan has
    -- no monthly volume bonus.
  ELSIF _confirmed THEN
    PERFORM public.money_push(
      NEW.canvasser_id, 'lead_confirmed', NEW.id::text,
      '✅ Lead confirmed',
      'The office locked it in — it counts. Next door.',
      '/field'
    );
  END IF;
  RETURN NEW;
END $$;

-- ── daily_logs: tier-near (role-card tiers) + passed-on-Today ────────────────
CREATE OR REPLACE FUNCTION public.money_push_on_log()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  _today date := (now() AT TIME ZONE 'America/Los_Angeles')::date;
  _week_start date := date_trunc('week', (now() AT TIME ZONE 'America/Los_Angeles'))::date;
  _old_sits int := COALESCE(CASE WHEN TG_OP = 'UPDATE' THEN OLD.demos_sits ELSE 0 END, 0);
  _old_leads int := COALESCE(CASE WHEN TG_OP = 'UPDATE' THEN OLD.leads_called_in ELSE 0 END, 0);
  _pts int;
  _n int;
  _name text;
  _rival record;
BEGIN
  IF NEW.canvasser_id IS NULL THEN RETURN NEW; END IF;

  -- One sit from the next hourly tier (role cards: $28/hr + 2% commission at
  -- 4 weekly points, $35/hr at 8; a sit is exactly one point). The old
  -- rank-lock gate is gone with the ladder.
  IF COALESCE(NEW.demos_sits, 0) > _old_sits THEN
    SELECT COALESCE(sum(demos_sits + sales), 0) INTO _pts
    FROM public.daily_logs
    WHERE canvasser_id = NEW.canvasser_id
      AND log_date >= _week_start AND log_date < _week_start + 7;
    IF _pts = 3 THEN
      PERFORM public.money_push(
        NEW.canvasser_id, 'tier_near', _week_start::text || '-28',
        '⚡ ONE sit from $28/hr',
        'One more sit this week bumps every clocked hour to $28 — and 2% commission.',
        '/field');
    ELSIF _pts = 7 THEN
      PERFORM public.money_push(
        NEW.canvasser_id, 'tier_near', _week_start::text || '-35',
        '⚡ ONE sit from $35/hr',
        'One more sit this week bumps every clocked hour to $35.',
        '/field');
    END IF;
  END IF;

  -- Passed on Today: your rival just matched-and-passed your lead count.
  -- Everyone sitting exactly one lead behind the new total (and on the
  -- board) hears about it — once per day each.
  IF COALESCE(NEW.leads_called_in, 0) > _old_leads AND NEW.log_date = _today THEN
    SELECT COALESCE(sum(leads_called_in), 0) INTO _n
    FROM public.daily_logs
    WHERE canvasser_id = NEW.canvasser_id AND log_date = _today;
    IF _n >= 2 THEN
      SELECT display_name INTO _name FROM public.profiles WHERE id = NEW.canvasser_id;
      FOR _rival IN
        SELECT canvasser_id
        FROM public.daily_logs
        WHERE log_date = _today AND canvasser_id <> NEW.canvasser_id
        GROUP BY canvasser_id
        HAVING COALESCE(sum(leads_called_in), 0) = _n - 1
        LIMIT 12
      LOOP
        PERFORM public.money_push(
          _rival.canvasser_id, 'passed_today', _today::text,
          '😤 You just got passed on Today',
          COALESCE(_name, 'Someone') || ' hit ' || _n || ' leads. Take it back.',
          '/leaderboard');
      END LOOP;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Triggers already point at these function names — no re-create needed.
