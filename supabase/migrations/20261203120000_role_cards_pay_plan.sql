-- Role-cards pay plan (owner decisions 2026-12-02, effective Mon 2026-12-07):
--   · CDR hourly tiers move to the role-card plan: $18 at 0–3 weekly points,
--     $28 at 4–7, $35 at 8+ (was $18/<3, $30/3+, $35/7+).
--   · Commission: 1% at 0–3 points, 2% at 4+ (was 2% only at 7+).
--   · ALL bonuses are gone: sit bonus ($50/$75 from the 4th sit), Monster
--     ($500 at 10+ points), and the monthly $100K Boss volume bonus
--     (November 2026 is the LAST bonus month — its bonus, payable in
--     December, still pays; December earns none).
--   · The rank ladder no longer touches pay: no Diamond/Captain rate lock,
--     no elevated sit bonus, and the weekly-pay-lock-refresh cron stops.
--     Rank columns stay in place (inert, historical); only role cards rank
--     people now.
--
-- The cutover is IN THE MATH, not the deploy: weeks starting before
-- 2026-12-07 (and months before December) still compute under the old plan,
-- so historical recalculation and the 12/01–12/07 run are unchanged no
-- matter when this applies.
--
-- calc_weekly_paycheck v11 → v12 (always re-emitted in full). TS mirror:
-- src/lib/pay.ts — changed in the same commit, verify:canvasser-pay asserts
-- parity. Apply by hand from the MAIN checkout (worktrees are unlinked):
--   supabase db query --linked --file supabase/migrations/20261203120000_role_cards_pay_plan.sql
-- NEVER `db push` (remote migration history is empty).

-- ── 1) calc_weekly_paycheck v12: role-cards plan from 2026-12-07 ────────────

DROP FUNCTION IF EXISTS public.calc_weekly_paycheck(uuid, date);

CREATE FUNCTION public.calc_weekly_paycheck(_canvasser_id uuid, _week_start date)
 RETURNS TABLE(
   week_start date, week_end date,
   sits integer, points integer, sales integer, sale_price_total numeric,
   hours numeric, reg_hours numeric, ot_hours numeric, dt_hours numeric,
   hourly_rate numeric, regular_rate numeric,
   base_pay numeric, ot_premium_pay numeric,
   meal_premium_count integer, meal_premium_pay numeric,
   rest_premium_count integer, rest_premium_pay numeric,
   sick_hours numeric, sick_pay numeric,
   commission_rate numeric, commission numeric,
   sit_bonus numeric, monster_bonus numeric,
   total_pay numeric, rank text, exceptions jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  -- Workweek: Monday through Sunday, LA time — 7 consecutive days, as CA
  -- overtime law requires. (Sundays are unscheduled but PAID when worked;
  -- they surface in exceptions for run review.)
  _week_end date := _week_start + 6;
  -- Role-cards pay plan applies to workweeks starting on/after this Monday.
  _role_cards boolean := _week_start >= DATE '2026-12-07';
  _sits int := 0; _points int := 0; _sales int := 0;
  _sale_total numeric := 0;
  _rate numeric := 18.00; _comm_rate numeric := 0.01;
  _sit_bonus numeric := 0; _monster numeric := 0;
  _commission numeric := 0;
  _rank text; _sit_bonus_per numeric := 50;
  _pay_lock text := 'active';
  -- hours buckets
  _hours numeric := 0; _reg numeric := 0; _ot numeric := 0; _dt numeric := 0;
  _days_worked int := 0;
  _d record;
  _day_reg numeric; _day_ot numeric; _day_dt numeric;
  _is_7th boolean;
  -- money
  _base numeric := 0; _ot_prem numeric := 0;
  _flat_bonus numeric := 0; _reg_rate numeric := 0;
  _meal_days int := 0; _meal_prem numeric := 0;
  _rest_days int := 0; _rest_prem numeric := 0;
  _sick_hours numeric := 0; _sick_pay numeric := 0; _sick_days int := 0;
  -- exceptions
  _sunday_hours numeric := 0; _auto_closed int := 0; _needs_corr int := 0;
  _meal_pending int := 0; _meal_unrecorded int := 0;
  _second_meal_missed int := 0; _rest_pending int := 0;
  -- San Diego city minimum wage, 2026 (indexed annually — re-verify each Jan).
  _min_wage numeric := 17.75;
BEGIN
  IF NOT (
    auth.uid() IS NULL
    OR auth.uid() = _canvasser_id
    OR public.has_role(auth.uid(), 'owner'::app_role)
    OR public.has_role(auth.uid(), 'office_staff'::app_role)
    OR public.has_role(auth.uid(), 'hr'::app_role)
    OR (
      public.has_role(auth.uid(), 'captain'::app_role)
      AND public.my_team_id(_canvasser_id) = public.my_team_id(auth.uid())
    )
  ) THEN
    RAISE EXCEPTION 'not authorized';
  END IF;

  SELECT COALESCE(SUM(dl.demos_sits),0), COALESCE(SUM(dl.demos_sits+dl.sales),0), COALESCE(SUM(dl.sales),0)
    INTO _sits,_points,_sales
  FROM public.daily_logs dl
  WHERE dl.canvasser_id=_canvasser_id AND dl.log_date BETWEEN _week_start AND _week_end;

  -- WCC-cancelled sales pay nothing (owner, 2026-09-12): the
  -- sale_cancelled_at stamp (mirror_wcc_cancel_to_leads, PRs #203/#204)
  -- excludes the sale from commission. Cross-week: a sale paid in an
  -- already-APPROVED run is recovered by create_payroll_run's clawback
  -- pass, never by rewriting history.
  SELECT COALESCE(SUM(l.sale_amount),0) INTO _sale_total
  FROM public.leads l
  WHERE l.canvasser_id=_canvasser_id AND l.status='confirmed'
    AND l.sale_cancelled_at IS NULL
    AND (COALESCE(l.reviewed_at,l.created_at) AT TIME ZONE 'America/Los_Angeles')::date BETWEEN _week_start AND _week_end;

  -- Daily hours → CA overtime buckets. Straight-time-hours per day feed
  -- daily 8/12 splits; the 7th-consecutive-day rule applies when all seven
  -- days of the workweek were worked; weekly >40 catches the remainder.
  SELECT COUNT(*) INTO _days_worked FROM (
    SELECT te.log_date FROM public.time_entries te
    WHERE te.user_id = _canvasser_id
      AND te.log_date BETWEEN _week_start AND _week_end
      AND te.clock_out IS NOT NULL AND te.voided_at IS NULL
      AND te.billable_hours > 0
    GROUP BY te.log_date) dw;

  FOR _d IN
    SELECT te.log_date, SUM(te.billable_hours) AS day_hours
    FROM public.time_entries te
    WHERE te.user_id = _canvasser_id
      AND te.log_date BETWEEN _week_start AND _week_end
      AND te.clock_out IS NOT NULL AND te.voided_at IS NULL
    GROUP BY te.log_date
  LOOP
    _is_7th := (_days_worked = 7 AND _d.log_date = _week_end);
    IF _is_7th THEN
      -- 7th consecutive day: first 8 hours at 1.5x, beyond 8 at 2x.
      _day_reg := 0;
      _day_ot  := LEAST(_d.day_hours, 8);
      _day_dt  := GREATEST(_d.day_hours - 8, 0);
    ELSE
      _day_reg := LEAST(_d.day_hours, 8);
      _day_ot  := LEAST(GREATEST(_d.day_hours - 8, 0), 4);
      _day_dt  := GREATEST(_d.day_hours - 12, 0);
    END IF;
    _reg := _reg + _day_reg; _ot := _ot + _day_ot; _dt := _dt + _day_dt;
    IF EXTRACT(ISODOW FROM _d.log_date)::int = 7 THEN
      _sunday_hours := _sunday_hours + _d.day_hours;
    END IF;
  END LOOP;

  -- Weekly overtime: straight-time hours beyond 40 shift to 1.5x (hours
  -- already premium under the daily rules don't count twice).
  IF _reg > 40 THEN
    _ot := _ot + (_reg - 40);
    _reg := 40;
  END IF;
  _hours := _reg + _ot + _dt;

  -- Meal premiums: ONE premium hour per day with ANY meal violation —
  -- first meal missed/late OR second meal (>10h day, LC 512) missed/late
  -- (LC 226.7 caps it at one meal premium per day; Donohue). 'pending' /
  -- 'unrecorded' first-meal days pay no premium yet — they are run-review
  -- exceptions to resolve first.
  SELECT COUNT(*) INTO _meal_days FROM (
    SELECT te.log_date FROM public.time_entries te
    WHERE te.user_id = _canvasser_id
      AND te.log_date BETWEEN _week_start AND _week_end
      AND te.clock_out IS NOT NULL AND te.voided_at IS NULL
      AND (te.meal_status IN ('missed', 'taken_late')
        OR te.second_meal_status IN ('missed', 'taken_late'))
    GROUP BY te.log_date) md;

  -- Rest premiums (LC 226.7): ONE premium hour per day the worker attested
  -- a missed rest break — separate from and additive to the meal premium
  -- (a day can owe one of each). 'pending' rest days pay no premium; they
  -- surface as run-review chips but never block approval.
  SELECT COUNT(*) INTO _rest_days FROM (
    SELECT te.log_date FROM public.time_entries te
    WHERE te.user_id = _canvasser_id
      AND te.log_date BETWEEN _week_start AND _week_end
      AND te.clock_out IS NOT NULL AND te.voided_at IS NULL
      AND te.rest_break_status = 'missed'
    GROUP BY te.log_date) rd;

  -- Paid sick leave (LC 245.5): approved sick days with paid_hours stamped
  -- at approval (balance/caps applied there). Sick hours are not hours
  -- worked — no overtime, no accrual on them.
  SELECT COALESCE(SUM(r.paid_hours), 0), COUNT(*) INTO _sick_hours, _sick_days
  FROM public.day_off_requests r
  WHERE r.user_id = _canvasser_id
    AND r.absence_date BETWEEN _week_start AND _week_end
    AND r.kind = 'sick' AND r.status = 'approved'
    AND COALESCE(r.paid_hours, 0) > 0;

  SELECT COUNT(*) FILTER (WHERE te.entry_source = 'auto_closed'),
         COUNT(*) FILTER (WHERE te.needs_correction),
         COUNT(*) FILTER (WHERE te.meal_status = 'pending'),
         COUNT(*) FILTER (WHERE te.meal_status = 'unrecorded'),
         COUNT(*) FILTER (WHERE te.second_meal_status IN ('missed', 'taken_late')),
         COUNT(*) FILTER (WHERE te.rest_break_status = 'pending')
    INTO _auto_closed, _needs_corr, _meal_pending, _meal_unrecorded,
         _second_meal_missed, _rest_pending
  FROM public.time_entries te
  WHERE te.user_id = _canvasser_id
    AND te.log_date BETWEEN _week_start AND _week_end
    AND te.clock_out IS NOT NULL AND te.voided_at IS NULL;

  SELECT COALESCE(current_rank,'Jr. Silver'), COALESCE(pay_lock_status,'active')
    INTO _rank, _pay_lock
  FROM public.profiles WHERE id=_canvasser_id;

  IF _role_cards THEN
    -- Role-cards plan (2026-12-07+): $18 at 0–3, $28 at 4–7, $35 at 8+;
    -- commission 1% at 0–3, 2% at 4+. No bonuses, no rank lock — rank is
    -- returned for history but never touches pay.
    IF _points >= 8 THEN _rate := 35.00;
    ELSIF _points >= 4 THEN _rate := 28.00;
    ELSE _rate := 18.00; END IF;

    IF _points >= 4 THEN _comm_rate := 0.02; ELSE _comm_rate := 0.01; END IF;

    _sit_bonus := 0;
    _monster := 0;
  ELSE
    -- Legacy plan (weeks before 2026-12-07), unchanged from v11.
    IF _points >= 7 THEN _rate := 35.00;
    ELSIF _points >= 3 THEN _rate := 30.00;
    ELSE _rate := 18.00; END IF;

    IF _points >= 7 THEN _comm_rate := 0.02; ELSE _comm_rate := 0.01; END IF;

    IF _rank IN ('Jr. Diamond','Sr. Diamond','Captain') AND _pay_lock <> 'reverted' THEN
      _rate := 35.00; _comm_rate := 0.02;
    END IF;

    IF _rank IN ('Sr. Gold','Jr. Diamond','Sr. Diamond','Captain') THEN
      _sit_bonus_per := 75;
    END IF;

    _sit_bonus := GREATEST(_sits - 3, 0) * _sit_bonus_per;
    _monster := CASE WHEN _points >= 10 THEN 500 ELSE 0 END;
  END IF;

  _commission := _sale_total * _comm_rate;
  _flat_bonus := _sit_bonus + _monster;

  -- Straight time on ALL hours at the tier rate, then premiums on top:
  --   · hourly: +0.5x on OT hours, +1.0x on DT hours
  --   · flat-sum bonuses (legacy weeks only): per-hour value divides by
  --     NON-OT hours; premium is 1.5x / 2x that value per OT/DT hour
  --     (Alvarado)
  --   · commission (percentage of production): per-hour value divides by
  --     ALL hours; premium is +0.5x / +1.0x per OT/DT hour (DLSE 49.2.4)
  _base := _hours * _rate;
  _ot_prem := (0.5 * _rate * _ot) + (1.0 * _rate * _dt);
  IF _reg > 0 AND _flat_bonus > 0 THEN
    _ot_prem := _ot_prem + (_flat_bonus / _reg) * (1.5 * _ot + 2.0 * _dt);
  END IF;
  IF _hours > 0 AND _commission > 0 THEN
    _ot_prem := _ot_prem + (_commission / _hours) * (0.5 * _ot + 1.0 * _dt);
  END IF;

  -- Regular rate of compensation for meal AND rest premiums (Ferra v.
  -- Loews: includes nondiscretionary payments, same blend as overtime).
  _reg_rate := CASE WHEN _hours > 0
                    THEN (_base + _flat_bonus + _commission) / _hours
                    ELSE _rate END;
  _meal_prem := _meal_days * _reg_rate;
  _rest_prem := _rest_days * _reg_rate;

  -- Sick pay: LC 246(l) wants the regular rate of pay for the workweek —
  -- the same blend, floored at the tier hourly rate (an all-sick week has
  -- no blend to read).
  _sick_pay := _sick_hours * GREATEST(_reg_rate, _rate);

  week_start := _week_start; week_end := _week_end;
  sits := _sits; points := _points; sales := _sales;
  sale_price_total := _sale_total;
  hours := _hours; reg_hours := _reg; ot_hours := _ot; dt_hours := _dt;
  hourly_rate := _rate; regular_rate := ROUND(_reg_rate, 4);
  base_pay := ROUND(_base, 2); ot_premium_pay := ROUND(_ot_prem, 2);
  meal_premium_count := _meal_days; meal_premium_pay := ROUND(_meal_prem, 2);
  rest_premium_count := _rest_days; rest_premium_pay := ROUND(_rest_prem, 2);
  sick_hours := ROUND(_sick_hours, 2); sick_pay := ROUND(_sick_pay, 2);
  commission_rate := _comm_rate; commission := ROUND(_commission, 2);
  sit_bonus := _sit_bonus; monster_bonus := _monster;
  total_pay := ROUND(_base + _ot_prem + _meal_prem + _rest_prem + _sick_pay
                     + _commission + _sit_bonus + _monster, 2);
  rank := _rank;
  exceptions := jsonb_build_object(
    'sunday_hours', _sunday_hours,
    'auto_closed_entries', _auto_closed,
    'needs_correction', _needs_corr,
    'meal_pending', _meal_pending,
    'meal_unrecorded', _meal_unrecorded,
    'second_meal_missed', _second_meal_missed,
    'rest_pending', _rest_pending,
    'sick_days', _sick_days,
    'below_min_wage', (_rate < _min_wage)
  );
  RETURN NEXT;
END $function$;

REVOKE ALL ON FUNCTION public.calc_weekly_paycheck(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calc_weekly_paycheck(uuid, date) TO service_role;

-- ── 2) calc_monthly_paycheck: November 2026 is the last $100K Boss month ────

CREATE OR REPLACE FUNCTION public.calc_monthly_paycheck(
  _canvasser_id uuid,
  _month_start date
)
RETURNS TABLE(
  month_start date, month_end date,
  total_sits int, total_points int, total_sales int,
  sale_price_total numeric,
  weekly_pay_total numeric,
  volume_bonus numeric,
  volume_bonus_ot_true_up numeric,
  total_pay numeric
)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _month_end date := (date_trunc('month', _month_start) + interval '1 month - 1 day')::date;
  _weekly_total numeric := 0;
  _sale_total numeric := 0;
  _sits int := 0; _points int := 0; _sales int := 0;
  _volume numeric := 0;
  _true_up numeric := 0;
  _m_hours numeric := 0; _m_ot numeric := 0; _m_dt numeric := 0;
  _wk date;
  _row record;
BEGIN
  _wk := _month_start - ((EXTRACT(ISODOW FROM _month_start)::int - 1));
  WHILE _wk <= _month_end LOOP
    SELECT * INTO _row FROM public.calc_weekly_paycheck(_canvasser_id, _wk);
    IF _row.total_pay IS NOT NULL THEN
      _weekly_total := _weekly_total + _row.total_pay;
      _m_hours := _m_hours + COALESCE(_row.hours, 0);
      _m_ot := _m_ot + COALESCE(_row.ot_hours, 0);
      _m_dt := _m_dt + COALESCE(_row.dt_hours, 0);
    END IF;
    _wk := _wk + 7;
  END LOOP;

  SELECT
    COALESCE(SUM(dl.demos_sits), 0),
    COALESCE(SUM(dl.demos_sits + dl.sales), 0),
    COALESCE(SUM(dl.sales), 0)
  INTO _sits, _points, _sales
  FROM public.daily_logs dl
  WHERE dl.canvasser_id = _canvasser_id
    AND dl.log_date BETWEEN _month_start AND _month_end;

  -- Cancelled sales earn no volume bonus (same exclusion as the weekly
  -- commission — see calc_weekly_paycheck v7).
  SELECT COALESCE(SUM(l.sale_amount), 0)
  INTO _sale_total
  FROM public.leads l
  WHERE l.canvasser_id = _canvasser_id
    AND l.status = 'confirmed'
    AND l.sale_cancelled_at IS NULL
    AND (COALESCE(l.reviewed_at, l.created_at) AT TIME ZONE 'America/Los_Angeles')::date BETWEEN _month_start AND _month_end;

  -- All bonuses retired with the role-cards plan (owner, 2026-12-02):
  -- November 2026 is the last month that earns the $100K Boss; its bonus,
  -- payable in December, still pays. December 2026 onward earns none.
  IF _month_start < DATE '2026-12-01' THEN
    _volume := FLOOR(_sale_total / 100000.0) * 1500;
    IF _volume > 0 AND _m_hours > 0 THEN
      _true_up := ROUND((_volume / _m_hours) * (0.5 * _m_ot + 1.0 * _m_dt), 2);
    END IF;
  END IF;

  month_start := _month_start;
  month_end := _month_end;
  total_sits := _sits;
  total_points := _points;
  total_sales := _sales;
  sale_price_total := _sale_total;
  weekly_pay_total := _weekly_total;
  volume_bonus := _volume;
  volume_bonus_ot_true_up := _true_up;
  total_pay := _weekly_total + _volume + _true_up;
  RETURN NEXT;
END $$;

REVOKE ALL ON FUNCTION public.calc_monthly_paycheck(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.calc_monthly_paycheck(uuid, date) TO service_role;

-- ── 3) Rank ladder no longer touches pay: stop the pay-lock cron ────────────
-- refresh_canvasser_rank and the profiles rank/pay-lock columns stay in
-- place (historical, and still written harmlessly by live-dispatch sync),
-- but nothing reads them for money any more and the weekly lifecycle job
-- stops.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'weekly-pay-lock-refresh') THEN
    PERFORM cron.unschedule('weekly-pay-lock-refresh');
  END IF;
END $$;
