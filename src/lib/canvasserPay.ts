// The ONE place the Canvasser Arcade reads pay from. Every dollar on the
// leaderboard, the Paycheck HUD and the Daily Wrap comes through here — and
// every number is the REAL pay engine's. This module re-exports src/lib/pay.ts
// (the display mirror of calc_weekly_paycheck) and adds ONLY the arcade
// shaping on top: the loot-chest breakdown of an actual paycheck row, the
// XP/level curve and badge rules. No pay figure is invented here; the SQL
// engine (and pay.ts beside it) stay the source of truth, so if a rate
// changes there it changes here for free.
//
// ROLE-CARDS PLAN (2026-12-08): canvassers are paid a tiered hourly base
// ($18/$28/$35 by weekly points) + commission (1%/2%) — nothing else. The
// old sit bonus, $500 monster, $1,500-per-$100K boss and rank ladder are
// retired; loot lines for them remain ONLY so paychecks from legacy weeks
// still itemize what they actually paid.
//
// Pure module (imports only the pure pay.ts): unit-tested by
// scripts/verify-canvasser-pay.ts — run `npm run verify:canvasserpay`.

// ── Loot breakdown ───────────────────────────────────────────────────────
// A real paycheck row, re-skinned as game loot. base = silver, commission =
// gems. There is deliberately NO "bronze / per-appointment" line: no such
// pay exists, and we never render a dollar figure that isn't in the engine.
// Legacy bonus lines (sit / monster / $100K) appear only when the row
// actually paid them — i.e. weeks before the 2026-12-08 role-cards cutover.

export type LootCoin = "silver" | "gold" | "gems" | "chest";
export type LootKind = "base" | "commission" | "sitBonus" | "monster" | "volumeBonus";

export type LootLine = {
  kind: LootKind;
  /** Human label for the line, e.g. "Base pay". */
  label: string;
  /** Which treasure the line pays out in. */
  coin: LootCoin;
  /** Dollars — straight from the pay engine (may be 0; the UI dims zeroes). */
  amount: number;
};

/** Fields the loot breakdown reads off a paycheck row. All optional so a
 *  weekly-only or monthly-only caller can pass just what it has. */
export type LootInput = {
  /** Weekly clocked base pay (before OT/meal premium). */
  base_pay?: number;
  ot_premium_pay?: number;
  meal_premium_pay?: number;
  commission?: number;
  /** Legacy (pre-cutover weeks only). */
  sit_bonus?: number;
  monster_bonus?: number;
  volume_bonus?: number;
  volume_bonus_ot_true_up?: number;
};

/**
 * Loot lines in display order. `base` folds the clocked components (straight
 * base + OT premium + meal premium) into one silver line, since the arcade
 * treats "time on the clock" as one loot source. Base and commission always
 * return (even at $0, dimmed); retired bonus kinds return only when the row
 * actually paid them, so legacy paychecks still add up on screen while
 * current ones never advertise dead bonuses.
 */
export function lootLines(input: LootInput): LootLine[] {
  const base = (input.base_pay ?? 0) + (input.ot_premium_pay ?? 0) + (input.meal_premium_pay ?? 0);
  const volume = (input.volume_bonus ?? 0) + (input.volume_bonus_ot_true_up ?? 0);
  const lines: LootLine[] = [
    { kind: "base", label: "Base pay", coin: "silver", amount: base },
    { kind: "commission", label: "Commission", coin: "gems", amount: input.commission ?? 0 },
  ];
  if ((input.sit_bonus ?? 0) > 0) {
    lines.push({ kind: "sitBonus", label: "Sit bonus", coin: "gold", amount: input.sit_bonus! });
  }
  if ((input.monster_bonus ?? 0) > 0) {
    lines.push({
      kind: "monster",
      label: "Monster bonus",
      coin: "chest",
      amount: input.monster_bonus!,
    });
  }
  if (volume > 0) {
    lines.push({ kind: "volumeBonus", label: "$100K bonus", coin: "chest", amount: volume });
  }
  return lines;
}

/** Sum of a set of loot lines — the headline wallet number. */
export function lootTotal(lines: readonly LootLine[]): number {
  return lines.reduce((a, l) => a + l.amount, 0);
}

// ── XP & levels ────────────────────────────────────────────────────────────
// Light progression on top of the avatar card. XP is cosmetic (it never
// touches pay) so the curve can be whatever feels good; it is deterministic
// and tested so the Wrap's level-up bar always agrees with the profile card.

export const XP_PER = {
  /** Appointment set (a lead). */
  appt: 10,
  /** A sit (lead that reached the demo). */
  sit: 30,
  /** A sale from one of your leads. */
  sold: 100,
} as const;

export type XpEvents = {
  appts?: number;
  sits?: number;
  solds?: number;
};

/** Total XP from a bag of events. */
export function xpFor(e: XpEvents): number {
  return (e.appts ?? 0) * XP_PER.appt + (e.sits ?? 0) * XP_PER.sit + (e.solds ?? 0) * XP_PER.sold;
}

/** Arcade rank titles by level (capped at the last for high levels). */
export const LEVEL_TITLES = [
  "Rookie Knocker",
  "Door Warrior",
  "Street Hunter",
  "Block Captain",
  "Turf Boss",
  "Neon Legend",
  "Arcade God",
] as const;

/** Cumulative XP required to BE at a given level (level 1 starts at 0).
 *  50·n·(n−1): L1=0, L2=100, L3=300, L4=600, L5=1000, … — a gentle ramp. */
export function cumXpForLevel(level: number): number {
  const n = Math.max(1, Math.floor(level));
  return 50 * n * (n - 1);
}

export type LevelState = {
  level: number;
  title: string;
  /** XP accumulated inside the current level. */
  intoLevel: number;
  /** XP span of the current level (intoLevel / levelSpan = pct). */
  levelSpan: number;
  /** Progress through the current level, 0..1. */
  pct: number;
  /** Total XP needed to reach the next level. */
  nextLevelAt: number;
};

/** Resolve a total XP into its level, title and progress to the next level. */
export function levelForXp(totalXp: number): LevelState {
  const xp = Math.max(0, totalXp);
  let level = 1;
  while (cumXpForLevel(level + 1) <= xp) level++;
  const floor = cumXpForLevel(level);
  const nextLevelAt = cumXpForLevel(level + 1);
  const levelSpan = nextLevelAt - floor;
  const intoLevel = xp - floor;
  return {
    level,
    title: LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)],
    intoLevel,
    levelSpan,
    pct: levelSpan > 0 ? intoLevel / levelSpan : 0,
    nextLevelAt,
  };
}

// ── Badges ─────────────────────────────────────────────────────────────────
// Each unlocks once, with an animation. Definitions are pure data; the
// unlock test is pure so the Wrap and the profile strip agree on what's lit.

export type BadgeId = "first_blood" | "hat_trick" | "sniper" | "streak" | "van_mvp";

export type BadgeDef = {
  id: BadgeId;
  label: string;
  icon: string;
  blurb: string;
};

export const BADGES: readonly BadgeDef[] = [
  { id: "first_blood", label: "First Blood", icon: "🩸", blurb: "First sale of the week" },
  { id: "hat_trick", label: "Hat Trick", icon: "🎩", blurb: "3 sits in a day" },
  { id: "sniper", label: "Sniper", icon: "🎯", blurb: "50%+ sit rate over 20+ leads" },
  { id: "streak", label: "On Fire", icon: "🔥", blurb: "Consecutive days with a sit" },
  { id: "van_mvp", label: "Van MVP", icon: "🚐", blurb: "Top your van this week" },
];

/** Threshold for the Hat Trick badge (sits in a single day). */
export const HAT_TRICK_SITS = 3;
/** Sniper badge needs this many leads before the 50% sit rate counts. */
export const SNIPER_MIN_LEADS = 20;
export const SNIPER_SIT_RATE = 0.5;

export type BadgeStats = {
  /** Sales credited this week (First Blood). */
  weekSales: number;
  /** Most sits in any single day this period (Hat Trick). */
  bestDaySits: number;
  /** Sit rate over the window, 0..1 (Sniper). */
  sitRate: number;
  /** Lead count the sit rate is measured over (Sniper gate). */
  sitRateLeads: number;
  /** Current consecutive-days-with-a-sit streak (On Fire). */
  sitStreakDays: number;
  /** True if top of their van this week (Van MVP). */
  vanMvp: boolean;
};

/**
 * Most sits on any SINGLE day within [start, end] (inclusive, ISO YYYY-MM-DD) —
 * the Hat Trick input. Pure: the data layer supplies per-day sit counts (one
 * entry per office row is fine; same-day entries are summed). This is what lets
 * Hat Trick honour the selected range instead of firing on today only — a Week
 * or Month wrap lights it if the grinder stacked 3+ sits on any day in range.
 * ISO date strings compare lexicographically = chronologically, so the window
 * test needs no Date parsing.
 */
export function bestDaySits(
  daySits: readonly { date: string; sits: number }[],
  start: string,
  end: string,
): number {
  const byDay = new Map<string, number>();
  for (const r of daySits) {
    if (r.date < start || r.date > end) continue;
    byDay.set(r.date, (byDay.get(r.date) ?? 0) + Math.max(0, r.sits));
  }
  let best = 0;
  for (const v of byDay.values()) if (v > best) best = v;
  return best;
}

/** Which badges a stats snapshot has earned. Pure, order matches BADGES. */
export function evaluateBadges(s: BadgeStats): Set<BadgeId> {
  const out = new Set<BadgeId>();
  if (s.weekSales >= 1) out.add("first_blood");
  if (s.bestDaySits >= HAT_TRICK_SITS) out.add("hat_trick");
  if (s.sitRateLeads >= SNIPER_MIN_LEADS && s.sitRate >= SNIPER_SIT_RATE) out.add("sniper");
  if (s.sitStreakDays >= 2) out.add("streak");
  if (s.vanMvp) out.add("van_mvp");
  return out;
}

// ── Sit rate (the "lead quality" headline) ──────────────────────────────────
// Owner decision 2026-10-05 "show both": the pay engine's Canvass-Stats sit
// keeps driving pay & points, while the HEADLINE sit rate is the closer-outcome
// funnel — of the leads you SET, how many reached a sit (PM, PM w/ Reset or
// Sold) — over total leads. This is just the ratio; the data layer supplies
// the matched counts.

export type SitRate = {
  sits: number;
  leads: number;
  /** sits ÷ leads, 0..1, or null when there are no leads yet. */
  rate: number | null;
  /** Fighting-game letter grade for the rate. */
  grade: "S" | "A" | "B" | "C" | "D" | null;
};

/** S ≥ 55%, A ≥ 45%, B ≥ 35%, C ≥ 25%, else D. Null until the first lead. */
export function sitRate(sits: number, leads: number): SitRate {
  if (leads <= 0) return { sits, leads, rate: null, grade: null };
  const rate = sits / leads;
  const grade =
    rate >= 0.55 ? "S" : rate >= 0.45 ? "A" : rate >= 0.35 ? "B" : rate >= 0.25 ? "C" : "D";
  return { sits, leads, rate, grade };
}
