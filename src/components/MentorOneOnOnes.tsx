import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Check, ChevronDown, ChevronLeft, ChevronRight, PenLine, X } from "lucide-react";
import { ArcadePanel, TeamBadge } from "@/components/arcade";
import { useDispatchRoster, useDispatchVans } from "@/hooks/useFleetRoster";
import { useVanScorecards } from "@/hooks/useScorecard";
import { addDaysISO, dateFromISO, laWeekStartISO } from "@/lib/dates";
import {
  NEXT_STEPS,
  SCORECARD_MUSTS,
  SCORECARD_NUMBERS,
  repHalfTouched,
  verdictDef,
  type ScorecardRow,
} from "@/lib/scorecard";
import { cn } from "@/lib/utils";

/**
 * The weekly 1-on-1 tracker (owner asks 2026-12-15): one row per CD Rep
 * showing where this week's scorecard stands — rep half not started / draft /
 * signed, and the mentor's verdict + sign-off. Tap a row to open that rep's
 * profile, where the full scorecard lives (top of the page).
 *
 * teamId set  — a mentor's own van, flat list (captain dashboard).
 * teamId null — the whole company grouped by van (owner/office 1-on-1s tab).
 * expandable  — rows open the full card inline (People hub, owner ask
 *               2026-12-26: read every 1-on-1 without a click-through).
 * RLS scopes the card reads server-side either way; the roster filter here is
 * presentation only.
 */
export function MentorOneOnOnes({
  teamId,
  expandable = false,
}: {
  teamId: string | null;
  expandable?: boolean;
}) {
  const currentWeek = laWeekStartISO();
  const [weekStartISO, setWeekStartISO] = useState(currentWeek);
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(new Set());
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
                  if (!expandable) {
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
                  }
                  const open = openIds.has(m.id);
                  return (
                    <li key={m.id} className="rounded-md border border-border/60">
                      <button
                        type="button"
                        aria-expanded={open}
                        onClick={() =>
                          setOpenIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(m.id)) next.delete(m.id);
                            else next.add(m.id);
                            return next;
                          })
                        }
                        className="flex w-full items-center gap-3 min-h-11 px-3 py-2 text-left hover:bg-surface-elevated transition-colors"
                      >
                        <span className="flex-1 min-w-0 truncate text-sm text-foreground">
                          {m.name}
                        </span>
                        <RepHalfChip row={row} />
                        <MentorChip row={row} />
                        <ChevronDown
                          className={cn(
                            "w-4 h-4 shrink-0 text-muted-foreground transition-transform",
                            open && "rotate-180",
                          )}
                        />
                      </button>
                      {open && <ScorecardInline row={row} canvasserId={m.id} />}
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

/* ── Inline card reader (People hub) ─────────────────────────────────── */

const fmtSigned = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleDateString("en-US", {
        timeZone: "America/Los_Angeles",
        month: "short",
        day: "numeric",
      })
    : null;

/** The whole week's card, read-only — both halves exactly as saved. Editing
 *  still lives on the rep's profile (mentor half) and Mission (rep half). */
function ScorecardInline({ row, canvasserId }: { row: ScorecardRow | null; canvasserId: string }) {
  const openLink = (
    <Link
      to="/canvassers/$canvasserId"
      params={{ canvasserId }}
      className="inline-flex items-center gap-1 min-h-11 md:min-h-0 font-display text-[10px] uppercase tracking-widest text-neon hover:underline"
    >
      Open profile <ChevronRight className="w-3.5 h-3.5" />
    </Link>
  );

  if (!row) {
    return (
      <div className="border-t border-border/60 px-3 py-3 space-y-2">
        <p className="text-sm text-muted-foreground">No card started this week.</p>
        {openLink}
      </div>
    );
  }

  const v = verdictDef(row.verdict);
  const numbers = [
    { ...SCORECARD_NUMBERS[0], value: row.rep_confirmed_leads },
    { ...SCORECARD_NUMBERS[1], value: row.rep_sits },
    {
      ...SCORECARD_NUMBERS[2],
      value: row.rep_sit_rate !== null ? `${row.rep_sit_rate}%` : null,
    },
  ];
  const notes = [
    { label: "Win", text: row.rep_win },
    { label: "Blocker", text: row.rep_blocker },
    { label: "This week's fix", text: row.rep_fix },
    { label: "How the mentor helps", text: row.mentor_help },
  ].filter((n) => !!n.text);

  return (
    <div className="border-t border-border/60 px-3 py-3 space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {/* Numbers + musts — the rep's half. */}
        <div className="space-y-3 min-w-0">
          <div className="grid grid-cols-3 gap-2">
            {numbers.map((n) => (
              <div key={n.id} className="rounded-md border border-border/60 px-2 py-1.5">
                <div className="text-[9px] font-display uppercase tracking-widest text-muted-foreground truncate">
                  {n.label}
                </div>
                <div className="text-sm font-mono text-foreground">{n.value ?? "—"}</div>
                <div className="text-[9px] text-muted-foreground">{n.target}</div>
              </div>
            ))}
          </div>
          <ul className="space-y-1">
            {SCORECARD_MUSTS.map((must) => {
              const done = row.rep_musts?.[must.id] === true;
              return (
                <li key={must.id} className="flex items-start gap-2 text-xs">
                  {done ? (
                    <Check className="w-3.5 h-3.5 shrink-0 mt-0.5 text-victory" />
                  ) : (
                    <X className="w-3.5 h-3.5 shrink-0 mt-0.5 text-muted-foreground" />
                  )}
                  <span className={done ? "text-foreground" : "text-muted-foreground"}>
                    {must.label}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Words + the mentor's call. */}
        <div className="space-y-2 min-w-0">
          {notes.length === 0 ? (
            <p className="text-xs text-muted-foreground">No written answers yet.</p>
          ) : (
            notes.map((n) => (
              <div key={n.label}>
                <div className="text-[9px] font-display uppercase tracking-widest text-muted-foreground">
                  {n.label}
                </div>
                <p className="text-sm text-foreground whitespace-pre-wrap">{n.text}</p>
              </div>
            ))
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {v && (
              <span
                className={`inline-flex items-center gap-1.5 text-[9px] font-display uppercase tracking-widest px-1.5 py-0.5 rounded border ${v.tone}`}
              >
                <span className={`w-2 h-2 rounded-full ${v.dot}`} />
                {v.label}
              </span>
            )}
            {row.next_step && (
              <span className="text-[9px] font-display uppercase tracking-widest px-1.5 py-0.5 rounded border border-border text-muted-foreground">
                {NEXT_STEPS.find((s) => s.id === row.next_step)?.label ?? row.next_step}
              </span>
            )}
            {row.last_fix_done !== null && (
              <span className="text-[9px] font-display uppercase tracking-widest px-1.5 py-0.5 rounded border border-border text-muted-foreground">
                Last fix {row.last_fix_done ? "done ✓" : "not done"}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/40">
        <span className="text-[10px] text-muted-foreground">
          {row.rep_signed_at ? `Rep signed ${fmtSigned(row.rep_signed_at)}` : "Rep not signed"}
          {" · "}
          {row.mentor_signed_at
            ? `Mentor signed ${fmtSigned(row.mentor_signed_at)}`
            : "Mentor not signed"}
        </span>
        {openLink}
      </div>
    </div>
  );
}
