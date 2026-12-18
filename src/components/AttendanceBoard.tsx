// Attendance board (owner audit 2026-12-18) — the week at a glance, scored by
// the DB from the time clock. One row per vanned CD Rep / Mentor, one cell per
// scheduled day (Mon–Sat). Tap a cell to correct it (Mentor own-van,
// owner/Manager/HR anyone) — corrections need a reason and show a ring.
//
// teamId set  — a mentor's own van, flat list (captain Crew tab).
// teamId null — the whole company grouped by van (owner/HR Timesheets tab).
// RLS scopes the reads server-side either way.

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ArcadePanel, TeamBadge } from "@/components/arcade";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDispatchRoster, useDispatchVans } from "@/hooks/useFleetRoster";
import {
  ATTENDANCE_META,
  summarizeWeek,
  useAttendanceRange,
  useSetAttendanceOverride,
  type AttendanceDay,
  type AttendanceStatus,
} from "@/hooks/useAttendance";
import { addDaysISO, dateFromISO, laTodayISO, laWeekStartISO } from "@/lib/dates";

const DAY_LABELS = ["M", "T", "W", "T", "F", "S"];
const STATUSES: AttendanceStatus[] = ["present", "late", "absent", "excused"];

interface Person {
  id: string;
  name: string;
  teamId: string | null;
}

export function AttendanceBoard({
  teamId,
  canEdit,
}: {
  teamId: string | null;
  canEdit: boolean;
}) {
  const currentWeek = laWeekStartISO();
  const todayISO = laTodayISO();
  const [weekStartISO, setWeekStartISO] = useState(currentWeek);
  const weekEndISO = addDaysISO(weekStartISO, 5); // Mon–Sat
  const allVans = teamId === null;

  const roster = useDispatchRoster();
  const vans = useDispatchVans({ enabled: allVans });
  const attendance = useAttendanceRange(weekStartISO, weekEndISO);
  const override = useSetAttendanceOverride();

  const [editing, setEditing] = useState<{ userId: string; day: string; name: string } | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const people = useMemo<Person[]>(() => {
    const profiles = roster.data?.profiles ?? [];
    const rolesByUser = roster.data?.rolesByUser ?? new Map<string, string[]>();
    return profiles
      .filter((p) => {
        const roles = rolesByUser.get(p.id) ?? [];
        return (
          (allVans || p.team_id === teamId) &&
          p.is_active !== false &&
          !p.is_placeholder &&
          p.team_id != null &&
          (roles.includes("canvasser") || roles.includes("captain")) &&
          !roles.includes("confirmer")
        );
      })
      .map((p) => ({ id: p.id, name: p.display_name ?? "Unknown", teamId: p.team_id }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [roster.data, allVans, teamId]);

  const byUserDay = useMemo(() => {
    const m = new Map<string, AttendanceDay>();
    for (const r of attendance.data ?? []) m.set(`${r.user_id}|${r.day}`, r);
    return m;
  }, [attendance.data]);

  const days = useMemo(
    () => Array.from({ length: 6 }, (_, i) => addDaysISO(weekStartISO, i)),
    [weekStartISO],
  );

  const groups = useMemo(() => {
    if (!allVans) return [{ van: null as { id: string; name: string; color: string } | null, people }];
    const vanList = vans.data ?? [];
    return vanList
      .map((v) => ({
        van: { id: v.id, name: v.name, color: v.color ?? "hsl(var(--neon))" },
        people: people.filter((p) => p.teamId === v.id),
      }))
      .filter((g) => g.people.length > 0);
  }, [allVans, vans.data, people]);

  const save = (status: AttendanceStatus | null) => {
    if (!editing) return;
    setErr(null);
    override.mutate(
      { userId: editing.userId, day: editing.day, status, reason: reason.trim() },
      {
        onSuccess: () => {
          setEditing(null);
          setReason("");
        },
        onError: (e) => setErr(e instanceof Error ? e.message : "Could not save"),
      },
    );
  };

  const fmtRange = `${dateFromISO(weekStartISO).toLocaleDateString(undefined, { month: "short", day: "numeric" })} – ${dateFromISO(weekEndISO).toLocaleDateString(undefined, { month: "short", day: "numeric" })}`;

  return (
    <ArcadePanel title="Attendance">
      <div className="flex items-center justify-between gap-2 mb-3">
        <Button
          variant="outline"
          size="sm"
          className="min-h-11 md:min-h-8"
          onClick={() => setWeekStartISO(addDaysISO(weekStartISO, -7))}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div className="text-xs md:text-sm text-muted-foreground font-medium">
          {weekStartISO === currentWeek ? "This week · " : ""}
          {fmtRange}
        </div>
        <Button
          variant="outline"
          size="sm"
          className="min-h-11 md:min-h-8"
          disabled={weekStartISO >= currentWeek}
          onClick={() => setWeekStartISO(addDaysISO(weekStartISO, 7))}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {people.length === 0 ? (
        <p className="text-sm text-muted-foreground">No vanned reps to score.</p>
      ) : (
        <div className="space-y-4 min-w-0">
          {groups.map((g) => (
            <div key={g.van?.id ?? "van"} className="min-w-0">
              {g.van && (
                <div className="mb-1.5">
                  <TeamBadge name={g.van.name} color={g.van.color} />
                </div>
              )}
              <div className="overflow-x-auto min-w-0">
                <table className="w-full text-xs md:text-sm">
                  <thead>
                    <tr className="text-muted-foreground">
                      <th className="text-left font-medium py-1 pr-2 w-[7.5rem]">Rep</th>
                      {days.map((d, i) => (
                        <th
                          key={d}
                          className={`text-center font-medium py-1 w-9 ${d === todayISO ? "text-foreground" : ""}`}
                        >
                          {DAY_LABELS[i]}
                        </th>
                      ))}
                      <th className="text-right font-medium py-1 pl-2 whitespace-nowrap">Wk</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.people.map((p) => {
                      const rows = days
                        .map((d) => byUserDay.get(`${p.id}|${d}`))
                        .filter(Boolean) as AttendanceDay[];
                      const wk = summarizeWeek(rows);
                      return (
                        <tr key={p.id} className="border-t border-border/40">
                          <td className="py-1.5 pr-2 truncate max-w-[7.5rem]">{p.name}</td>
                          {days.map((d) => {
                            const row = byUserDay.get(`${p.id}|${d}`);
                            const meta = row ? ATTENDANCE_META[row.status] : null;
                            const future = d > todayISO;
                            return (
                              <td key={d} className="text-center py-1.5">
                                <button
                                  type="button"
                                  disabled={!canEdit || future}
                                  onClick={() =>
                                    setEditing({ userId: p.id, day: d, name: p.name })
                                  }
                                  title={
                                    row
                                      ? `${meta!.label}${row.status === "late" ? ` +${row.minutes_late}m` : ""}${row.source === "override" ? ` · corrected: ${row.override_reason ?? ""}` : ""}`
                                      : future
                                        ? "Not yet"
                                        : "Not scored yet"
                                  }
                                  className={`inline-flex h-7 w-7 md:h-6 md:w-6 items-center justify-center rounded-full text-[10px] font-bold text-background ${
                                    meta ? meta.dot : "bg-muted/60 text-muted-foreground"
                                  } ${row?.source === "override" ? "ring-2 ring-foreground/40" : ""} ${
                                    canEdit && !future ? "cursor-pointer" : "cursor-default"
                                  }`}
                                >
                                  {meta ? meta.short : "·"}
                                </button>
                              </td>
                            );
                          })}
                          <td className="text-right py-1.5 pl-2 whitespace-nowrap text-muted-foreground">
                            <span className="text-foreground font-semibold">{wk.worked}</span>
                            {wk.late > 0 && (
                              <span className="text-warning"> · {wk.late}L</span>
                            )}
                            {wk.absent > 0 && (
                              <span className="text-destructive"> · {wk.absent}✗</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <div className="mt-3 rounded-md border border-border/60 bg-muted/20 p-3 space-y-2">
          <div className="text-xs md:text-sm font-medium">
            Correct {editing.name} ·{" "}
            {dateFromISO(editing.day).toLocaleDateString(undefined, {
              weekday: "short",
              month: "short",
              day: "numeric",
            })}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {STATUSES.map((s) => (
              <Button
                key={s}
                variant="outline"
                size="sm"
                className={`min-h-11 md:min-h-8 ${ATTENDANCE_META[s].text}`}
                disabled={override.isPending || reason.trim() === ""}
                onClick={() => save(s)}
              >
                {ATTENDANCE_META[s].label}
              </Button>
            ))}
            <Button
              variant="outline"
              size="sm"
              className="min-h-11 md:min-h-8"
              disabled={override.isPending}
              onClick={() => save(null)}
            >
              Back to auto
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="min-h-11 md:min-h-8"
              onClick={() => {
                setEditing(null);
                setReason("");
                setErr(null);
              }}
            >
              Cancel
            </Button>
          </div>
          <Input
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason (required to pin a status)"
            maxLength={300}
            className="text-base md:text-xs"
          />
          {err && <p className="text-xs text-destructive">{err}</p>}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px] md:text-xs text-muted-foreground">
        {STATUSES.map((s) => (
          <span key={s} className="inline-flex items-center gap-1">
            <span
              className={`inline-flex h-3 w-3 items-center justify-center rounded-full ${ATTENDANCE_META[s].dot}`}
            />
            {ATTENDANCE_META[s].label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1">
          <span className="inline-flex h-3 w-3 rounded-full bg-muted/60 ring-2 ring-foreground/40" />
          corrected
        </span>
        <span className="basis-full">
          Scored from the time clock — 10:00 start, 15-min grace. Approved days off show as Excused.
        </span>
      </div>
    </ArcadePanel>
  );
}

/** Four-week mini strip for the rep profile: dots per scheduled day, newest
 *  week on top, with a worked/late rollup. Read-only — corrections live on
 *  the boards. */
export function AttendanceStrip({ userId }: { userId: string }) {
  const currentWeek = laWeekStartISO();
  const fromISO = addDaysISO(currentWeek, -21);
  const toISO = addDaysISO(currentWeek, 5);
  const attendance = useAttendanceRange(fromISO, toISO, userId);

  const weeks = useMemo(() => {
    const rows = attendance.data ?? [];
    return Array.from({ length: 4 }, (_, w) => {
      const ws = addDaysISO(currentWeek, -7 * w);
      const days = Array.from({ length: 6 }, (_, i) => addDaysISO(ws, i));
      const weekRows = rows.filter((r) => r.day >= ws && r.day <= days[5]);
      return { ws, days, rows: weekRows, sum: summarizeWeek(weekRows) };
    });
  }, [attendance.data, currentWeek]);

  const total = summarizeWeek(attendance.data ?? []);
  if (total.scored === 0) return null;

  return (
    <ArcadePanel title="Attendance · Last 4 Weeks">
      <div className="space-y-1.5">
      {weeks.map((w) => (
        <div key={w.ws} className="flex items-center gap-2 text-xs">
          <span className="w-14 text-muted-foreground">
            {dateFromISO(w.ws).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </span>
          <span className="flex gap-1">
            {w.days.map((d) => {
              const row = w.rows.find((r) => r.day === d);
              const meta = row ? ATTENDANCE_META[row.status] : null;
              return (
                <span
                  key={d}
                  title={row ? `${d} · ${meta!.label}` : d}
                  className={`inline-flex h-3.5 w-3.5 rounded-full ${meta ? meta.dot : "bg-muted/50"}`}
                />
              );
            })}
          </span>
          <span className="text-muted-foreground">
            {w.sum.scored > 0 ? (
              <>
                {w.sum.worked} worked
                {w.sum.late > 0 && <span className="text-warning"> · {w.sum.late} late</span>}
                {w.sum.absent > 0 && (
                  <span className="text-destructive"> · {w.sum.absent} no-show</span>
                )}
              </>
            ) : (
              "—"
            )}
          </span>
        </div>
      ))}
      </div>
    </ArcadePanel>
  );
}
