import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, PenLine } from "lucide-react";
import { ArcadePanel } from "@/components/arcade";
import { useDispatchRoster } from "@/hooks/useFleetRoster";
import { useVanScorecards } from "@/hooks/useScorecard";
import { addDaysISO, dateFromISO, laWeekStartISO } from "@/lib/dates";
import { verdictDef, type ScorecardRow } from "@/lib/scorecard";

/**
 * The mentor's weekly 1-on-1 tracker (owner ask 2026-12-15): one row per CD
 * Rep on the van showing where this week's scorecard stands — rep half not
 * started / draft / signed, and the mentor's verdict + sign-off. Tap a row to
 * open that rep's profile, where the full scorecard panel lives. Week
 * chevrons look back at past weeks. RLS already scopes the cards to the
 * mentor's own van; the roster filter here is presentation only.
 */
export function MentorOneOnOnes({ teamId }: { teamId: string }) {
  const currentWeek = laWeekStartISO();
  const [weekStartISO, setWeekStartISO] = useState(currentWeek);

  const roster = useDispatchRoster();
  const members = useMemo(() => {
    const profiles = roster.data?.profiles ?? [];
    const rolesByUser = roster.data?.rolesByUser ?? new Map<string, string[]>();
    return profiles
      .filter(
        (p) =>
          p.team_id === teamId &&
          p.is_active !== false &&
          !p.is_placeholder &&
          (rolesByUser.get(p.id) ?? []).includes("canvasser"),
      )
      .map((p) => ({ id: p.id, name: p.display_name ?? "Unknown" }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [roster.data, teamId]);

  const cards = useVanScorecards(
    members.map((m) => m.id),
    weekStartISO,
  );
  const cardByRep = useMemo(() => {
    const map = new Map<string, ScorecardRow>();
    for (const row of cards.data ?? []) map.set(row.canvasser_id, row);
    return map;
  }, [cards.data]);

  // Silent until the van actually has CD Reps (same pattern as DayOffQueue).
  if (members.length === 0) return null;

  const signedOff = members.filter((m) => cardByRep.get(m.id)?.mentor_signed_at).length;

  return (
    <ArcadePanel
      title="Weekly 1-on-1s"
      info="One row per CD Rep on your van: whether their half of the scorecard is in, and whether you've signed off the 1-on-1. Tap a rep to open their card."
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
            {fmtWeek(weekStartISO)}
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
      <div className="space-y-2">
        <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
          {signedOff} of {members.length} signed off
        </div>
        <ul className="space-y-1.5">
          {members.map((m) => {
            const row = cardByRep.get(m.id) ?? null;
            return (
              <li key={m.id}>
                <Link
                  to="/canvassers/$canvasserId"
                  params={{ canvasserId: m.id }}
                  className="flex items-center gap-3 min-h-11 rounded-md border border-border/60 px-3 py-2 hover:border-neon/50 transition-colors"
                >
                  <span className="flex-1 min-w-0 truncate text-sm text-foreground">{m.name}</span>
                  <RepHalfChip row={row} />
                  <MentorChip row={row} />
                  <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </ArcadePanel>
  );
}

/** Where the rep's top half stands: not started / draft / signed. */
function RepHalfChip({ row }: { row: ScorecardRow | null }) {
  const repTouched =
    !!row &&
    (row.rep_signed_at !== null ||
      row.rep_confirmed_leads !== null ||
      row.rep_sits !== null ||
      !!row.rep_win ||
      !!row.rep_blocker ||
      !!row.rep_fix ||
      Object.keys(row.rep_musts ?? {}).length > 0);
  const [label, tone] = row?.rep_signed_at
    ? ["Rep ✓", "text-victory border-victory/50 bg-victory/10"]
    : repTouched
      ? ["Draft", "text-warning border-warning/50 bg-warning/10"]
      : ["Not started", "text-muted-foreground border-border"];
  return (
    <span
      className={`shrink-0 text-[9px] font-display uppercase tracking-widest px-1.5 py-0.5 rounded border ${tone}`}
    >
      {label}
    </span>
  );
}

/** The mentor's side: verdict dot + signed-off, or what's still owed. */
function MentorChip({ row }: { row: ScorecardRow | null }) {
  const v = verdictDef(row?.verdict);
  if (row?.mentor_signed_at) {
    return (
      <span className="shrink-0 inline-flex items-center gap-1.5 text-[9px] font-display uppercase tracking-widest px-1.5 py-0.5 rounded border border-victory/50 text-victory bg-victory/10">
        <span
          className={`w-2 h-2 rounded-full border border-border ${v?.dot ?? "bg-transparent"}`}
        />
        Signed off
      </span>
    );
  }
  return (
    <span className="shrink-0 inline-flex items-center gap-1.5 text-[9px] font-display uppercase tracking-widest px-1.5 py-0.5 rounded border border-border text-muted-foreground">
      <PenLine className="w-3 h-3" />
      To sign
    </span>
  );
}

function fmtWeek(weekStartISO: string): string {
  const d = dateFromISO(weekStartISO);
  return `Wk of ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}
