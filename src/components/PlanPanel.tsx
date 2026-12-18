import { useEffect, useMemo, useRef, useState } from "react";
import { formatCurrency } from "@/lib/utils";
import { laTodayISO, remainingWorkdaysInMonth, remainingWorkdaysInWeek } from "@/lib/dates";
import { backSolveFunnel, commissionGap } from "@/lib/funnel";
import { DEFAULT_AVG_COMMISSION, useCanvasserStats } from "@/hooks/useCanvasserStats";
import {
  clampCommission,
  clampGoal,
  useSaveGoals,
  type GoalsPatch,
} from "@/hooks/useCanvasserProfile";
import { ArcadePanel, NeonBar } from "@/components/arcade";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Calendar, DoorOpen, PhoneCall, Sparkles, Target, Trophy, Users, Zap } from "lucide-react";

/**
 * The Plan tab — the Playbook and the old "My Goals" Mission merged into one
 * goal → funnel back-solve (2026-08-14). One goal editor writes all three
 * profile columns; one solve runs on the horizon toggle (This Week ↔ This
 * Month) through the SHARED funnel engine (useFunnelRates via
 * useCanvasserStats), so the two horizons can never disagree on rates.
 * The goal is TOTAL take-home (owner, 2026-07-29): pay-engine earnings so
 * far + projected future base are subtracted first; the funnel covers only
 * the remaining commission gap. Progress lives in DOLLARS, not door counts.
 * Equation: [Knocks] × $[Value/Knock] = $[Gap]
 * Funnel:   Gap ÷ AvgCommission = Sales → ÷Close = Sits → ÷Show = Leads → ÷Contact = Knocks
 * Daily:    knocks ÷ remaining Mon–Sat workdays (week) or rest-of-month workdays.
 */

type Horizon = "week" | "month";

function fmtInt(n: number) {
  if (!isFinite(n)) return "—";
  return Math.ceil(n).toLocaleString();
}

// Channel wording (owner mandate 2026-10-19): the confirmer's playbook speaks
// dials, the knocker's speaks doors. Same engine, same numbers — only nouns.
type PlanUnit = "doors" | "dials";
const PLAN_WORDS: Record<
  PlanUnit,
  { noun: string; action: string; verb: string; starter: string }
> = {
  doors: {
    noun: "doors",
    action: "Knocks",
    verb: "knock",
    starter: "aim for the company bar — 100 doors a day",
  },
  dials: {
    noun: "dials",
    action: "Dials",
    verb: "dial",
    starter: "stack dials and tag every call — the rates build themselves",
  },
};

export function PlanPanel({
  userId,
  readOnly = false,
  unit = "doors",
}: {
  userId: string;
  /** View As canvasser pick: show the PICKED canvasser's playbook without
   *  ever letting the preview overwrite their goals. */
  readOnly?: boolean;
  /** "dials" swaps the nouns for the phone room (Dial Run). */
  unit?: PlanUnit;
}) {
  const w = PLAN_WORDS[unit];
  const stats = useCanvasserStats(userId);
  const { funnelRates, earnings } = stats;
  const [horizon, setHorizon] = useState<Horizon>("week");

  const goal = horizon === "week" ? stats.weeklyGoal : stats.monthlyGoal;

  const math = useMemo(() => {
    const today = laTodayISO();
    const daysLeft =
      horizon === "week" ? remainingWorkdaysInWeek(today) : remainingWorkdaysInMonth(today);
    const earned = horizon === "week" ? earnings.weekEarned : earnings.monthEarned;
    const futureBase = daysLeft * earnings.avgDailyBase;
    const { gap, goalMet } = commissionGap({ goal, earned, futureBase });
    const empty = {
      closeRate: 0,
      sitRate: 0,
      leadDoorRate: 0,
      requiredSales: 0,
      requiredSits: 0,
      requiredLeads: 0,
      requiredKnocks: 0,
      valuePerKnock: 0,
      doorsPerDay: 0,
      talksPerDay: 0,
    };
    const meta = { daysLeft, earned, futureBase, gap };
    if (goalMet) return { ready: true as const, goalMet: true as const, ...empty, ...meta };

    const rates = funnelRates.rates;
    const solve = rates
      ? backSolveFunnel({ incomeGoal: gap, avgCommissionPerSale: stats.avgCommission, rates })
      : null;
    if (!rates || !solve)
      return { ready: false as const, goalMet: false as const, ...empty, ...meta };

    const { closeRate, sitRate, leadDoorRate } = rates;
    const { requiredSales, requiredSits, requiredLeads, requiredDoors: requiredKnocks } = solve;
    // Each remaining knock is worth this much of the remaining gap.
    const valuePerKnock = requiredKnocks > 0 ? gap / requiredKnocks : 0;
    const doorsPerDay = daysLeft > 0 ? requiredKnocks / daysLeft : requiredKnocks;
    const talksPerDay = doorsPerDay * stats.talkDoorRate;

    return {
      ready: true as const,
      goalMet: false as const,
      closeRate,
      sitRate,
      leadDoorRate,
      requiredSales,
      requiredSits,
      requiredLeads,
      requiredKnocks,
      valuePerKnock,
      doorsPerDay,
      talksPerDay,
      ...meta,
    };
  }, [
    horizon,
    goal,
    earnings.weekEarned,
    earnings.monthEarned,
    earnings.avgDailyBase,
    funnelRates.rates,
    stats.avgCommission,
    stats.talkDoorRate,
  ]);

  const saveGoals = useSaveGoals(userId);
  const onSave = (patch: GoalsPatch) => {
    if (readOnly) return;
    saveGoals.mutate(patch, {
      onSuccess: () => toast.success("Playbook updated · funnel re-engineered"),
      onError: (e: Error) => toast.error(e.message),
    });
  };

  const horizonNoun = horizon === "week" ? "week" : "month";

  return (
    <ArcadePanel
      title="Playbook"
      action={
        <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
          {math.ready
            ? funnelRates.source === "personal"
              ? `Personal rates · ${funnelRates.sampleDoors.toLocaleString()} tracked ${w.noun}`
              : "Company avg · 60d baseline"
            : "Awaiting conversion data"}
        </span>
      }
    >
      <div className="space-y-6">
        <HorizonToggle value={horizon} onChange={setHorizon} />

        {/* The company bar (role cards + the weekly 1-on-1 scorecard, owner
            2026-12-15): the fixed weekly targets every plan should clear —
            shown right where the rep builds the plan. */}
        <p className="text-[11px] text-muted-foreground -mt-2">
          The bar every week:{" "}
          <span className="text-foreground font-semibold">8+ confirmed leads</span> ·{" "}
          <span className="text-foreground font-semibold">4+ sits</span> ·{" "}
          <span className="text-foreground font-semibold">50%+ sit rate</span> — what your 1-on-1
          scorecard grades.
        </p>

        {math.ready && math.goalMet && (
          <div className="rounded-lg border-2 border-[color-mix(in_oklab,var(--victory)_55%,transparent)] bg-[color-mix(in_oklab,var(--victory)_10%,var(--surface))] p-6 text-center">
            <div className="font-display text-2xl text-victory">
              🏆 {horizon === "week" ? "Weekly" : "Monthly"} goal met
            </div>
            <p className="mt-2 text-sm text-muted-foreground max-w-md mx-auto">
              {formatCurrency(math.earned)} earned of {formatCurrency(goal)} — everything else this{" "}
              {horizonNoun} is gravy.
            </p>
          </div>
        )}

        {/* ===== Equation ===== */}
        {/* Honest math (audit 2026-09-11): knocks × value/knock equals the
            GAP — goal minus earned minus booked future base — not the goal.
            The old layout said "= goal" and any rep who multiplied it out
            caught the lie. The goal lives in the gap tile's sub. */}
        {math.ready && !math.goalMet && (
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-3 md:gap-4">
            <EquationTile
              label={horizon === "week" ? `${w.action} · This Week` : `${w.action} · This Month`}
              value={fmtInt(math.requiredKnocks)}
              sub={`${(math.leadDoorRate * 100).toFixed(1)}% of ${w.noun} become leads`}
              accent="var(--neon)"
              icon={
                unit === "dials" ? (
                  <PhoneCall className="w-3.5 h-3.5" />
                ) : (
                  <DoorOpen className="w-3.5 h-3.5" />
                )
              }
            />
            <Operator>×</Operator>
            <EquationTile
              label={unit === "dials" ? "Value / Dial" : "Value / Knock"}
              value={formatCurrency(math.valuePerKnock)}
              accent="var(--accent)"
              icon={<Sparkles className="w-3.5 h-3.5" />}
            />
            <Operator>=</Operator>
            <EquationTile
              label={horizon === "week" ? "Gap · This Week" : "Gap · This Month"}
              value={formatCurrency(math.gap)}
              sub={`of ${formatCurrency(goal)} goal · earned + booked base already counted`}
              accent="var(--victory)"
              icon={<Target className="w-3.5 h-3.5" />}
              mega
            />
          </div>
        )}

        {/* ===== Inputs — the ONE goal editor ===== */}
        <GoalEditor
          weeklyGoal={stats.weeklyGoal}
          monthlyGoal={stats.monthlyGoal}
          avgCommission={stats.avgCommission}
          saving={saveGoals.isPending || stats.profile.isLoading || readOnly}
          onSave={onSave}
        />

        {!math.ready && (
          <div className="rounded-lg border border-border bg-background/40 p-6 text-center">
            <div className="font-display text-sm uppercase tracking-widest text-muted-foreground">
              Playbook warming up
            </div>
            <p className="mt-2 text-xs text-muted-foreground max-w-md mx-auto">
              Your Playbook turns your income goal into today's {unit === "dials" ? "dial" : "door"}{" "}
              math. It needs real conversion data — yours after ~200 {w.noun}, or the company's
              recent baseline. Until then: set your goal above and {w.starter}.
            </p>
          </div>
        )}

        {/* ===== Funnel tiles ===== */}
        {math.ready && !math.goalMet && (
          <div>
            <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground mb-2 flex items-center gap-1.5">
              <Zap className="w-3 h-3 text-neon" /> Conversion Funnel · what it takes
            </div>
            {/* Knocks tile lives in the equation row now — its rate sub
                moved up there too (P1-3: one number, one home). */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <FunnelTile
                label="Leads"
                value={fmtInt(math.requiredLeads)}
                sub={`${(math.sitRate * 100).toFixed(0)}% show → sit`}
                accent="#ffd60a"
                icon={<PhoneCall className="w-4 h-4" />}
              />
              <FunnelTile
                label="Sits"
                value={fmtInt(math.requiredSits)}
                sub={`${(math.closeRate * 100).toFixed(0)}% close → sale`}
                accent="#00e5ff"
                icon={<Users className="w-4 h-4" />}
              />
              <FunnelTile
                label="Sales"
                value={fmtInt(math.requiredSales)}
                sub={`${formatCurrency(stats.avgCommission)} avg commission`}
                accent="var(--victory)"
                icon={<Trophy className="w-4 h-4" />}
              />
            </div>
            {/* "Earned so far" left — the Paycheck card is the ONE goal-progress
                home (audit 2026-12-15); the projection has no home but here. */}
            <div className="mt-3 text-[10px] font-display uppercase tracking-widest text-muted-foreground border-t border-border pt-3 flex justify-end">
              <span>Projected future base · {formatCurrency(math.futureBase)}</span>
            </div>
          </div>
        )}

        {/* ===== Daily action ===== */}
        {math.ready && !math.goalMet && (
          <DailyAction
            doorsPerDay={math.doorsPerDay}
            talksPerDay={math.talksPerDay}
            todayDoors={stats.today.doors_knocked}
            daysLeft={math.daysLeft}
            goal={goal}
            horizon={horizon}
            unit={unit}
          />
        )}
      </div>
    </ArcadePanel>
  );
}

function HorizonToggle({ value, onChange }: { value: Horizon; onChange: (h: Horizon) => void }) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-surface p-1">
      {(["week", "month"] as const).map((h) => (
        <button
          key={h}
          type="button"
          onClick={() => onChange(h)}
          className={`px-4 py-1.5 rounded-md font-display text-[10px] uppercase tracking-widest transition ${
            value === h
              ? "bg-[color-mix(in_oklab,var(--neon)_15%,transparent)] text-neon shadow-[0_0_18px_-4px_var(--neon)]"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {h === "week" ? "This Week" : "This Month"}
        </button>
      ))}
    </div>
  );
}

function Operator({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="flex md:block items-center justify-center font-display text-3xl md:text-4xl text-neon/70 select-none"
      style={{ textShadow: "0 0 14px color-mix(in oklab, var(--neon) 60%, transparent)" }}
    >
      {children}
    </div>
  );
}

function EquationTile({
  label,
  value,
  sub,
  accent,
  icon,
  mega = false,
}: {
  label: string;
  value: string;
  sub?: string;
  accent: string;
  icon: React.ReactNode;
  mega?: boolean;
}) {
  return (
    <div
      className="relative overflow-hidden rounded-lg border p-4"
      style={{
        borderColor: `color-mix(in oklab, ${accent} 50%, var(--border))`,
        background: `color-mix(in oklab, ${accent} 8%, var(--surface))`,
        boxShadow: `0 0 22px -10px ${accent}, inset 0 0 24px -12px ${accent}`,
      }}
    >
      <div
        className="flex items-center gap-1.5 text-[10px] font-display uppercase tracking-widest"
        style={{ color: accent }}
      >
        {icon} {label}
      </div>
      <div
        className={`mt-2 font-display leading-none ${mega ? "text-4xl md:text-5xl" : "text-3xl md:text-4xl"}`}
        style={{
          color: accent,
          textShadow: `0 0 18px color-mix(in oklab, ${accent} 65%, transparent)`,
        }}
      >
        {value}
      </div>
      {sub && (
        <div className="mt-1.5 text-[10px] uppercase tracking-widest text-muted-foreground">
          {sub}
        </div>
      )}
    </div>
  );
}

/** Draft that follows the server value only while the user hasn't diverged
 *  from it. avgCommission especially resolves async (profile → company 60d
 *  baseline) — an unconditional sync effect would wipe mid-typing drafts
 *  whenever a background refetch lands. */
function useSyncedDraft(server: number) {
  const [draft, setDraft] = useState(String(server));
  const prevServer = useRef(server);
  useEffect(() => {
    setDraft((d) => (d === String(prevServer.current) ? String(server) : d));
    prevServer.current = server;
  }, [server]);
  return [draft, setDraft] as const;
}

function GoalEditor({
  weeklyGoal,
  monthlyGoal,
  avgCommission,
  saving,
  onSave,
}: {
  weeklyGoal: number;
  monthlyGoal: number;
  avgCommission: number;
  saving: boolean;
  onSave: (patch: GoalsPatch) => void;
}) {
  const [weeklyDraft, setWeeklyDraft] = useSyncedDraft(weeklyGoal);
  const [monthlyDraft, setMonthlyDraft] = useSyncedDraft(monthlyGoal);
  const [commDraft, setCommDraft] = useSyncedDraft(avgCommission);

  const submit = () => {
    onSave({
      weekly_income_goal: clampGoal(weeklyDraft),
      monthly_goal: clampGoal(monthlyDraft),
      avg_commission: clampCommission(commDraft, DEFAULT_AVG_COMMISSION),
    });
  };
  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") submit();
  };

  return (
    <div className="grid sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] gap-3 items-end rounded-lg border border-border bg-background/40 p-4">
      <Field label="Weekly Income Goal" prefix="$" hint="Week plan">
        <Input
          type="number"
          min={0}
          step={50}
          inputMode="numeric"
          value={weeklyDraft}
          onChange={(e) => setWeeklyDraft(e.target.value)}
          onKeyDown={onEnter}
          className="h-12 pl-7 font-display text-xl bg-background/60 text-neon border-[color-mix(in_oklab,var(--neon)_40%,var(--border))]"
          placeholder="2000"
        />
      </Field>
      <Field label="Monthly Income Goal" prefix="$" hint="Month plan">
        <Input
          type="number"
          min={0}
          step={100}
          inputMode="numeric"
          value={monthlyDraft}
          onChange={(e) => setMonthlyDraft(e.target.value)}
          onKeyDown={onEnter}
          className="h-12 pl-7 font-display text-xl bg-background/60 text-accent border-[color-mix(in_oklab,var(--accent)_40%,var(--border))]"
          placeholder="10000"
        />
      </Field>
      <Field label="Average Commission" prefix="$" hint="Company avg when unset">
        <Input
          type="number"
          min={1}
          step={10}
          inputMode="numeric"
          value={commDraft}
          onChange={(e) => setCommDraft(e.target.value)}
          onKeyDown={onEnter}
          className="h-12 pl-7 font-display text-xl bg-background/60 text-victory border-[color-mix(in_oklab,var(--victory)_40%,var(--border))]"
          placeholder="200"
        />
      </Field>
      <Button
        onClick={submit}
        disabled={saving}
        className="h-12 px-6 font-display uppercase tracking-widest bg-neon/15 hover:bg-neon/25 text-neon border border-neon/50"
        style={{ boxShadow: "0 0 16px -6px var(--neon)" }}
      >
        <Zap className="w-4 h-4 mr-2" /> Recalc
      </Button>
    </div>
  );
}

function Field({
  label,
  prefix,
  hint,
  children,
}: {
  label: string;
  prefix?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground mb-1.5 flex items-center justify-between">
        <span>{label}</span>
        {hint && <span className="opacity-70">{hint}</span>}
      </div>
      <div className="relative">
        {prefix && (
          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-display text-lg text-muted-foreground pointer-events-none">
            {prefix}
          </span>
        )}
        {children}
      </div>
    </label>
  );
}

function FunnelTile({
  label,
  value,
  sub,
  accent,
  icon,
}: {
  label: string;
  value: string;
  sub: string;
  accent: string;
  icon: React.ReactNode;
}) {
  return (
    <div
      className="relative overflow-hidden rounded-lg border p-4"
      style={{
        borderColor: `color-mix(in oklab, ${accent} 40%, var(--border))`,
        background: `color-mix(in oklab, ${accent} 6%, var(--surface))`,
        boxShadow: `0 0 18px -10px ${accent}, inset 0 0 18px -10px ${accent}`,
      }}
    >
      <div
        className="flex items-center gap-1.5 text-[10px] font-display uppercase tracking-widest"
        style={{ color: accent }}
      >
        {icon} {label}
      </div>
      <div
        className="mt-2 font-display text-3xl leading-none"
        style={{
          color: accent,
          textShadow: `0 0 16px color-mix(in oklab, ${accent} 60%, transparent)`,
        }}
      >
        {value}
      </div>
      <div className="mt-1.5 text-[10px] uppercase tracking-widest text-muted-foreground">
        {sub}
      </div>
    </div>
  );
}

/** The per-day marching orders — ONE sentence and a live progress line.
 *  The old stat trio and "N knocks to close the gap" footer were second and
 *  third copies of numbers already on this tab (P1-3); the sentence stays
 *  because it's the page compressed into an order, and it now closes its
 *  own loop with today's real knock count. */
function DailyAction({
  doorsPerDay,
  talksPerDay,
  todayDoors,
  daysLeft,
  goal,
  horizon,
  unit = "doors",
}: {
  doorsPerDay: number;
  talksPerDay: number;
  todayDoors: number;
  daysLeft: number;
  goal: number;
  horizon: Horizon;
  unit?: PlanUnit;
}) {
  const w = PLAN_WORDS[unit];
  const doors = Math.ceil(doorsPerDay);
  const talks = Math.ceil(talksPerDay);
  const pct = doors > 0 ? Math.min(1, todayDoors / doors) : 0;
  return (
    <div
      className="relative overflow-hidden rounded-lg border border-[color-mix(in_oklab,var(--accent)_50%,var(--border))] bg-[color-mix(in_oklab,var(--accent)_8%,var(--surface))] p-5"
      style={{ boxShadow: "inset 0 0 30px -10px var(--accent)" }}
    >
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 text-[10px] font-display uppercase tracking-widest text-accent">
          <Calendar className="w-3.5 h-3.5" /> Daily Action ·{" "}
          {horizon === "week" ? "Mon–Sat Plan" : "Rest of Month"}
        </div>
        <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
          {daysLeft > 0
            ? `${daysLeft} workday${daysLeft === 1 ? "" : "s"} left`
            : horizon === "week"
              ? "week complete"
              : "month complete"}
        </div>
      </div>

      <div className="mt-4 font-display text-lg md:text-xl text-foreground/90 leading-relaxed">
        To hit <span className="text-victory text-mega-victory">{formatCurrency(goal)}</span>, your
        mission today is to {w.verb}{" "}
        <span className="text-neon" style={{ textShadow: "0 0 18px var(--neon)" }}>
          {doors.toLocaleString()} {w.noun}
        </span>{" "}
        and talk to{" "}
        <span className="text-accent" style={{ textShadow: "0 0 18px var(--accent)" }}>
          {talks.toLocaleString()} people
        </span>
        .
      </div>

      <div className="mt-4">
        <NeonBar pct={pct} accent="var(--neon)" />
        <div className="mt-1.5 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
          Today ·{" "}
          <span className={todayDoors >= doors ? "text-victory" : "text-neon"}>
            {todayDoors.toLocaleString()}
          </span>{" "}
          of {doors.toLocaleString()} {w.noun}
          {todayDoors >= doors && doors > 0 && " — mission complete, keep stacking"}
        </div>
      </div>
    </div>
  );
}
