import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRealtimeInvalidate } from "@/hooks/useRealtimeInvalidate";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { upsertManualWeekly } from "@/lib/fleet.functions";
import { getClockPresence } from "@/lib/dispatch.functions";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { laTodayISO, laWeekStartISO, weekStartOfISO } from "@/lib/dates";

/* ============ Helpers ============ */
/* All day/week/month buckets are America/Los_Angeles (midnight PT resets). */

/* ============ Main ============ */

// Slimmed 2026-07-22: Payroll lives only in the Payroll tab, fleet status in
// the Fleet tab, CSV import in the header dialog, and DatabaseCleanup on the
// Manage Players screen — the Executive tab no longer restated them.
// Merged 2026-08-04: the Executive tab itself is gone; these panels now render
// inside Fleet Dispatch, under ITS OfficeFilterProvider — no provider or
// office toggle of their own.
export function ExecutiveSection() {
  // Weekly Results + its week selector removed 2026-08-14 (owner request):
  // the Fleet Dispatch board above already shows the current week, and past
  // weeks' pay lives in the Payroll tab.
  return (
    <div className="space-y-6">
      <ManualEntryBar />
      <LiveDailyAction />
    </div>
  );
}

/* ============ Live Daily Action (Today) ============ */

function LiveDailyAction() {
  const today = useMemo(() => laTodayISO(), []);

  const q = useQuery({
    queryKey: ["live_daily_action", today],
    queryFn: async () => {
      const [logsR, profilesR, vansR, rolesR, clockR] = await Promise.all([
        supabase
          .from("daily_logs")
          .select("canvasser_id, team_id, leads_called_in, next_days, future_leads, no_demo")
          .eq("log_date", today),
        supabase.from("profiles").select("id, display_name, team_id, suspension_tracked"),
        supabase.from("teams").select("id, name, color"),
        supabase.from("user_roles").select("user_id, role"),
        // Clock-in gate (owner, 2026-09-11): only people punched in today can
        // be donuts. Guarded — if presence is unavailable (local dev has no
        // service key) the list goes empty with a note, never a wrong flag.
        getClockPresence({ data: { dates: [today] } }).then(
          (r) => ({ ids: new Set(r.byDate[today] ?? []), ready: true }),
          () => ({ ids: new Set<string>(), ready: false }),
        ),
      ]);
      if (logsR.error) throw logsR.error;
      if (profilesR.error) throw profilesR.error;
      if (vansR.error) throw vansR.error;
      if (rolesR.error) throw rolesR.error;
      const rolesByUser = new Map<string, string[]>();
      for (const r of rolesR.data ?? []) {
        const arr = rolesByUser.get(r.user_id) ?? [];
        arr.push(r.role);
        rolesByUser.set(r.user_id, arr);
      }

      const logs = logsR.data ?? [];
      const totals = logs.reduce(
        (acc, r) => ({
          called: acc.called + (r.leads_called_in ?? 0),
          nextDay: acc.nextDay + (r.next_days ?? 0),
          future: acc.future + (r.future_leads ?? 0),
          blowout: acc.blowout + (r.no_demo ?? 0),
        }),
        { called: 0, nextDay: 0, future: 0, blowout: 0 },
      );

      // Donut List: every CANVASSER (or captain) on a Van who CLOCKED IN
      // today (owner, 2026-09-11 — no punch, no donut) but has NOT logged a
      // Confirmed_Next_Day or Confirmed_Future ping. Sales reps never
      // appear — suspension is canvassers-only (owner, 2026-08-04) — and
      // suspension-exempt profiles (confirmers, lead sources) are skipped.
      const confirmedToday = new Set(
        logs
          .filter((r) => (r.next_days ?? 0) > 0 || (r.future_leads ?? 0) > 0)
          .map((r) => r.canvasser_id),
      );
      const vanById = new Map((vansR.data ?? []).map((v) => [v.id, v]));
      const donut = (profilesR.data ?? [])
        .filter((p) => {
          if (!p.team_id || confirmedToday.has(p.id)) return false;
          if (!clockR.ids.has(p.id)) return false;
          if (p.suspension_tracked === false) return false;
          const roles = rolesByUser.get(p.id) ?? [];
          if (roles.includes("sales_rep")) return false;
          return roles.includes("canvasser") || roles.includes("captain");
        })
        .map((p) => ({
          id: p.id,
          name: p.display_name ?? "Unknown",
          van: p.team_id ? (vanById.get(p.team_id) ?? null) : null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));

      return { totals, donut, clockReady: clockR.ready };
    },
    refetchInterval: 15_000,
  });

  // Refresh when a new ping lands.
  useRealtimeInvalidate({
    channel: "live-daily-action",
    tables: ["daily_logs"],
    invalidateKeys: [["live_daily_action", today]],
  });

  const t = q.data?.totals ?? { called: 0, nextDay: 0, future: 0, blowout: 0 };
  const donut = q.data?.donut ?? [];

  return (
    <section className="space-y-4">
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <h2 className="font-display text-sm uppercase tracking-widest text-foreground">
            Live Daily Action
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">{today}</p>
        </div>
      </div>

      <div className="space-y-1 text-sm text-foreground">
        <p>
          Leads Called In: <span className="text-neon font-medium">{t.called}</span>
        </p>
        <p>
          Confirmed Tomorrow: <span className="text-victory font-medium">{t.nextDay}</span>
        </p>
        <p>
          Confirmed Future: <span className="text-[var(--accent)] font-medium">{t.future}</span>
        </p>
        <p>
          Blowouts / Not Good:{" "}
          <span className="text-[var(--warning)] font-medium">{t.blowout}</span>
        </p>
      </div>

      <div className="space-y-1">
        <p className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
          Donut List ({donut.length})
        </p>
        {q.data && !q.data.clockReady ? (
          <p className="text-sm text-muted-foreground">
            Clock-in data unavailable — the donut list only counts people punched in today.
          </p>
        ) : donut.length === 0 ? (
          <p className="text-sm text-victory">
            Everyone clocked in is on the board — no donuts today.
          </p>
        ) : (
          <p className="text-sm text-foreground">{donut.map((d) => d.name).join(", ")}</p>
        )}
      </div>
    </section>
  );
}

/* ============ Manual Entry ============ */

function ManualEntryBar() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [canvasserId, setCanvasserId] = useState<string>("");
  const [weekStart, setWeekStart] = useState<string>(laWeekStartISO());
  const [leads, setLeads] = useState<string>("0");
  const [sits, setSits] = useState<string>("0");
  const [sales, setSales] = useState<string>("0");
  const upsertFn = useServerFn(upsertManualWeekly);

  const peopleQ = useQuery({
    queryKey: ["all_canvassers_simple"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, display_name")
        .order("display_name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const save = useMutation({
    mutationFn: async () => {
      await upsertFn({
        data: {
          canvasser_id: canvasserId,
          week_start: weekStart,
          total_leads: Number(leads),
          total_sits: Number(sits),
          total_sales: Number(sales),
        },
      });
    },
    onSuccess: () => {
      toast.success("Saved · Paycheck engine updated");
      qc.invalidateQueries({ queryKey: ["fleet_status"] });
      setOpen(false);
      setLeads("0");
      setSits("0");
      setSales("0");
    },
    onError: (e: Error) => toast.error(e.message ?? "Failed to save"),
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="lg"
          className="w-full h-12 md:h-14 py-3 md:py-4 text-sm md:text-base font-display uppercase tracking-widest bg-victory text-background hover:bg-victory/90"
        >
          <Plus className="w-5 h-5 mr-2" /> Manual Data Entry
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display uppercase tracking-widest text-neon">
            Manual Weekly Entry
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>CD Rep</Label>
            <Select value={canvasserId} onValueChange={setCanvasserId}>
              <SelectTrigger>
                <SelectValue placeholder="Select canvasser…" />
              </SelectTrigger>
              <SelectContent>
                {(peopleQ.data ?? []).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.display_name ?? "Unknown"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Week (Monday)</Label>
            <Input
              type="date"
              value={weekStart}
              onChange={(e) => setWeekStart(weekStartOfISO(e.target.value))}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label>Total Leads</Label>
              <Input
                type="number"
                min={0}
                value={leads}
                onChange={(e) => setLeads(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Total Sits</Label>
              <Input type="number" min={0} value={sits} onChange={(e) => setSits(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Total Sales</Label>
              <Input
                type="number"
                min={0}
                value={sales}
                onChange={(e) => setSales(e.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Points = Sits + Sales. Pay auto-calculated by the Paycheck Engine and shown in the{" "}
            <em>Payroll</em> tab.
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={() => save.mutate()}
            disabled={!canvasserId || save.isPending}
            className="bg-victory text-background hover:bg-victory/90"
          >
            {save.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

