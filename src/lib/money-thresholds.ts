// "Next dollar" engine (conversion audit 2026-10-15, Phase 4 §2) — the ONE
// nearest real-money threshold the map chip points at, from the same pay
// constants calc_weekly_paycheck mirrors (src/lib/pay.ts). Pure + verified
// (scripts/verify-money.ts). Display only — nothing here writes or pays.
//
// Role-cards plan (2026-12-08): the ladder is the two hourly tiers, then
// commission forever — no sit bonus, no monster, no $100K volume chase.
//   week points < 4   → "N pts → $28/hr" (the same line turns on 2%)
//   week points < 8   → "N pts → $35/hr"
//   otherwise         → every sale pays 2% — the chip chases the next sale
// Gold + shake when ONE point away.
//
// Inputs must be PAY-TRUE: week points from the Mon–Sun daily_logs sum
// (the HUD's axis), never LadderRow.pts (Mon–Sat + dojo bonus).

import {
  COMMISSION_TOP,
  HOURLY_MID,
  HOURLY_TOP,
  POINTS_TIER_MID,
  POINTS_TIER_TOP,
} from "@/lib/pay";

export type MoneyTarget = {
  kind: "tier_mid" | "tier_top" | "commission";
  /** Big number on the chip: what's left ("2 PTS", "1 SALE"). */
  needLabel: string;
  /** What it buys ("$28/HR", "2% CASH"). */
  prizeLabel: string;
  /** Ring fill 0..1 toward this threshold (from the previous one). */
  progress: number;
  /** One unit away → gold + shake. */
  oneAway: boolean;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

export function nextMoneyTarget(input: {
  /** Mon–Sun weekly points (sits + sales), the pay axis. */
  weekPts: number;
}): MoneyTarget {
  const { weekPts } = input;

  if (weekPts < POINTS_TIER_MID) {
    const need = POINTS_TIER_MID - weekPts;
    return {
      kind: "tier_mid",
      needLabel: `${need} pt${need === 1 ? "" : "s"}`,
      prizeLabel: `$${HOURLY_MID}/hr`,
      progress: clamp01(weekPts / POINTS_TIER_MID),
      oneAway: need === 1,
    };
  }
  if (weekPts < POINTS_TIER_TOP) {
    const need = POINTS_TIER_TOP - weekPts;
    return {
      kind: "tier_top",
      needLabel: `${need} pt${need === 1 ? "" : "s"}`,
      prizeLabel: `$${HOURLY_TOP}/hr`,
      progress: clamp01((weekPts - POINTS_TIER_MID) / (POINTS_TIER_TOP - POINTS_TIER_MID)),
      oneAway: need === 1,
    };
  }

  // Top tier held — every additional sale pays top commission in cash.
  return {
    kind: "commission",
    needLabel: "1 sale",
    prizeLabel: `${COMMISSION_TOP * 100}% cash`,
    progress: 0.9, // always within one action — the ring reads "almost"
    oneAway: true,
  };
}
