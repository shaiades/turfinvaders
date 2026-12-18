// Attendance (owner audit 2026-12-18, Phase 2+3) — the per-day record the DB
// scores from the time clock (attendance_days, written only by SECURITY
// DEFINER functions). RLS scopes reads: a rep their own, a Mentor their van,
// owner/Manager/HR everyone. Reads fail-open to empty (coaching_notes
// precedent) so a transient error never crashes a dashboard tab.

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type AttendanceStatus = "present" | "late" | "absent" | "excused";

export interface AttendanceDay {
  user_id: string;
  day: string; // LA calendar date, YYYY-MM-DD
  status: AttendanceStatus;
  minutes_late: number;
  first_in: string | null;
  source: "auto" | "override";
  override_reason: string | null;
  override_by: string | null;
  computed_at: string;
}

export const ATTENDANCE_META: Record<
  AttendanceStatus,
  { label: string; short: string; dot: string; text: string }
> = {
  present: { label: "Present", short: "✓", dot: "bg-victory", text: "text-victory" },
  late: { label: "Late", short: "L", dot: "bg-warning", text: "text-warning" },
  absent: { label: "No-show", short: "✗", dot: "bg-destructive", text: "text-destructive" },
  excused: { label: "Excused", short: "E", dot: "bg-muted-foreground/70", text: "text-muted-foreground" },
};

/** Every attendance row in a date range (inclusive). RLS trims to what the
 *  viewer may see, so the same hook serves rep strip, van board and company
 *  board. ~60 people × 6 days is tiny; no pagination needed. */
export function useAttendanceRange(fromISO: string, toISO: string, userId?: string) {
  return useQuery({
    queryKey: ["attendance", fromISO, toISO, userId ?? "all"],
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      let q = supabase
        .from("attendance_days")
        .select("*")
        .gte("day", fromISO)
        .lte("day", toISO);
      if (userId) q = q.eq("user_id", userId);
      const { data, error } = await q;
      if (error) return [] as AttendanceDay[];
      return (data ?? []) as unknown as AttendanceDay[];
    },
  });
}

/** Pin a status with a reason (Mentor own-van / owner / Manager / HR), or
 *  pass status null to hand the day back to the automatic scorer. */
export function useSetAttendanceOverride() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (args: {
      userId: string;
      day: string;
      status: AttendanceStatus | null;
      reason: string;
    }) => {
      // Cast: RPC not in generated types until the migration is applied.
      const rpc = (fn: string, a: Record<string, unknown>) =>
        supabase.rpc(fn as never, a as never);
      const { error } = await rpc("set_attendance_override", {
        _user_id: args.userId,
        _day: args.day,
        _status: args.status,
        _reason: args.reason,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["attendance"] });
    },
  });
}

/** Week rollup for one person: worked = present + late. */
export function summarizeWeek(rows: AttendanceDay[]) {
  const worked = rows.filter((r) => r.status === "present" || r.status === "late").length;
  const late = rows.filter((r) => r.status === "late").length;
  const absent = rows.filter((r) => r.status === "absent").length;
  const excused = rows.filter((r) => r.status === "excused").length;
  return { worked, late, absent, excused, scored: rows.length };
}
