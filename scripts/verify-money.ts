/** Assertions for the "next dollar" engine in src/lib/money-thresholds.ts —
 *  run with `npm run verify:money`.
 *
 *  Pins the role-cards ladder (2026-12-08) against the REAL pay constants
 *  (src/lib/pay.ts mirrors calc_weekly_paycheck v12):
 *   · tiers at 4 pts ($28/hr, same line turns on 2% commission) and 8 pts
 *     ($35/hr) — no bonuses anywhere on the ladder,
 *   · past 8 pts the chip chases the next sale (top commission in cash),
 *   · "one away" (gold + shake) at exactly 1 pt,
 *   · progress rings measure the current segment, never the whole ladder. */
import { nextMoneyTarget } from "../src/lib/money-thresholds";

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

const t = (weekPts: number) => nextMoneyTarget({ weekPts });

// ── tier ladder ───────────────────────────────────────────────────────────────
expectEq("0 pts → chase $28/hr", t(0).kind, "tier_mid");
expectEq("0 pts needs 4", t(0).needLabel, "4 pts");
expectEq("3 pts → ONE away, gold", t(3).oneAway, true);
expectEq("3 pts prize", t(3).prizeLabel, "$28/hr");
expectEq("3 pts ring = 3/4 of the segment", t(3).progress, 0.75);
expectEq("4 pts → chase $35/hr", t(4).kind, "tier_top");
expectEq("4 pts needs 4 more", t(4).needLabel, "4 pts");
expectEq("7 pts → one from $35", t(7).oneAway, true);
expectEq("7 pts ring = 3/4 of the segment", t(7).progress, 0.75);
expectEq("7 pts prize", t(7).prizeLabel, "$35/hr");

// ── top tier held: every sale is cash ────────────────────────────────────────
expectEq("8 pts → chase the next sale", t(8).kind, "commission");
expectEq("commission chip names 2%", t(8).prizeLabel, "2% cash");
expectEq("commission chip needs one sale", t(8).needLabel, "1 sale");
expectEq("commission chip is always one away", t(12).oneAway, true);

console.log(failures === 0 ? "\n✅ 0 failure(s)" : `\n❌ ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
