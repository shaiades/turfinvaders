/** Assertions for the Canvasser Arcade pay/XP math in
 *  src/lib/canvasserPay.ts — run with `npm run verify:canvasserpay`.
 *
 *  Pins the things that must never drift from the real pay engine
 *  (role-cards plan, 2026-12-08):
 *   · loot folds the clocked components and invents no per-appt line,
 *   · retired bonus lines (sit/monster/$100K) appear ONLY when a legacy row
 *     actually paid them — never on a $0 current-plan paycheck,
 *   · the XP curve / level thresholds, badges and the sit-rate grades.
 *
 *  Job Walk exclusion and WCC-cancellation netting are NOT tested here: they
 *  are enforced upstream in the data layer (getDispatchProduction / the pay
 *  RPCs), and this module only shapes an already-clean total. */
import {
  lootLines,
  lootTotal,
  xpFor,
  levelForXp,
  cumXpForLevel,
  evaluateBadges,
  bestDaySits,
  sitRate,
  BADGES,
} from "../src/lib/canvasserPay";

let failures = 0;
function expectEq(label: string, got: unknown, want: unknown) {
  const ok =
    typeof got === "number" && typeof want === "number"
      ? Math.abs(got - want) < 1e-9
      : JSON.stringify(got) === JSON.stringify(want);
  if (!ok) {
    failures++;
    console.error(`✗ ${label}: want ${JSON.stringify(want)} got ${JSON.stringify(got)}`);
  } else {
    console.log(`✓ ${label}`);
  }
}

// ── Loot breakdown ────────────────────────────────────────────────────────
// Current-plan week: base + commission only — no dead bonus lines.
const now = lootLines({
  base_pay: 400,
  ot_premium_pay: 50,
  meal_premium_pay: 10,
  commission: 320,
  sit_bonus: 0,
  monster_bonus: 0,
});
expectEq("current plan → 2 lines only", now.length, 2);
expectEq("loot base folds clocked components", now[0].amount, 460);
expectEq("loot base is silver", now[0].coin, "silver");
expectEq("loot commission is gems", now[1].kind, "commission");
expectEq("loot total sums every line", lootTotal(now), 460 + 320);

// Legacy week (pre-cutover): the bonuses it PAID still itemize.
const legacy = lootLines({
  base_pay: 400,
  commission: 320,
  sit_bonus: 150,
  monster_bonus: 500,
  volume_bonus: 1_500,
  volume_bonus_ot_true_up: 25,
});
expectEq("legacy week → 5 lines", legacy.length, 5);
expectEq("legacy sit bonus is gold", legacy.find((l) => l.kind === "sitBonus")?.coin, "gold");
expectEq(
  "legacy volume bonus folds OT true-up",
  legacy.find((l) => l.kind === "volumeBonus")?.amount,
  1_525,
);
expectEq("legacy total", lootTotal(legacy), 400 + 320 + 150 + 500 + 1_525);
expectEq("empty input → base+commission at $0", lootTotal(lootLines({})), 0);
expectEq("empty input → no bonus lines", lootLines({}).length, 2);

// ── XP & levels ──────────────────────────────────────────────────────────
expectEq("xpFor bag", xpFor({ appts: 2, sits: 1, solds: 1 }), 20 + 30 + 100);
expectEq("cumXp L1 = 0", cumXpForLevel(1), 0);
expectEq("cumXp L2 = 100", cumXpForLevel(2), 100);
expectEq("cumXp L3 = 300", cumXpForLevel(3), 300);
expectEq("cumXp L5 = 1000", cumXpForLevel(5), 1_000);
expectEq("0 XP → level 1", levelForXp(0).level, 1);
expectEq("99 XP → still level 1", levelForXp(99).level, 1);
expectEq("100 XP → level 2", levelForXp(100).level, 2);
expectEq("299 XP → level 2", levelForXp(299).level, 2);
expectEq("300 XP → level 3", levelForXp(300).level, 3);
expectEq("level 1 title", levelForXp(0).title, "Rookie Knocker");
expectEq("150 XP → halfway through level 2", levelForXp(150).pct, 0.25);
expectEq("high XP caps title at last rank", levelForXp(1_000_000).title, "Arcade God");

// ── Badges (boss_slayer retired with the $100K Boss) ─────────────────────
expectEq("5 badges on the shelf", BADGES.length, 5);
expectEq(
  "boss_slayer is gone",
  BADGES.some((b) => (b.id as string) === "boss_slayer"),
  false,
);

const noneEarned = evaluateBadges({
  weekSales: 0,
  bestDaySits: 0,
  sitRate: 0,
  sitRateLeads: 0,
  sitStreakDays: 0,
  vanMvp: false,
});
expectEq("no activity → no badges", noneEarned.size, 0);

const all = evaluateBadges({
  weekSales: 2,
  bestDaySits: 3,
  sitRate: 0.6,
  sitRateLeads: 25,
  sitStreakDays: 4,
  vanMvp: true,
});
expectEq("full snapshot → all 5 badges", all.size, 5);
expectEq(
  "first sale → First Blood",
  evaluateBadges({ ...base0(), weekSales: 1 }).has("first_blood"),
  true,
);
expectEq(
  "2 sits → no Hat Trick",
  evaluateBadges({ ...base0(), bestDaySits: 2 }).has("hat_trick"),
  false,
);
expectEq(
  "sniper needs 20+ leads",
  evaluateBadges({ ...base0(), sitRate: 0.9, sitRateLeads: 19 }).has("sniper"),
  false,
);
expectEq(
  "sniper 50%+ over 20 leads",
  evaluateBadges({ ...base0(), sitRate: 0.5, sitRateLeads: 20 }).has("sniper"),
  true,
);
expectEq(
  "1-day streak → no On Fire",
  evaluateBadges({ ...base0(), sitStreakDays: 1 }).has("streak"),
  false,
);

function base0() {
  return {
    weekSales: 0,
    bestDaySits: 0,
    sitRate: 0,
    sitRateLeads: 0,
    sitStreakDays: 0,
    vanMvp: false,
  };
}

// ── Hat Trick range (bestDaySits) ───────────────────────────────────────
// The Hat Trick must check the SELECTED range, not just today: the best single
// day inside the window, same-day office rows summed, out-of-range days ignored.
const week = [
  { date: "2026-10-05", sits: 1 }, // Monday
  { date: "2026-10-05", sits: 2 }, // same day, second office → sums to 3
  { date: "2026-10-07", sits: 2 }, // Wednesday
  { date: "2026-10-10", sits: 5 }, // Saturday — but outside a Mon–Fri window below
];
expectEq("best day sums same-day office rows", bestDaySits(week, "2026-10-05", "2026-10-11"), 5);
expectEq(
  "Hat Trick fires on a prior day in range",
  bestDaySits(week, "2026-10-05", "2026-10-07"),
  3,
);
expectEq("out-of-range days excluded", bestDaySits(week, "2026-10-06", "2026-10-07"), 2);
expectEq("empty range → 0", bestDaySits(week, "2026-11-01", "2026-11-30"), 0);
expectEq("no rows → 0", bestDaySits([], "2026-10-01", "2026-10-31"), 0);
expectEq(
  "3+ on any single day in range lights Hat Trick",
  evaluateBadges({ ...base0(), bestDaySits: bestDaySits(week, "2026-10-05", "2026-10-07") }).has(
    "hat_trick",
  ),
  true,
);

// ── Sit rate grades ─────────────────────────────────────────────────────
expectEq("no leads → null rate", sitRate(0, 0).rate, null);
expectEq("no leads → null grade", sitRate(0, 0).grade, null);
expectEq("11/20 = 55% → S", sitRate(11, 20).grade, "S");
expectEq("9/20 = 45% → A", sitRate(9, 20).grade, "A");
expectEq("7/20 = 35% → B", sitRate(7, 20).grade, "B");
expectEq("5/20 = 25% → C", sitRate(5, 20).grade, "C");
expectEq("4/20 = 20% → D", sitRate(4, 20).grade, "D");

console.log(`\n${failures === 0 ? "✅" : "❌"} ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
