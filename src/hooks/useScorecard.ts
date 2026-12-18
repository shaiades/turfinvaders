// Weekly CD-rep 1-on-1 scorecards (owner ask 2026-12-14) — the paper card,
// in the app. One row per (rep, LA-Monday week); RLS does the scoping
// (the rep reads their own, a mentor their van, the office everyone), and a
// DB trigger keeps the halves honest (the subject can never write the
// mentor_* columns). Reads fail-open to empty (coaching_notes / Dojo
// precedent) so a transient error never blanks the Mission tab with a crash.

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { addDaysISO, weekStartOfISO } from "@/lib/dates";
import { fetchConfirmedByCanvasserDay } from "@/hooks/useSelfMetrics";
import type { MentorHalf, RepHalf, ScorecardRow } from "@/lib/scorecard";

const keys = {
  history: (canvasserId: string) => ["cd_scorecards", canvasserId] as const,
  prefill: (canvasserId: string, weekStartISO: string) =>
    ["cd_scorecards", canvasserId, "prefill", weekStartISO] as const,
};

/** The rep's scorecard history, newest first — one query feeds everything:
 *  the selected week's card, the last-4-weeks verdict dots, and the history
 *  list (a year of weekly 1-on-1s is only ~52 rows). */
export function useScorecardHistory(canvasserId: string | undefined) {
  return useQuery({
    enabled: !!canvasserId,
    queryKey: keys.history(canvasserId ?? ""),
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cd_scorecards")
        .select("*")
        .eq("canvasser_id", canvasserId!)
        .order("week_start", { ascending: false })
        .limit(60);
      // Fail-open to empty (coaching_notes precedent).
      if (error) return [] as ScorecardRow[];
      return (data ?? []) as unknown as ScorecardRow[];
    },
  });
}

/** What the app already knows about the week — prefills the three number
 *  tiles so the rep types nothing that Turf Invaders can count for them.
 *  Confirmed leads come from daily_metrics (the ONE confirmed source —
 *  useSelfMetrics doctrine); sits from daily_logs.demos_sits. */
export function useScorecardPrefill(canvasserId: string | undefined, weekStartISO: string) {
  const weekEndISO = addDaysISO(weekStartISO, 6);
  return useQuery({
    enabled: !!canvasserId,
    queryKey: keys.prefill(canvasserId ?? "", weekStartISO),
    staleTime: 60_000,
    queryFn: async () => {
      const [confirmedRows, logsRes] = await Promise.all([
        fetchConfirmedByCanvasserDay({
          sinceISO: weekStartISO,
          untilISO: weekEndISO,
          canvasserId,
        }),
        supabase
          .from("daily_logs")
          .select("demos_sits")
          .eq("canvasser_id", canvasserId!)
          .gte("log_date", weekStartISO)
          .lte("log_date", weekEndISO),
      ]);
      const confirmed = confirmedRows.reduce((s, r) => s + (r.leads_confirmed ?? 0), 0);
      if (logsRes.error) throw logsRes.error;
      const sits = (logsRes.data ?? []).reduce((s, r) => s + (r.demos_sits ?? 0), 0);
      return { confirmed, sits };
    },
  });
}

/** Upsert one half of the week's card. The rep saves rep_* fields (and their
 *  signature stamp); the mentor saves mentor_* fields as themselves. Partial
 *  upserts only touch the columns provided, so the halves never clobber each
 *  other. */
export function useSaveScorecard(canvasserId: string | undefined, weekStartISO: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (
      vars:
        | { half: "rep"; fields: RepHalf; sign?: boolean }
        | { half: "mentor"; fields: MentorHalf; mentorId: string; sign?: boolean },
    ) => {
      const base = { canvasser_id: canvasserId, week_start: weekStartISO };
      // Plain record: the two halves write different column sets.
      const row: Record<string, unknown> =
        vars.half === "rep"
          ? {
              ...base,
              ...vars.fields,
              ...(vars.sign ? { rep_signed_at: new Date().toISOString() } : {}),
            }
          : {
              ...base,
              ...vars.fields,
              mentor_id: vars.mentorId,
              ...(vars.sign ? { mentor_signed_at: new Date().toISOString() } : {}),
            };
      const { error } = await supabase
        .from("cd_scorecards")
        .upsert(row as never, { onConflict: "canvasser_id,week_start" });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.history(canvasserId ?? "") }),
  });
}

/** Mentor/manager unlocks a signed week for the rep: clears mentor_signed_at
 *  (the guard trigger frees the rep's half the moment it is NULL). The mentor
 *  fields stay — re-signing restores the lock. RLS already scopes WHO may do
 *  this (own-van captain, owner, office). */
export function useReopenScorecard(canvasserId: string | undefined) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (rowId: string) => {
      const { error } = await supabase
        .from("cd_scorecards")
        .update({ mentor_signed_at: null })
        .eq("id", rowId);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.history(canvasserId ?? "") }),
  });
}

/** One week's cards for a whole van — feeds the mentor's "Weekly 1-on-1s"
 *  roster list. RLS scopes server-side (a captain only gets his own van's
 *  rows back); fail-open to empty, same as the history read. */
export function useVanScorecards(memberIds: string[], weekStartISO: string) {
  return useQuery({
    enabled: memberIds.length > 0,
    queryKey: ["cd_scorecards", "van", weekStartISO, [...memberIds].sort().join(",")],
    staleTime: 30_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cd_scorecards")
        .select("*")
        .eq("week_start", weekStartISO)
        .in("canvasser_id", memberIds);
      if (error) return [] as ScorecardRow[];
      return (data ?? []) as unknown as ScorecardRow[];
    },
  });
}

/** The governor's data (owner audit 2026-12-18): confirmed leads per LA week
 *  for the 13 weeks ending at the selected one, straight from daily_metrics
 *  (the ONE confirmed source). Feeds the mentor half's trend bars and the
 *  "weeks under the line" ladder chip — the role cards' 4-confirmed governor,
 *  computed instead of remembered. */
export function useWeeklyConfirmed(canvasserId: string | undefined, weekStartISO: string) {
  return useQuery({
    enabled: !!canvasserId,
    queryKey: ["weekly_confirmed", canvasserId, weekStartISO],
    staleTime: 60_000,
    retry: false,
    queryFn: async () => {
      const sinceISO = addDaysISO(weekStartISO, -12 * 7);
      const untilISO = addDaysISO(weekStartISO, 5);
      try {
        const rows = await fetchConfirmedByCanvasserDay({
          sinceISO,
          untilISO,
          canvasserId: canvasserId!,
        });
        const byWeek = new Map<string, number>();
        for (const r of rows) {
          const ws = weekStartOfISO(r.metric_date);
          byWeek.set(ws, (byWeek.get(ws) ?? 0) + (r.leads_confirmed ?? 0));
        }
        // Oldest → newest, selected week last.
        return Array.from({ length: 13 }, (_, i) => {
          const ws = addDaysISO(weekStartISO, (i - 12) * 7);
          return { weekStart: ws, confirmed: byWeek.get(ws) ?? 0 };
        });
      } catch {
        return [] as Array<{ weekStart: string; confirmed: number }>;
      }
    },
  });
}
