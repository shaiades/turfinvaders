import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, PenLine, History } from "lucide-react";
import { ArcadePanel } from "@/components/arcade";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { isManagerRole } from "@/lib/role-policy";
import { addDaysISO, dateFromISO, laWeekStartISO } from "@/lib/dates";
import { summarizeWeek, useAttendanceRange } from "@/hooks/useAttendance";
import {
  NEXT_STEPS,
  SCORECARD_MUSTS,
  VERDICTS,
  repHalfTouched,
  sitRatePercent,
  verdictDef,
  type MentorHalf,
  type MustId,
  type NextStep,
  type RepHalf,
  type ScorecardRow,
  type Verdict,
} from "@/lib/scorecard";
import {
  useReopenScorecard,
  useSaveScorecard,
  useScorecardHistory,
  useScorecardPrefill,
  useWeeklyConfirmed,
} from "@/hooks/useScorecard";

/**
 * The weekly 1-on-1 scorecard (owner ask 2026-12-14) — the paper sheet the
 * Customer Development Rep filled out before meeting their mentor, now a
 * living record. Top half = the rep's (numbers prefilled from the app, the
 * six musts, win / blocker / fix); bottom half = the mentor's, filled in the
 * 1-on-1 (last week's fix done, Green/Yellow/Red verdict, how they'll help,
 * what happens next). Signing stamps a timestamp; once the mentor signs, the
 * week locks for the rep (DB trigger enforces both rules).
 *
 * mode "rep"    — the rep's own card (Mission ▸ 1-on-1): top half editable.
 * mode "mentor" — a mentor/manager on the rep's profile: bottom half editable.
 * Visibility is RLS-scoped: reps their own, mentors their van, managers all.
 */
export function ScorecardPanel({
  canvasserId,
  displayName,
  mode,
  readOnly = false,
}: {
  canvasserId: string;
  displayName?: string | null;
  mode: "rep" | "mentor";
  readOnly?: boolean;
}) {
  const { user, role } = useAuth();
  const currentWeek = laWeekStartISO();
  const [weekStartISO, setWeekStartISO] = useState(currentWeek);

  const historyQ = useScorecardHistory(canvasserId);
  const history = useMemo(() => historyQ.data ?? [], [historyQ.data]);
  const row = history.find((r) => r.week_start === weekStartISO) ?? null;
  const prevRow = history.find((r) => r.week_start === addDaysISO(weekStartISO, -7)) ?? null;

  const canEditRep =
    mode === "rep" && !readOnly && user?.id === canvasserId && !row?.mentor_signed_at;
  const canEditMentor =
    mode === "mentor" && !readOnly && user?.id !== canvasserId && isManagerRole(role);

  const weekLabel = fmtWeek(weekStartISO);

  return (
    <ArcadePanel
      title="Weekly 1-on-1 Scorecard"
      info={
        mode === "rep"
          ? "Fill in your half before your 1-on-1. Your mentor fills the bottom half with you — then it's on record, week after week."
          : `${displayName ?? "This CD rep"} fills the top half before the 1-on-1. You fill the bottom half with them in the meeting.`
      }
      action={
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous week"
            onClick={() => setWeekStartISO((w) => addDaysISO(w, -7))}
            className="h-11 w-11 md:h-8 md:w-8 flex items-center justify-center rounded-md border border-border text-muted-foreground hover:text-neon hover:border-neon/60 transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-[11px] font-display uppercase tracking-widest text-foreground whitespace-nowrap px-1">
            {weekLabel}
          </span>
          <button
            type="button"
            aria-label="Next week"
            disabled={weekStartISO >= currentWeek}
            onClick={() => setWeekStartISO((w) => addDaysISO(w, 7))}
            className="h-11 w-11 md:h-8 md:w-8 flex items-center justify-center rounded-md border border-border text-muted-foreground hover:text-neon hover:border-neon/60 transition-colors disabled:opacity-30 disabled:hover:text-muted-foreground disabled:hover:border-border"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        <RepHalf
          key={`rep:${weekStartISO}:${row?.id ?? "new"}`}
          canvasserId={canvasserId}
          weekStartISO={weekStartISO}
          row={row}
          editable={canEditRep}
        />
        <MentorSection
          key={`mentor:${weekStartISO}:${row?.id ?? "new"}`}
          canvasserId={canvasserId}
          weekStartISO={weekStartISO}
          row={row}
          prevFix={prevRow?.rep_fix ?? null}
          history={history}
          editable={canEditMentor}
          mentorId={user?.id ?? ""}
        />
        <HistoryList history={history} selected={weekStartISO} onSelect={setWeekStartISO} />
      </div>
    </ArcadePanel>
  );
}

// ── The rep's nudge banner ───────────────────────────────────────────────────

/** One always-visible line on Mission telling the rep where THIS week's
 *  1-on-1 card stands, tappable straight to the 1-on-1 tab (owner ask
 *  2026-12-15: the form was invisible behind the 4th tab). Rides the same
 *  cached history query as the panel, so it costs no extra fetch. */
export function ScorecardNudge({
  canvasserId,
  onOpen,
  hidden = false,
}: {
  canvasserId: string;
  onOpen: () => void;
  /** Hide while the 1-on-1 tab itself is open — the banner would be noise. */
  hidden?: boolean;
}) {
  const historyQ = useScorecardHistory(canvasserId);
  const week = laWeekStartISO();
  const row = (historyQ.data ?? []).find((r) => r.week_start === week) ?? null;

  if (hidden || historyQ.isPending) return null;

  const v = verdictDef(row?.verdict);
  const state: { label: string; cta: string | null; tone: string; dot?: string } =
    row?.mentor_signed_at
      ? {
          label: "This week's 1-on-1 is signed off",
          cta: null,
          tone: "border-border text-muted-foreground",
          dot: v?.dot,
        }
      : row?.rep_signed_at
        ? {
            label: "Your half is in — your mentor signs off in your 1-on-1",
            cta: "View",
            tone: "border-victory/50 bg-victory/5 text-victory",
          }
        : repHalfTouched(row)
          ? {
              label: "Your 1-on-1 half is started — finish and sign it",
              cta: "Finish",
              tone: "border-warning/50 bg-warning/5 text-warning",
            }
          : {
              label: "Weekly 1-on-1 — fill in your half before you sit down with your mentor",
              cta: "Start",
              tone: "border-neon/50 bg-neon/5 text-neon",
            };

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full min-h-11 flex items-center gap-3 rounded-md border px-3 py-2 text-left transition-colors hover:border-neon ${state.tone}`}
    >
      {state.dot ? (
        <span className={`w-2.5 h-2.5 shrink-0 rounded-full border border-border ${state.dot}`} />
      ) : (
        <PenLine className="w-4 h-4 shrink-0" />
      )}
      <span className="flex-1 min-w-0 text-xs font-semibold">{state.label}</span>
      {state.cta && (
        <span className="shrink-0 text-[10px] font-display uppercase tracking-widest">
          {state.cta} →
        </span>
      )}
      <ChevronRight className="w-4 h-4 shrink-0" />
    </button>
  );
}

// ── Rep half ─────────────────────────────────────────────────────────────────

function RepHalf({
  canvasserId,
  weekStartISO,
  row,
  editable,
}: {
  canvasserId: string;
  weekStartISO: string;
  row: ScorecardRow | null;
  editable: boolean;
}) {
  const prefillQ = useScorecardPrefill(editable ? canvasserId : undefined, weekStartISO);
  const save = useSaveScorecard(canvasserId, weekStartISO);
  const attendanceQ = useAttendanceRange(weekStartISO, addDaysISO(weekStartISO, 5), canvasserId);
  const attendanceSummary = summarizeWeek(attendanceQ.data ?? []);

  // Draft state seeded from the saved row; app numbers fill the gaps so a
  // fresh card is one glance + three text boxes, not data entry.
  const [confirmed, setConfirmed] = useState<string>(
    row?.rep_confirmed_leads != null ? String(row.rep_confirmed_leads) : "",
  );
  const [sits, setSits] = useState<string>(row?.rep_sits != null ? String(row.rep_sits) : "");
  const [musts, setMusts] = useState<Partial<Record<MustId, boolean>>>(row?.rep_musts ?? {});
  const [win, setWin] = useState(row?.rep_win ?? "");
  const [blocker, setBlocker] = useState(row?.rep_blocker ?? "");
  const [fix, setFix] = useState(row?.rep_fix ?? "");

  const appConfirmed = prefillQ.data?.confirmed;
  const appSits = prefillQ.data?.sits;
  const confirmedN = confirmed === "" ? (appConfirmed ?? null) : clampInt(confirmed);
  const sitsN = sits === "" ? (appSits ?? null) : clampInt(sits);
  const rate = sitRatePercent(sitsN, confirmedN);

  const fields: RepHalf = {
    rep_confirmed_leads: confirmedN,
    rep_sits: sitsN,
    rep_sit_rate: rate,
    rep_musts: musts,
    rep_win: win.trim() || null,
    rep_blocker: blocker.trim() || null,
    rep_fix: fix.trim() || null,
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-display uppercase tracking-widest rounded px-2 py-0.5 bg-neon/15 text-neon border border-neon/40">
          CD Rep
        </span>
        <span className="text-xs text-muted-foreground">Fill this in before your 1-on-1</span>
        {row?.rep_signed_at && (
          <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-victory">
            <PenLine className="w-3 h-3" /> Signed {fmtDay(row.rep_signed_at)}
          </span>
        )}
      </div>

      {/* Your numbers this week */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <NumberTile
          label="Confirmed leads"
          target="8+ a week"
          value={confirmed}
          appValue={appConfirmed}
          editable={editable}
          saved={row?.rep_confirmed_leads}
          onChange={setConfirmed}
        />
        <NumberTile
          label="Sits"
          target="4+ a week"
          value={sits}
          appValue={appSits}
          editable={editable}
          saved={row?.rep_sits}
          onChange={setSits}
        />
        <div className="rounded-md border border-border bg-surface p-3 flex flex-col gap-1">
          <span className="text-xs font-semibold text-foreground">Sit rate</span>
          <span className="text-[11px] text-muted-foreground">Target: 50%+</span>
          <span className="text-xl font-display text-neon">
            {editable
              ? rate != null
                ? `${rate}%`
                : "—"
              : row?.rep_sit_rate != null
                ? `${row.rep_sit_rate}%`
                : "—"}
          </span>
        </div>
      </div>

      {/* The six musts */}
      <div>
        <p className="text-xs font-semibold text-foreground mb-2">
          Your musts — check what you did every time
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          {SCORECARD_MUSTS.map((m) => {
            const on = !!musts[m.id];
            const display = editable ? on : !!row?.rep_musts?.[m.id];
            return (
              <button
                key={m.id}
                type="button"
                disabled={!editable}
                onClick={() => setMusts((prev) => ({ ...prev, [m.id]: !prev[m.id] }))}
                className={`min-h-11 md:min-h-9 flex items-center gap-3 rounded-md border px-3 py-2 text-left text-sm transition-colors ${
                  display
                    ? "border-victory/50 bg-victory/10 text-foreground"
                    : "border-border bg-surface text-muted-foreground"
                } ${editable ? "hover:border-neon/60" : "cursor-default"}`}
              >
                <span
                  aria-hidden
                  className={`w-4 h-4 shrink-0 rounded-sm border flex items-center justify-center text-[10px] ${
                    display ? "border-victory bg-victory text-background" : "border-border"
                  }`}
                >
                  {display ? "✓" : ""}
                </span>
                {m.label}
              </button>
            );
          })}
        </div>
        {/* What the clock says (attendance engine, 2026-12-18) — keeps the
            self-reported "shifts"/"clock" musts honest without blocking them. */}
        {attendanceSummary && attendanceSummary.scored > 0 && (
          <p className="mt-2 text-[11px] md:text-xs text-muted-foreground">
            Clock check: worked {attendanceSummary.worked} day
            {attendanceSummary.worked === 1 ? "" : "s"} this week
            {attendanceSummary.late > 0 && (
              <span className="text-warning"> · {attendanceSummary.late} late</span>
            )}
            {attendanceSummary.absent > 0 && (
              <span className="text-destructive"> · {attendanceSummary.absent} no-show</span>
            )}
            {attendanceSummary.excused > 0 && <span> · {attendanceSummary.excused} excused</span>}
          </p>
        )}
      </div>

      {/* Win / blocker / fix */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <FreeText
          label="My win this week"
          value={editable ? win : (row?.rep_win ?? "")}
          editable={editable}
          onChange={setWin}
        />
        <FreeText
          label="What got in the way"
          value={editable ? blocker : (row?.rep_blocker ?? "")}
          editable={editable}
          onChange={setBlocker}
        />
        <FreeText
          label="My one fix next week"
          value={editable ? fix : (row?.rep_fix ?? "")}
          editable={editable}
          onChange={setFix}
        />
      </div>

      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate({ half: "rep", fields, sign: true })}
            className="min-h-11 md:min-h-9 rounded-md border border-neon/50 bg-neon/10 px-4 text-xs font-display uppercase tracking-widest text-neon hover:bg-neon/20 transition-colors disabled:opacity-50"
          >
            {row?.rep_signed_at ? "Update & re-sign" : "Sign & submit my half"}
          </button>
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate({ half: "rep", fields })}
            className="min-h-11 md:min-h-9 rounded-md border border-border px-4 text-xs font-display uppercase tracking-widest text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
          >
            Save draft
          </button>
          {save.isError && (
            <span className="text-[11px] text-destructive">
              Couldn't save — {(save.error as Error).message}
            </span>
          )}
          {save.isSuccess && !save.isPending && (
            <span className="text-[11px] text-victory">Saved.</span>
          )}
        </div>
      )}
      {!editable && !row && (
        <p className="text-xs text-muted-foreground">Nothing filled in for this week yet.</p>
      )}
    </section>
  );
}

function NumberTile({
  label,
  target,
  value,
  appValue,
  saved,
  editable,
  onChange,
}: {
  label: string;
  target: string;
  value: string;
  appValue: number | undefined;
  saved: number | null | undefined;
  editable: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div className="rounded-md border border-border bg-surface p-3 flex flex-col gap-1">
      <span className="text-xs font-semibold text-foreground">{label}</span>
      <span className="text-[11px] text-muted-foreground">Target: {target}</span>
      {editable ? (
        <>
          <Input
            type="number"
            inputMode="numeric"
            min={0}
            max={999}
            value={value}
            placeholder={appValue != null ? String(appValue) : "0"}
            onChange={(e) => onChange(e.target.value)}
            className="h-11 md:h-9"
          />
          {appValue != null && (
            <span className="text-[10px] text-muted-foreground">
              Turf Invaders counts {appValue} — leave blank to use it.
            </span>
          )}
        </>
      ) : (
        <span className="text-xl font-display text-neon">{saved ?? "—"}</span>
      )}
    </div>
  );
}

function FreeText({
  label,
  value,
  editable,
  onChange,
}: {
  label: string;
  value: string;
  editable: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-foreground">{label}</span>
      {editable ? (
        <Textarea
          value={value}
          maxLength={500}
          rows={2}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <p className="text-sm text-muted-foreground min-h-[1.5rem] whitespace-pre-wrap">
          {value || "—"}
        </p>
      )}
    </div>
  );
}

// ── Mentor half ──────────────────────────────────────────────────────────────

function MentorSection({
  canvasserId,
  weekStartISO,
  row,
  prevFix,
  history,
  editable,
  mentorId,
}: {
  canvasserId: string;
  weekStartISO: string;
  row: ScorecardRow | null;
  prevFix: string | null;
  history: ScorecardRow[];
  editable: boolean;
  mentorId: string;
}) {
  const save = useSaveScorecard(canvasserId, weekStartISO);
  const reopen = useReopenScorecard(canvasserId);
  const weeklyConfirmedQ = useWeeklyConfirmed(canvasserId, weekStartISO);
  const [fixDone, setFixDone] = useState<boolean | null>(row?.last_fix_done ?? null);
  const [verdict, setVerdict] = useState<Verdict | null>(row?.verdict ?? null);
  const [help, setHelp] = useState(row?.mentor_help ?? "");
  const [nextStep, setNextStep] = useState<NextStep | null>(row?.next_step ?? null);

  const fields: MentorHalf = {
    last_fix_done: fixDone,
    verdict,
    mentor_help: help.trim() || null,
    next_step: nextStep,
  };

  // The printed card's "Last 4 weeks" circles — the four weeks before this one.
  const dots = [-4, -3, -2, -1].map((n) => {
    const ws = addDaysISO(weekStartISO, n * 7);
    return { ws, verdict: history.find((r) => r.week_start === ws)?.verdict ?? null };
  });

  const vDisplay = editable ? verdict : (row?.verdict ?? null);
  const fixDisplay = editable ? fixDone : (row?.last_fix_done ?? null);

  // The governor, computed (role cards: 4 confirmed/week is the line; week 1
  // under → Coach, week 2 → Comeback Plan, week 3 → the seat). Streak counts
  // COMPLETED weeks walking back from the one before the selected week —
  // the selected week is still being played.
  const series = weeklyConfirmedQ.data ?? [];
  let underStreak = 0;
  for (let i = series.length - 2; i >= 0; i--) {
    if (series[i].confirmed < 4) underStreak++;
    else break;
  }
  const governor =
    series.length === 0
      ? null
      : underStreak === 0
        ? null
        : underStreak === 1
          ? { label: "Week 1 under the line — governor says: Coach.", tone: "text-warning border-warning/50 bg-warning/10" }
          : underStreak === 2
            ? { label: "Week 2 under the line — governor says: Comeback Plan.", tone: "text-warning border-warning/50 bg-warning/10" }
            : { label: `Week ${underStreak} under the line — governor says: seat decision. Take it to the manager.`, tone: "text-destructive border-destructive/50 bg-destructive/10" };
  const maxConfirmed = Math.max(8, ...series.map((w) => w.confirmed));

  return (
    <section className="space-y-3 rounded-md border border-border/70 bg-background/40 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[10px] font-display uppercase tracking-widest rounded px-2 py-0.5 bg-accent/15 text-accent border border-accent/40">
          Mentor
        </span>
        <span className="text-xs text-muted-foreground">Filled in together in the 1-on-1</span>
        <span className="ml-auto flex items-center gap-1.5" title="Last 4 weeks">
          <span className="text-[10px] text-muted-foreground uppercase tracking-widest">
            Last 4 wks
          </span>
          {dots.map((d) => (
            <span
              key={d.ws}
              title={`${fmtWeek(d.ws)}: ${verdictDef(d.verdict)?.label ?? "no card"}`}
              className={`w-3 h-3 rounded-full border border-border ${verdictDef(d.verdict)?.dot ?? "bg-transparent"}`}
            />
          ))}
        </span>
      </div>

      {/* The 13-week trend + the governor, computed. Bars are confirmed leads
          per week; the dotted line is the role cards' 4-a-week promotion
          pace. The last bar is the selected (usually still-live) week. */}
      {series.length > 0 && (
        <div>
          <div className="flex items-end gap-[3px] h-12" title="Confirmed leads, last 13 weeks">
            {series.map((w) => (
              <span
                key={w.weekStart}
                title={`${fmtWeek(w.weekStart)}: ${w.confirmed} confirmed`}
                className={`flex-1 rounded-sm ${
                  w.confirmed >= 4 ? "bg-victory/70" : "bg-destructive/60"
                }`}
                style={{ height: `${Math.max(8, (w.confirmed / maxConfirmed) * 100)}%` }}
              />
            ))}
          </div>
          <p className="mt-1 text-[10px] text-muted-foreground">
            Confirmed per week · green = at or above the 4-a-week line · newest right
          </p>
          {governor && (
            <p className={`mt-2 rounded border px-2 py-1.5 text-xs font-medium ${governor.tone}`}>
              {governor.label}
            </p>
          )}
        </div>
      )}

      {/* Last week's fix */}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-xs font-semibold text-foreground">Last week's fix done?</span>
        {prevFix && <span className="text-xs text-muted-foreground italic">"{prevFix}"</span>}
        {editable ? (
          <span className="flex gap-2">
            {([true, false] as const).map((v) => (
              <button
                key={String(v)}
                type="button"
                onClick={() => setFixDone((cur) => (cur === v ? null : v))}
                className={`min-h-11 md:min-h-8 rounded-full border px-4 text-xs font-semibold transition-colors ${
                  fixDone === v
                    ? v
                      ? "border-victory/60 bg-victory/15 text-victory"
                      : "border-destructive/60 bg-destructive/15 text-destructive"
                    : "border-border text-muted-foreground hover:border-neon/60"
                }`}
              >
                {v ? "Yes" : "No"}
              </button>
            ))}
          </span>
        ) : (
          <span className="text-sm text-foreground">
            {fixDisplay == null ? "—" : fixDisplay ? "Yes" : "No"}
          </span>
        )}
      </div>

      {/* The verdict */}
      <div>
        <p className="text-xs font-semibold text-foreground mb-2">The verdict</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {VERDICTS.map((v) => {
            const active = vDisplay === v.id;
            return (
              <button
                key={v.id}
                type="button"
                disabled={!editable}
                onClick={() => setVerdict((cur) => (cur === v.id ? null : v.id))}
                className={`min-h-11 rounded-md border p-2.5 text-left transition-colors ${
                  active ? v.tone : "border-border bg-surface"
                } ${editable ? "hover:border-neon/60" : "cursor-default"} ${
                  !active && !editable ? "opacity-50" : ""
                }`}
              >
                <span className={`block text-sm font-semibold ${active ? "" : "text-foreground"}`}>
                  {v.label}
                </span>
                <span className="block text-[11px] text-muted-foreground leading-snug">
                  {v.blurb}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* How I'll help */}
      <div className="flex flex-col gap-1">
        <span className="text-xs font-semibold text-foreground">
          How I'll help you hit your fix
        </span>
        {editable ? (
          <Textarea
            value={help}
            maxLength={500}
            rows={2}
            onChange={(e) => setHelp(e.target.value)}
          />
        ) : (
          <p className="text-sm text-muted-foreground min-h-[1.5rem] whitespace-pre-wrap">
            {row?.mentor_help || "—"}
          </p>
        )}
      </div>

      {/* What happens next */}
      <div>
        <p className="text-xs font-semibold text-foreground mb-2">What happens next</p>
        <div className="flex flex-wrap gap-2">
          {NEXT_STEPS.map((s) => {
            const active = (editable ? nextStep : row?.next_step) === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={!editable}
                onClick={() => setNextStep((cur) => (cur === s.id ? null : s.id))}
                className={`min-h-11 md:min-h-8 rounded-full border px-4 text-xs font-semibold transition-colors ${
                  active
                    ? "border-neon/60 bg-neon/15 text-neon"
                    : "border-border text-muted-foreground"
                } ${editable ? "hover:border-neon/60" : "cursor-default"} ${
                  !active && !editable ? "opacity-50" : ""
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
      </div>

      {row?.mentor_signed_at && (
        <p className="flex flex-wrap items-center gap-2 text-[11px] text-victory">
          <span className="inline-flex items-center gap-1">
            <PenLine className="w-3 h-3" /> Mentor signed {fmtDay(row.mentor_signed_at)} — the week
            is locked for the rep.
          </span>
          {editable && (
            <button
              type="button"
              disabled={reopen.isPending}
              onClick={() => reopen.mutate(row.id)}
              className="min-h-11 md:min-h-7 rounded-full border border-border px-3 text-[10px] font-display uppercase tracking-widest text-muted-foreground hover:text-warning hover:border-warning/60 transition-colors disabled:opacity-50"
            >
              Reopen for the rep
            </button>
          )}
          {reopen.isError && (
            <span className="text-destructive">
              Couldn't reopen — {(reopen.error as Error).message}
            </span>
          )}
        </p>
      )}

      {editable && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate({ half: "mentor", fields, mentorId, sign: true })}
            className="min-h-11 md:min-h-9 rounded-md border border-accent/50 bg-accent/10 px-4 text-xs font-display uppercase tracking-widest text-accent hover:bg-accent/20 transition-colors disabled:opacity-50"
          >
            {row?.mentor_signed_at ? "Update & re-sign" : "Sign off the 1-on-1"}
          </button>
          <button
            type="button"
            disabled={save.isPending}
            onClick={() => save.mutate({ half: "mentor", fields, mentorId })}
            className="min-h-11 md:min-h-9 rounded-md border border-border px-4 text-xs font-display uppercase tracking-widest text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
          >
            Save draft
          </button>
          {save.isError && (
            <span className="text-[11px] text-destructive">
              Couldn't save — {(save.error as Error).message}
            </span>
          )}
          {save.isSuccess && !save.isPending && (
            <span className="text-[11px] text-victory">Saved.</span>
          )}
        </div>
      )}
    </section>
  );
}

// ── History ──────────────────────────────────────────────────────────────────

function HistoryList({
  history,
  selected,
  onSelect,
}: {
  history: ScorecardRow[];
  selected: string;
  onSelect: (ws: string) => void;
}) {
  const past = history.filter((r) => r.week_start !== selected);
  if (past.length === 0) return null;
  return (
    <section>
      <p className="flex items-center gap-1.5 text-[10px] font-display uppercase tracking-widest text-muted-foreground mb-2">
        <History className="w-3 h-3" /> Past 1-on-1s
      </p>
      <div className="space-y-1.5">
        {past.slice(0, 12).map((r) => {
          const v = verdictDef(r.verdict);
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => onSelect(r.week_start)}
              className="w-full min-h-11 md:min-h-9 flex items-center gap-3 rounded-md border border-border bg-surface px-3 py-2 text-left text-xs hover:border-neon/60 transition-colors"
            >
              <span
                className={`w-3 h-3 shrink-0 rounded-full border border-border ${v?.dot ?? "bg-transparent"}`}
                title={v?.label ?? "No verdict yet"}
              />
              <span className="font-semibold text-foreground whitespace-nowrap">
                {fmtWeek(r.week_start)}
              </span>
              <span className="text-muted-foreground truncate">
                {r.rep_confirmed_leads ?? "—"} leads · {r.rep_sits ?? "—"} sits
                {r.rep_fix ? ` · fix: ${r.rep_fix}` : ""}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ── Small helpers ────────────────────────────────────────────────────────────

function clampInt(v: string): number | null {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return null;
  return Math.min(999, Math.max(0, n));
}

function fmtWeek(weekStartISO: string): string {
  const d = dateFromISO(weekStartISO);
  return `Wk of ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

function fmtDay(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
