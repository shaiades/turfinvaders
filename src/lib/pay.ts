// DISPLAY-ONLY mirror of public.calc_weekly_paycheck.
//
// The authoritative pay engine lives in Postgres — latest definition:
// supabase/migrations/20261203120000_role_cards_pay_plan.sql (v12: the
// role-cards plan, owner decisions 2026-12-02). If the SQL changes, change
// this file in the same commit. These helpers are for dashboard hints and
// projections only; real paychecks must come from the calc_weekly_paycheck
// RPC (via getWeeklyPaycheck/getWeeklyPaychecks server fns).
//
// ROLE-CARDS PLAN (workweeks starting 2026-12-08, the only plan this mirror
// speaks): tiered hourly by weekly points — $18 at 0–3, $28 at 4–7, $35 at
// 8+ — plus commission on own confirmed sales, 1% at 0–3 points and 2% from
// 4. No sit bonus, no Monster bonus, no monthly $100K volume bonus, and the
// old rank ladder (Jr. Silver→Captain) no longer touches pay: role cards
// are the only progression. The SQL keeps the legacy math internally for
// weeks BEFORE the cutover (historical recalc stays byte-identical); those
// weeks' numbers come from the RPC rows, never from these constants.

/** First workweek (Mon, LA time) paid under the role-cards plan. Weeks
 *  before this pay the legacy plan inside the SQL engine. */
export const PAY_PLAN_CUTOVER = "2026-12-08";

/** Points: a pitch-miss sit = 1 pt, a sale = 2 pts (demos_sits includes sale rows). */
export const POINTS_TIER_MID = 4;
export const POINTS_TIER_TOP = 8;

/** Weekly points from daily_logs vectors. demos_sits already includes sale
 *  rows, so demosSits + sales ≡ pitch-miss sits × 1 + sales × 2 — the same
 *  SUM(demos_sits + sales) calc_weekly_paycheck uses. Must not change values. */
export function weeklyPoints(demosSits: number, sales: number): number {
  return demosSits + sales;
}

export const HOURLY_BASE = 18;
export const HOURLY_MID = 28;
export const HOURLY_TOP = 35;

/** CA LC 512: a WORKDAY over this many hours owes a SECOND 30-min meal
 *  period (starting before the end of the 10th hour of work). Mirrors the
 *  compute trigger's second_meal_status rule (v8: per workday, all of the
 *  day's shifts pooled). */
export const SECOND_MEAL_AFTER_HOURS = 10;

/** CA Wage Order 4: paid 10-minute rest breaks are owed from 3.5 worked
 *  hours in the day (one per 4 hours or major fraction). There is no rest
 *  punch — the worker attests at clock-out; a 'missed' day pays one rest
 *  premium hour at the regular rate (additive to the meal premium, max one
 *  of each per day). Mirrors compute v8's rest_break_status rule. */
export const REST_BREAK_REQUIRED_AFTER_HOURS = 3.5;

/** Breaks owed for a day's on-the-clock hours — the DLSE chart ("one per 4
 *  hours or major fraction"): <3.5h → 0, 3.5–6h → 1, >6–10h → 2, >10–14h →
 *  3, … Mirrors compute v9's _breaks_required — change the two together. */
export function restBreaksRequired(dayHours: number): number {
  if (dayHours < REST_BREAK_REQUIRED_AFTER_HOURS) return 0;
  const whole = Math.floor(dayHours / 4);
  return Math.max(1, whole + (dayHours - whole * 4 > 2 ? 1 : 0));
}

/** A punched rest break counts toward the quota at 10+ minutes. */
export const REST_BREAK_MIN_MINUTES = 10;

export const COMMISSION_BASE = 0.01;
export const COMMISSION_TOP = 0.02;
/** Weekly points at which commission steps 1% → 2% (same line as the $28 tier). */
export const COMMISSION_TOP_THRESHOLD = POINTS_TIER_MID;

export function payRateForPoints(points: number): number {
  if (points >= POINTS_TIER_TOP) return HOURLY_TOP;
  if (points >= POINTS_TIER_MID) return HOURLY_MID;
  return HOURLY_BASE;
}

export function commissionRateForPoints(points: number): number {
  return points >= COMMISSION_TOP_THRESHOLD ? COMMISSION_TOP : COMMISSION_BASE;
}

/** Base-pay hours come exclusively from clocked time_entries: full worked
 *  time minus PUNCHED (or manager-entered) meal periods only — there is no
 *  blanket deduction, Sundays pay when worked, and there is NO activity-based
 *  hour estimate: no clock-in means no base pay. */

/** CA overtime mirror of calc_weekly_paycheck v6 (change together!):
 *  workweek Mon–Sun LA; daily >8h = 1.5x, >12h = 2x; 7th consecutive day
 *  worked = first 8h at 1.5x, beyond at 2x; weekly straight time >40h = 1.5x
 *  (hours already premium daily never double-count). */
export const DAILY_OT_AFTER = 8;
export const DAILY_DT_AFTER = 12;
export const WEEKLY_OT_AFTER = 40;
export const MEAL_REQUIRED_AFTER_HOURS = 5;

export type WeekHoursSplit = { reg: number; ot: number; dt: number };

/** dayHours: billable hours per worked day of one Mon–Sun workweek, in day
 *  order with the 7th slot being Sunday. Mirrors the SQL exactly — the
 *  verify:overtime script asserts both stay in step. */
export function splitWeekHours(dayHours: number[]): WeekHoursSplit {
  const workedAllSeven = dayHours.length === 7 && dayHours.every((h) => h > 0);
  let reg = 0,
    ot = 0,
    dt = 0;
  dayHours.forEach((h, i) => {
    const is7th = workedAllSeven && i === 6;
    if (is7th) {
      ot += Math.min(h, DAILY_OT_AFTER);
      dt += Math.max(h - DAILY_OT_AFTER, 0);
    } else {
      reg += Math.min(h, DAILY_OT_AFTER);
      ot += Math.min(Math.max(h - DAILY_OT_AFTER, 0), DAILY_DT_AFTER - DAILY_OT_AFTER);
      dt += Math.max(h - DAILY_DT_AFTER, 0);
    }
  });
  if (reg > WEEKLY_OT_AFTER) {
    ot += reg - WEEKLY_OT_AFTER;
    reg = WEEKLY_OT_AFTER;
  }
  return { reg, ot, dt };
}

/** Premium dollars on top of straight-time-for-all-hours, given the split
 *  and the week's flat-sum bonuses + commission (Alvarado / DLSE 49.2.4).
 *  flatBonus is 0 under the role-cards plan; the parameter stays because
 *  legacy weeks (and the SQL's legacy branch) still blend flat bonuses. */
export function overtimePremiumPay(
  split: WeekHoursSplit,
  hourlyRate: number,
  flatBonus: number,
  commission: number,
): number {
  const hours = split.reg + split.ot + split.dt;
  let prem = 0.5 * hourlyRate * split.ot + 1.0 * hourlyRate * split.dt;
  if (split.reg > 0 && flatBonus > 0) {
    prem += (flatBonus / split.reg) * (1.5 * split.ot + 2.0 * split.dt);
  }
  if (hours > 0 && commission > 0) {
    prem += (commission / hours) * (0.5 * split.ot + 1.0 * split.dt);
  }
  return prem;
}
