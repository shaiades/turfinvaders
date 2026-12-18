import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, PenLine } from "lucide-react";
import { ArcadePanel, TeamBadge } from "@/components/arcade";
import { useDispatchRoster, useDispatchVans } from "@/hooks/useFleetRoster";
import { useVanScorecards } from "@/hooks/useScorecard";
import { addDaysISO, dateFromISO, laWeekStartISO } from "@/lib/dates";
import { repHalfTouched, verdictDef, type ScorecardRow } from "@/lib/scorecard";

/**
 * The weekly 1-on-1 tracker (owner asks 2026-12-15): one row per CD Rep
 * showing where this week's scorecard stands — rep half not started / draft /
 * signed, and the mentor's verdict + sign-off. Tap a row to open that rep's
 * profile, where the full scorecard lives (top of the page).
 *
 * teamId set  — a mentor's own van, flat list (captain dashboard).
 * teamId null — the whole company grouped by van (owner/office 1-on-1s tab).
 * RLS scopes the card reads server-side either way; the roster filter here is
 * presentation only.
 */
export function MentorOneOnOnes({ teamId }: { teamId: string | null }) {
  const currentWeek = laWeekStartISO();
  const [weekStartISO, setWeekStartISO] = useState(currentWeek);
  const allVans = teamId === null;

  const roster = useDispatchRoster();
  const vans = useDispatchVans({ enabled: allVans });
  const members = useMemo(() => {
    const profiles = roster.data?.profiles ?? [];
    const rolesByUser = roster.data?.rolesByUser ?? new Map<string, string[]>();
    return profiles
      .filter(
        (p) =>
          (allVans || p.team_id === teamId) &&
          p.is_active !== false &&
          !p.is_placeholder &&
          (rolesByUser.get(p.id) ?? []).includes("canvasser"),
      )
      .map((p) => ({ id: p.id, name: p.display_name ?? "Unknown", teamId: p.team_id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [roster.data, teamId, allVans]);

  const cards = useVanScorecards(
    members.map((m) => m.id),
    weekStartISO,
  );
  const cardByRep = useMemo(() => {
    const map = new Map<string, ScorecardRow>();
    for (const row of cards.data ?? []) map.set(row.canvasser_id, row);
    return map;
  }, [cards.data]);

  // The company-wide view says "no reps yet" out loud; a mentor's own panel
  // stays silent until the van has CD Reps (DayOffQueue pattern).
  if (members.length === 0 && !allVans) return null;

  const signedOff = members.filter((m) => cardByRep.get(m.id)?.mentor_signed_at).length;

  // All-vans mode groups by van, name-ordered, unassigned last.
  const groups = allVans
    ? [
        ...(vans.data ?? [])
          .map((v) => ({
            key: v.id,
            name: v.name,
            color: v.color ?? "#10b981",
            members: members.filter((m) => m.teamId === v.id),
          }))
          .filter((g) => g.members.length > 0),
        ...(() => {
          const vanIds = new Set((vans.data ?? []).map((v) => v.id));
          const stray = members.filter((m) => !m.teamId || !vanIds.has(m.teamId));
          return stray.length > 0
            ? [{ key: "unassigned", name: "No van", color: "#6b7280", members: stray }]
            : [];
        })(),
      ]
    : [{ key: teamId ?? "van", name: null, color: null, members }];

  return (
    <ArcadePanel
      title="Weekly 1-on-1s"
      info={
        allVans
          ? "Every CD Rep in the company, by van: whether their half of the scorecard is in, and whether their mentor signed off the 1-on-1. Tap a rep to open their card."
          : "One row per CD Rep on your van: whether their half of the scorecard is in, and whether you've signed off the 1-on-1. Tap a rep to open their card."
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
      <div className="space-y-4">
        <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
          {signedOff} of {members.length} signed off
        </div>
        {members.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No active CD Reps on the roster yet — rows appear as reps are activated.
          </p>
        ) : (
          groups.map((g) => (
            <div key={g.key} className="space-y-1.5">
              {g.name && (
                <div className="flex items-center gap-2 pt-1">
                  <TeamBadge name={g.name} color={g.color ?? "#10b981"} />
                  <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                    {g.members.filter((m) => cardByRep.get(m.id)?.mentor_signed_at).length} of{" "}
                    {g.members.length} signed off
                  </span>
                </div>
              )}
              <ul className="space-y-1.5">
                {g.members.map((m) => {
                  const row = cardByRep.get(m.id) ?? null;
                  return (
                    <li key={m.id}>
                      <Link
                        to="/canvassers/$canvasserId"
                        params={{ canvasserId: m.id }}
                        className="flex items-center gap-3 min-h-11 rounded-md border border-border/60 px-3 py-2 hover:border-neon/50 transition-colors"
                      >
                        <span className="flex-1 min-w-0 truncate text-sm text-foreground">
                          {m.name}
                        </span>
                        <RepHalfChip row={row} />
                        <MentorChip row={row} />
                        <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
    </ArcadePanel>
  );
}

/** Where the rep's top half stands: not started / draft / signed. */
function RepHalfChip({ row }: { row: ScorecardRow | null }) {
  const [label, tone] = row?.rep_signed_at
    ? ["Rep ✓", "text-victory border-victory/50 bg-victory/10"]
    : repHalfTouched(row)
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
