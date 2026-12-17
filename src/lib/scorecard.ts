/** The weekly CD-rep 1-on-1 scorecard vocabulary — a faithful port of the
 *  printed card (owner's canvas, ScoreCDR artboard): the rep's targets, the
 *  six musts, the mentor's Green/Yellow/Red verdict and next-step menu. Pure
 *  constants/types so the panel, the hook, and any server code share one
 *  source of truth. New vocabulary throughout (owner ask 2026-12-14):
 *  canvasser = Customer Development Rep, captain = Mentor. */

/** The three "Your numbers this week" tiles, with the printed targets. */
export const SCORECARD_NUMBERS = [
  { id: "confirmed", label: "Confirmed leads", target: "8+ a week", targetValue: 8 },
  { id: "sits", label: "Sits", target: "4+ a week", targetValue: 4 },
  { id: "sitRate", label: "Sit rate", target: "50%+", targetValue: 50 },
] as const;

/** "Your musts: check what you did every time" — ids are the jsonb keys in
 *  cd_scorecards.rep_musts, so renaming an id orphans saved checks. */
export const SCORECARD_MUSTS = [
  { id: "shifts", label: "Worked 5 of 6 shifts" },
  { id: "meeting", label: "Ready at start time for the 10 a.m. meeting" },
  { id: "roleplay", label: "Role played every day" },
  { id: "doors", label: "100+ doors a day, every door marked in Turf Invaders" },
  { id: "lead_quality", label: "Every lead: both owners, a real need, a set time" },
  { id: "clock", label: "Clocked in and out, every shift and lunch" },
] as const;
export type MustId = (typeof SCORECARD_MUSTS)[number]["id"];

export type Verdict = "green" | "yellow" | "red";
export const VERDICTS: ReadonlyArray<{
  id: Verdict;
  label: string;
  blurb: string;
  /** Tailwind classes for the pill/dot — arcade palette. */
  tone: string;
  dot: string;
}> = [
  {
    id: "green",
    label: "Green",
    blurb: "Every number and every must. Call it out.",
    tone: "text-victory border-victory/50 bg-victory/10",
    dot: "bg-victory",
  },
  {
    id: "yellow",
    label: "Yellow",
    blurb: "Missed one number or one must. Coach it: one fix.",
    tone: "text-warning border-warning/50 bg-warning/10",
    dot: "bg-warning",
  },
  {
    id: "red",
    label: "Red",
    blurb: "Missed two or more, or last week's fix not done. Open the playbook.",
    tone: "text-destructive border-destructive/50 bg-destructive/10",
    dot: "bg-destructive",
  },
];
export const verdictDef = (v: Verdict | null | undefined) =>
  VERDICTS.find((d) => d.id === v) ?? null;

export type NextStep = "call_it_out" | "coach" | "training_plan" | "comeback_plan" | "to_manager";
export const NEXT_STEPS: ReadonlyArray<{ id: NextStep; label: string }> = [
  { id: "call_it_out", label: "Call it out" },
  { id: "coach", label: "Coach" },
  { id: "training_plan", label: "Training plan" },
  { id: "comeback_plan", label: "Comeback Plan" },
  { id: "to_manager", label: "To the manager" },
];

/** One cd_scorecards row, as the app reads it (rawTable — the generated
 *  types gain the table once the migration is applied and types regenerate). */
export type ScorecardRow = {
  id: string;
  canvasser_id: string;
  week_start: string; // YYYY-MM-DD, LA Monday
  rep_confirmed_leads: number | null;
  rep_sits: number | null;
  rep_sit_rate: number | null;
  rep_musts: Partial<Record<MustId, boolean>>;
  rep_win: string | null;
  rep_blocker: string | null;
  rep_fix: string | null;
  rep_signed_at: string | null;
  mentor_id: string | null;
  last_fix_done: boolean | null;
  verdict: Verdict | null;
  mentor_help: string | null;
  next_step: NextStep | null;
  mentor_signed_at: string | null;
  created_at: string;
  updated_at: string;
};

/** The rep-half fields a rep save writes (plus the conflict keys). */
export type RepHalf = Pick<
  ScorecardRow,
  | "rep_confirmed_leads"
  | "rep_sits"
  | "rep_sit_rate"
  | "rep_musts"
  | "rep_win"
  | "rep_blocker"
  | "rep_fix"
>;

/** The mentor-half fields a mentor save writes. */
export type MentorHalf = Pick<
  ScorecardRow,
  "last_fix_done" | "verdict" | "mentor_help" | "next_step"
>;

/** Whether the rep has put ANYTHING on their half yet — the "Draft" test the
 *  mentor roster chips and the rep's own nudge banner share. */
export function repHalfTouched(row: ScorecardRow | null | undefined): boolean {
  return (
    !!row &&
    (row.rep_signed_at !== null ||
      row.rep_confirmed_leads !== null ||
      row.rep_sits !== null ||
      !!row.rep_win ||
      !!row.rep_blocker ||
      !!row.rep_fix ||
      Object.keys(row.rep_musts ?? {}).length > 0)
  );
}

/** Whole-percent sit rate (sits ÷ confirmed leads), null until a lead lands. */
export function sitRatePercent(
  sits: number | null | undefined,
  confirmed: number | null | undefined,
): number | null {
  if (!confirmed || confirmed <= 0) return null;
  return Math.round(((sits ?? 0) / confirmed) * 1000) / 10;
}
