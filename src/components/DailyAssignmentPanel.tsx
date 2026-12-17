// Daily Area Assignment panel (owner ask 2026-12-02): the morning battle plan
// the engine dealt — which van hunts which ZIP, which canvasser got which
// turf, and why (score, rest, peak lead-set hours). Manager tier only (the
// parent gates on canAssign; RLS backstops reads).
//
// The engine lives in supabase/functions/daily-area-assignment and runs by
// cron at 7:00 AM PT once daily_assignment_enabled is on. "Deal areas now"
// forces a manual run for today; it only ever fills UNASSIGNED turfs, so
// anything a manager placed by hand on the map stays put.

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ArcadePanel } from "@/components/arcade";
import { Button } from "@/components/ui/button";
import { assigneeColor, initials } from "@/lib/assignee-colors";
import { toast } from "sonner";
import { Bot, MapPin, MessageSquare, Play, Power } from "lucide-react";

type RunRow = {
  id: string;
  run_date: string;
  ran_at: string;
  mode: string;
  status: string;
  summary: {
    vans?: Array<{
      van: string;
      office: string;
      zip: string | null;
      city?: string | null;
      zip_score?: number;
      peak_hours?: number[];
      sector_distance_km?: number;
      office_km?: number;
      door_target?: number;
      doors_total?: number;
      text_to?: string | null;
      note?: string;
      canvassers?: Array<{ canvasser: string; doors?: number; turfs: string[] }>;
      turfs_dealt?: number;
      turfs_needed?: number;
      zip_pass?: number;
      areas_done?: number;
      areas_total?: number;
    }>;
    shortfall_zips?: Array<{ zip: string; missing: number }>;
    rest_days?: number;
    mentor_texts?: Array<{
      van: string;
      sent?: boolean;
      reason?: string;
      error?: string;
      would_send_to?: string | null;
    }>;
  } | null;
};

type ItemRow = {
  team_name: string | null;
  zip: string | null;
  turf_name: string | null;
  assigned_user_id: string | null;
  assigned_user_name: string | null;
};

/** 13 → "1p", 11 → "11a" — compact chips for the best knock windows. */
function hourLabel(h: number): string {
  const ap = h >= 12 ? "p" : "a";
  const base = h % 12 === 0 ? 12 : h % 12;
  return `${base}${ap}`;
}

export function DailyAssignmentPanel() {
  const qc = useQueryClient();
  const [running, setRunning] = useState(false);

  const settings = useQuery({
    queryKey: ["daily-assignment-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("system_settings")
        .select("daily_assignment_enabled, daily_assignment_rest_days, mentor_text_enabled")
        .eq("id", true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const latestRun = useQuery({
    queryKey: ["assignment-latest-run"],
    queryFn: async () => {
      const { data: run, error } = await supabase
        .from("assignment_runs")
        .select("id, run_date, ran_at, mode, status, summary")
        .order("ran_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      if (!run) return null;
      const { data: items, error: iErr } = await supabase
        .from("assignment_run_items")
        .select("team_name, zip, turf_name, assigned_user_id, assigned_user_name")
        .eq("run_id", run.id);
      if (iErr) throw iErr;
      return { run: run as unknown as RunRow, items: (items ?? []) as ItemRow[] };
    },
  });

  const toggleEnabled = useMutation({
    mutationFn: async (next: boolean) => {
      const { error } = await supabase
        .from("system_settings")
        .update({ daily_assignment_enabled: next })
        .eq("id", true);
      if (error) throw error;
      return next;
    },
    onSuccess: (next) => {
      qc.invalidateQueries({ queryKey: ["daily-assignment-settings"] });
      toast.success(next ? "Auto-assign is ON — plan deals at 7:00 AM" : "Auto-assign is OFF");
    },
    onError: (e) => toast.error(`Couldn't change the setting: ${(e as Error).message}`),
  });

  const toggleTexts = useMutation({
    mutationFn: async (next: boolean) => {
      const { error } = await supabase
        .from("system_settings")
        .update({ mentor_text_enabled: next })
        .eq("id", true);
      if (error) throw error;
      return next;
    },
    onSuccess: (next) => {
      qc.invalidateQueries({ queryKey: ["daily-assignment-settings"] });
      toast.success(
        next
          ? "Mentor texts are ON — each mentor gets the route at 7:00 AM"
          : "Mentor texts are OFF",
      );
    },
    onError: (e) => toast.error(`Couldn't change the setting: ${(e as Error).message}`),
  });

  async function runNow(dryRun: boolean) {
    setRunning(true);
    try {
      const { data, error } = await supabase.functions.invoke("daily-area-assignment", {
        body: { task: "assign", force: true, dry_run: dryRun },
      });
      if (error) throw error;
      const assigned = (data as { assigned?: number })?.assigned ?? 0;
      if (dryRun) toast.success("Preview computed — nothing was assigned");
      else toast.success(`Dealt ${assigned} area${assigned === 1 ? "" : "s"}`);
      qc.invalidateQueries({ queryKey: ["assignment-latest-run"] });
      qc.invalidateQueries({ queryKey: ["turfs"] });
    } catch (e) {
      toast.error(`Engine run failed: ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  }

  const enabled = settings.data?.daily_assignment_enabled === true;
  const textsOn = settings.data?.mentor_text_enabled === true;
  const run = latestRun.data?.run ?? null;
  const vans = run?.summary?.vans ?? [];
  const shortfalls = run?.summary?.shortfall_zips ?? [];
  const mentorTexts = run?.summary?.mentor_texts ?? [];

  return (
    <ArcadePanel
      title="Daily Assignment Engine"
      action={
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={enabled ? "default" : "outline"}
            disabled={toggleEnabled.isPending || settings.isLoading}
            onClick={() => toggleEnabled.mutate(!enabled)}
          >
            <Power className="w-4 h-4 mr-1" />
            {enabled ? "Auto: ON" : "Auto: OFF"}
          </Button>
          <Button
            size="sm"
            variant={textsOn ? "default" : "outline"}
            disabled={toggleTexts.isPending || settings.isLoading}
            onClick={() => toggleTexts.mutate(!textsOn)}
          >
            <MessageSquare className="w-4 h-4 mr-1" />
            {textsOn ? "Texts: ON" : "Texts: OFF"}
          </Button>
          <Button size="sm" variant="outline" disabled={running} onClick={() => runNow(false)}>
            <Play className="w-4 h-4 mr-1" />
            {running ? "Dealing…" : "Deal areas now"}
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-xs text-muted-foreground">
          <Bot className="w-3.5 h-3.5 inline mr-1 align-[-2px]" />
          Each morning the engine hands every van a target ZIP (scored on sits, closes, revenue and
          rest) and splits its rested, unassigned turfs among the van's CD Reps — doors knocked in
          the last {settings.data?.daily_assignment_rest_days ?? 14} days are left alone. Manual map
          assignments always win.
        </p>

        {latestRun.isLoading ? (
          <div className="text-sm text-muted-foreground">Loading the latest plan…</div>
        ) : !run ? (
          <div className="text-sm text-muted-foreground">
            No runs yet — hit “Deal areas now” to generate today's plan.
          </div>
        ) : (
          <>
            <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
              {run.run_date} · {run.mode}
              {run.status !== "ok" ? ` · ${run.status}` : ""}
            </div>
            <ul className="flex flex-col gap-2">
              {vans.map((v) => (
                <li key={`${run.id}-${v.van}`} className="rounded border border-border p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-display text-xs uppercase tracking-widest text-neon">
                      Van {v.van}
                    </span>
                    {v.zip ? (
                      <>
                        <span className="text-sm">
                          <MapPin className="w-3.5 h-3.5 inline mr-1 align-[-2px]" />
                          {v.zip}
                          {v.city ? ` · ${v.city}` : ""}
                        </span>
                        {typeof v.zip_score === "number" && (
                          <span className="text-xs text-muted-foreground tabular-nums">
                            score {v.zip_score}
                          </span>
                        )}
                        {(v.peak_hours ?? []).length > 0 && (
                          <span className="text-xs text-muted-foreground">
                            best knock: {(v.peak_hours ?? []).map(hourLabel).join(" · ")}
                          </span>
                        )}
                        {typeof v.sector_distance_km === "number" && (
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {v.sector_distance_km} km from lead van
                          </span>
                        )}
                        {typeof v.doors_total === "number" && (
                          <span className="text-xs text-muted-foreground tabular-nums">
                            ~{v.doors_total} doors
                            {typeof v.door_target === "number" ? ` (${v.door_target}/rep)` : ""}
                          </span>
                        )}
                        {typeof v.zip_pass === "number" && (
                          <span className="text-xs text-primary tabular-nums">
                            scrub pass {v.zip_pass}/2
                            {typeof v.areas_done === "number" && typeof v.areas_total === "number"
                              ? ` · ${v.areas_done}/${v.areas_total} areas`
                              : ""}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-xs text-warning">{v.note ?? "no ground dealt"}</span>
                    )}
                  </div>
                  {(v.canvassers ?? []).length > 0 && (
                    <ul className="mt-2 flex flex-col gap-1">
                      {(v.canvassers ?? []).map((c) => (
                        <li key={c.canvasser} className="flex items-center gap-2 text-sm min-w-0">
                          <span
                            className="w-5 h-5 shrink-0 rounded-full grid place-items-center text-[9px] font-bold text-black"
                            style={{
                              backgroundColor: assigneeColor(
                                latestRun.data?.items.find(
                                  (i) => i.assigned_user_name === c.canvasser,
                                )?.assigned_user_id ?? null,
                              ),
                            }}
                          >
                            {initials(c.canvasser)}
                          </span>
                          <span className="truncate">{c.canvasser}</span>
                          <span className="text-xs text-muted-foreground truncate">
                            {c.turfs.length > 0 ? c.turfs.join(", ") : "no rested turf left"}
                            {typeof c.doors === "number" && c.doors > 0
                              ? ` · ~${c.doors} doors`
                              : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
            {shortfalls.length > 0 && (
              <div className="text-xs text-warning">
                Needs turf cutting:{" "}
                {shortfalls.map((s) => `${s.zip} (short ${s.missing})`).join(", ")} — draw areas
                there or the engine will keep passing those ZIPs over.
              </div>
            )}
            {mentorTexts.length > 0 && (
              <div className="text-xs text-muted-foreground">
                <MessageSquare className="w-3.5 h-3.5 inline mr-1 align-[-2px]" />
                Mentor texts:{" "}
                {mentorTexts
                  .map((t) =>
                    t.sent === true
                      ? `${t.van} ✓`
                      : t.would_send_to
                        ? `${t.van} (preview)`
                        : `${t.van} — ${t.error ?? t.reason ?? "not sent"}`,
                  )
                  .join(" · ")}
              </div>
            )}
          </>
        )}
      </div>
    </ArcadePanel>
  );
}
