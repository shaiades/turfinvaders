import { Fragment, useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ArcadePanel, MobileCard, MobileCardHeader, MobileCardList } from "@/components/arcade";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Clock,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  History,
  Save,
  Trash2,
  AlertTriangle,
  Utensils,
  CalendarOff,
  CalendarPlus,
  KeyRound,
  Square,
} from "lucide-react";
import { AdminAbsenceDialog } from "@/components/AdminAbsenceDialog";
import { TimeClockReviewQueue } from "@/components/TimeClockReviewQueue";
import { TimeClockBackfill } from "@/components/TimeClockBackfill";
import { TimeClockExceptions } from "@/components/TimeClockExceptions";
import { ReasonDialog } from "@/components/ReasonDialog";
import { TimeEntryAuditSheet } from "@/components/TimeEntryAuditSheet";
import { DayOffQueue } from "@/components/DayOffQueue";
import { OfficeTimeOffApproverSettings } from "@/components/OfficeTimeOffApproverSettings";
import { useAuth } from "@/hooks/useAuth";
import { DayOffWeekStrip } from "@/components/DayOffWeekStrip";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import {
  addDaysISO,
  dateFromISO,
  laTimeHM,
  laTodayISO,
  laWallFromISO,
  laWallToUtcISO,
  laWeekStartISO,
  monthStartISO,
  nextMonthStartISO,
  toISODate,
  weekStartOfISO,
} from "@/lib/dates";
import { splitWeekHours } from "@/lib/pay";
import { invalidatePunchCaches } from "@/lib/time-clock-keys";

/** The admin range: a day, a Mon–Sun workweek (the payroll unit), a
 *  calendar month, or anything custom. Data is always FETCHED padded to
 *  full workweeks so the CA overtime split (daily 8/12, weekly 40, 7th
 *  day — per Mon–Sun workweek) is computed on complete weeks, whatever
 *  slice is displayed. */
type RangeMode = "day" | "week" | "month" | "custom";

const RANGE_MODES: Array<{ mode: RangeMode; label: string }> = [
  { mode: "day", label: "Day" },
  { mode: "week", label: "Week" },
  { mode: "month", label: "Month" },
  { mode: "custom", label: "Custom" },
];

/** Mon=0 … Sun=6 slot for an ISO date (UTC-noon trick: no TZ drift). */
const weekSlotOf = (iso: string) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;

// Weeks anchor to the LA Monday (midnight PT reset). Every editable field is
// a PACIFIC wall time (owner directive 2026-07-20) — the old helpers here
// used the viewer's device timezone, which silently shifted punches for
// anyone editing from outside LA.
const toLocalInput = laWallFromISO;
const fromLocalInput = laWallToUtcISO;
const toTimeInput = laTimeHM;

type Meal = { id: string; meal_start: string; meal_end: string | null };
type Entry = {
  id: string;
  user_id: string;
  clock_in: string;
  clock_out: string | null;
  log_date: string;
  billable_hours: number;
  entry_source: string;
  needs_correction: boolean;
  meal_status: string;
  second_meal_status: string;
  rest_break_status: string;
  meal_periods: Meal[];
  rest_breaks: Array<{ id: string; break_start: string; break_end: string | null }>;
};
type Profile = { id: string; display_name: string; is_active?: boolean; is_placeholder?: boolean };

/** The lunch a row shows and edits: the earliest still-open or real-length
 *  meal. admin_set_meal always rewrites the earliest row and collapses any
 *  extras to zero length, so after a manager fix this IS the recorded lunch;
 *  `extra` counts additional worker-punched breaks still deducting time. */
function lunchOf(e: Entry) {
  const meals = (e.meal_periods ?? [])
    .filter((m) => m.meal_end === null || m.meal_end !== m.meal_start)
    .sort((a, b) => a.meal_start.localeCompare(b.meal_start));
  return { lunch: meals[0] ?? null, extra: Math.max(0, meals.length - 1) };
}

/** Meal states that need a human before payroll can approve the week. */
const MEAL_ATTENTION: Record<string, string> = {
  pending: "meal ?",
  unrecorded: "lunch times needed",
  missed: "no lunch · premium",
  taken_late: "late lunch · premium",
};

/** Rest-break states worth a reviewer's eyes ('pending' never blocks payroll
 *  but it is an unanswered compliance question; 'missed' pays a premium). */
const REST_ATTENTION: Record<string, string> = {
  pending: "breaks ?",
  missed: "missed break · premium",
};

/** Does this entry have an attestation state a manager can resolve? */
const canResolve = (e: Entry) =>
  !!e.clock_out &&
  (e.meal_status === "pending" ||
    e.meal_status === "unrecorded" ||
    e.rest_break_status === "pending");

/** Save/Void pair — one component for the mobile card (labeled, full-width)
 *  and the desktop row (compact icons) so the dirty styling, disabled logic,
 *  and the reason prompts can never drift between views. Lunch edits ride the
 *  same Save: the row's Lunch Out/In fields are part of the form. */
function TimeEntryActions({
  compact = false,
  dirty,
  saving,
  deleting,
  onSave,
  onVoid,
  onHistory,
  onResolve,
}: {
  compact?: boolean;
  dirty: boolean;
  saving: boolean;
  deleting: boolean;
  onSave: () => void;
  onVoid: () => void;
  onHistory: () => void;
  /** Present when the entry has an unresolved meal/rest attestation state. */
  onResolve?: () => void;
}) {
  return (
    <div className={compact ? "flex items-center justify-end gap-1" : "flex gap-2"}>
      <Button
        size="sm"
        variant={dirty ? "default" : "outline"}
        disabled={!dirty || saving}
        onClick={onSave}
        className={cn(
          !compact && "flex-1",
          dirty && "bg-victory text-background hover:bg-victory/90",
        )}
      >
        <Save className="w-3.5 h-3.5" />
        {!compact && "Save"}
      </Button>
      {onResolve && (
        <Button
          size="sm"
          variant="outline"
          onClick={onResolve}
          title="Resolve the lunch / rest-break question on this shift"
          className={cn(!compact && "flex-1", "border-warning/50 text-warning")}
        >
          <ClipboardCheck className="w-3.5 h-3.5" />
          {!compact && "Resolve"}
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={deleting}
        onClick={onVoid}
        className={cn(!compact && "flex-1")}
      >
        <Trash2 className="w-3.5 h-3.5 text-destructive" />
        {!compact && "Void"}
      </Button>
      <Button size="sm" variant="outline" onClick={onHistory} title="Change history (audit trail)">
        <History className="w-3.5 h-3.5" />
        {!compact && "History"}
      </Button>
    </div>
  );
}

/** Worker sign-off chip. undefined = attestation table not deployed yet
 *  (silent); null = no sign-off this week. */
function AttestChip({ a }: { a: { status: string; note?: string | null } | null | undefined }) {
  if (a === undefined) return null;
  if (a === null) {
    return (
      <span className="text-[9px] font-display uppercase tracking-widest text-muted-foreground border border-border rounded px-1">
        not attested
      </span>
    );
  }
  return a.status === "confirmed" ? (
    <span className="text-[9px] font-display uppercase tracking-widest text-victory border border-victory/40 rounded px-1">
      attested ✓
    </span>
  ) : (
    <span
      className="text-[9px] font-display uppercase tracking-widest text-destructive border border-destructive/40 rounded px-1"
      title={a.note ?? undefined}
    >
      disputed{a.note ? ` · “${a.note}”` : ""}
    </span>
  );
}

/** Chip row under a name: provenance + meal/rest state that needs eyes. */
function EntryFlags({ e }: { e: Entry }) {
  const meal = MEAL_ATTENTION[e.meal_status];
  const secondMeal = ["missed", "taken_late"].includes(e.second_meal_status)
    ? "2nd meal · premium"
    : null;
  const rest = e.clock_out ? REST_ATTENTION[e.rest_break_status] : null;
  const { extra } = lunchOf(e);
  if (
    e.entry_source !== "auto_closed" &&
    !e.needs_correction &&
    !meal &&
    !secondMeal &&
    !rest &&
    extra === 0
  )
    return null;
  return (
    <span className="inline-flex flex-wrap gap-1 ml-2 align-middle">
      {e.entry_source === "auto_closed" && (
        <span className="text-[9px] font-display uppercase tracking-widest text-warning border border-warning/40 rounded px-1">
          auto-closed
        </span>
      )}
      {e.needs_correction && (
        <span className="text-[9px] font-display uppercase tracking-widest text-destructive border border-destructive/40 rounded px-1">
          needs review
        </span>
      )}
      {meal && (
        <span className="text-[9px] font-display uppercase tracking-widest text-warning border border-warning/40 rounded px-1">
          {meal}
        </span>
      )}
      {secondMeal && (
        <span
          className="text-[9px] font-display uppercase tracking-widest text-warning border border-warning/40 rounded px-1"
          title="Workday over 10h without a second 30-minute meal before the 10th hour (LC 512)."
        >
          {secondMeal}
        </span>
      )}
      {rest && (
        <span
          className="text-[9px] font-display uppercase tracking-widest text-warning border border-warning/40 rounded px-1"
          title="10-minute paid rest breaks — punched, attested at clock-out, or Resolve."
        >
          {rest}
        </span>
      )}
      {(e.rest_breaks?.length ?? 0) > 0 && (
        <span
          className="text-[9px] font-display uppercase tracking-widest text-neon border border-neon/40 rounded px-1"
          title={`Punched rest breaks (PT): ${(e.rest_breaks ?? [])
            .map((b) => `${laTimeHM(b.break_start)}–${b.break_end ? laTimeHM(b.break_end) : "…"}`)
            .join(", ")} — paid time, nothing deducted.`}
        >
          {e.rest_breaks.length}×10 punched
        </span>
      )}
      {extra > 0 && (
        <span
          className="text-[9px] font-display uppercase tracking-widest text-warning border border-warning/40 rounded px-1"
          title="Extra punched breaks also deduct time. Saving the lunch fields folds everything into that one lunch."
        >
          +{extra} break{extra > 1 ? "s" : ""}
        </span>
      )}
    </span>
  );
}

/** Admin: the whole crew. Captains mount it with scope={{teamId}} — their
 *  van only, no Passes (a manager power); the adjust RPCs enforce the same
 *  team boundary (and never-self) server-side. `initial` is the deep-link
 *  arm (payroll ledger → "view in timesheets"): open on a week + person. */
export function TimesheetEditor({
  scope,
  initial,
}: {
  scope?: { teamId: string };
  initial?: { week?: string; person?: string };
}) {
  const qc = useQueryClient();
  const { realRole } = useAuth();
  const [mode, setMode] = useState<RangeMode>("week");
  // The anchor date the day/week/month ranges derive from.
  const [anchor, setAnchor] = useState<string>(() =>
    initial?.week ? weekStartOfISO(initial.week) : laWeekStartISO(),
  );
  const [customFrom, setCustomFrom] = useState(() => addDaysISO(laTodayISO(), -13));
  const [customTo, setCustomTo] = useState(laTodayISO);
  const [filterUser, setFilterUser] = useState<string>(initial?.person ?? "");
  const [needsReviewOnly, setNeedsReviewOnly] = useState(false);
  const [addEntryOpen, setAddEntryOpen] = useState(false);
  const [addEntryUserId, setAddEntryUserId] = useState<string | null>(null);
  const [passesOpen, setPassesOpen] = useState(false);
  const [absenceOpen, setAbsenceOpen] = useState(false);
  const [weekPickerOpen, setWeekPickerOpen] = useState(false);
  const [auditFor, setAuditFor] = useState<{ ids: string[]; title: string } | null>(null);
  // The entry whose meal/rest attestation a manager is resolving.
  const [resolveFor, setResolveFor] = useState<{ entry: Entry; name: string } | null>(null);
  // The pending audited change awaiting its reason (ReasonDialog).
  const [reasonReq, setReasonReq] = useState<
    | {
        kind: "save";
        id: string;
        clock: { clock_in: string; clock_out: string | null } | null;
        meal: { start: string; end: string } | null;
        prompt: string;
      }
    | { kind: "void"; id: string; prompt: string }
    | { kind: "clockout"; id: string; clockIn: string; prompt: string }
    | null
  >(null);
  // Lunch fields are HH:MM wall times on the shift's own day; clock fields
  // stay full datetime-local strings.
  const [edits, setEdits] = useState<
    Record<
      string,
      { clock_in?: string; clock_out?: string | null; lunch_out?: string; lunch_in?: string }
    >
  >({});

  // The displayed range…
  const { start, end } = useMemo(() => {
    if (mode === "day") return { start: anchor, end: anchor };
    if (mode === "week") {
      const s = weekStartOfISO(anchor);
      return { start: s, end: addDaysISO(s, 6) };
    }
    if (mode === "month") {
      const s = monthStartISO(anchor);
      return { start: s, end: addDaysISO(nextMonthStartISO(s), -1) };
    }
    return customFrom <= customTo
      ? { start: customFrom, end: customTo }
      : { start: customTo, end: customFrom };
  }, [mode, anchor, customFrom, customTo]);
  // …and the full Mon–Sun workweeks that cover it (OT math needs whole weeks).
  const padStart = weekStartOfISO(start);
  const padEnd = addDaysISO(weekStartOfISO(end), 6);

  const shiftRange = (delta: 1 | -1) => {
    if (mode === "day") setAnchor((a) => addDaysISO(a, delta));
    else if (mode === "week") setAnchor((a) => addDaysISO(weekStartOfISO(a), delta * 7));
    else if (mode === "month") {
      setAnchor((a) => {
        const s = monthStartISO(a);
        return delta === 1 ? nextMonthStartISO(s) : monthStartISO(addDaysISO(s, -1));
      });
    }
  };

  const rangeLabel = useMemo(() => {
    const d = (iso: string, opts: Intl.DateTimeFormatOptions) =>
      dateFromISO(iso).toLocaleDateString(undefined, opts);
    if (mode === "day") return d(start, { weekday: "short", month: "short", day: "numeric" });
    if (mode === "month") return d(start, { month: "long", year: "numeric" });
    return `${d(start, { month: "short", day: "numeric" })} – ${d(end, { month: "short", day: "numeric", year: "numeric" })}`;
  }, [mode, start, end]);

  const { data, isLoading } = useQuery({
    queryKey: ["timesheets", padStart, padEnd, scope?.teamId ?? "all"],
    queryFn: async () => {
      let profilesQ = supabase
        .from("profiles")
        .select("id, display_name, is_active, is_placeholder");
      if (scope) profilesQ = profilesQ.eq("team_id", scope.teamId);
      const profilesRes = await profilesQ;
      if (profilesRes.error) throw profilesRes.error;
      const profiles = (profilesRes.data ?? []) as Profile[];

      let entriesQ = supabase
        .from("time_entries")
        .select(
          "id, user_id, clock_in, clock_out, log_date, billable_hours, entry_source, needs_correction, meal_status, second_meal_status, rest_break_status, meal_periods (id, meal_start, meal_end), rest_breaks (id, break_start, break_end)",
        )
        .gte("log_date", padStart)
        .lte("log_date", padEnd)
        .is("voided_at", null)
        .order("log_date", { ascending: false })
        .order("clock_in", { ascending: false });
      if (scope) {
        const ids = profiles.map((p) => p.id);
        if (ids.length === 0) return { entries: [] as Entry[], profiles };
        entriesQ = entriesQ.in("user_id", ids);
      }
      const entriesRes = await entriesQ;
      if (entriesRes.error) throw entriesRes.error;
      return {
        entries: (entriesRes.data ?? []) as Entry[],
        profiles,
      };
    },
  });

  const profileById = useMemo(
    () => new Map((data?.profiles ?? []).map((p) => [p.id, p])),
    [data?.profiles],
  );

  // Pickers (backfill, passes, absence) offer ACTIVE people only; the full
  // list stays for naming archived people's historical rows.
  const pickerProfiles = useMemo(
    () => (data?.profiles ?? []).filter((p) => p.is_active !== false && !p.is_placeholder),
    [data?.profiles],
  );

  // Worker sign-off per person — a WEEKLY concept, queried (and shown) only
  // when the range is one workweek. Errors read as "not deployed yet".
  const attestQ = useQuery({
    enabled: mode === "week",
    queryKey: ["week-attestations", start],
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("time_week_attestations")
        .select("user_id, status, note, hours_at_attestation")
        .eq("week_start", start)
        .is("superseded_at", null);
      if (error) return null;
      return new Map(rows.map((r) => [r.user_id, r]));
    },
  });

  const visibleEntries = useMemo(() => {
    // The fetch is padded to full workweeks; the table shows the range.
    let list = (data?.entries ?? []).filter((e) => e.log_date >= start && e.log_date <= end);
    if (needsReviewOnly) {
      list = list.filter(
        (e) =>
          e.needs_correction ||
          !!MEAL_ATTENTION[e.meal_status] ||
          ["missed", "taken_late"].includes(e.second_meal_status) ||
          (!!e.clock_out && !!REST_ATTENTION[e.rest_break_status]),
      );
    }
    if (!filterUser) return list;
    const q = filterUser.toLowerCase();
    return list.filter((e) => {
      const n = profileById.get(e.user_id)?.display_name?.toLowerCase() ?? "";
      return n.includes(q);
    });
  }, [data?.entries, start, end, filterUser, needsReviewOnly, profileById]);

  // Range hours per person — the number the header shows, summed over the
  // DISPLAYED days only.
  const totalsByUser = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of data?.entries ?? []) {
      if (e.log_date < start || e.log_date > end) continue;
      m.set(e.user_id, (m.get(e.user_id) ?? 0) + Number(e.billable_hours ?? 0));
    }
    return m;
  }, [data?.entries, start, end]);

  // CA overtime split per person, computed per Mon–Sun workweek on the
  // PADDED data (daily 8/12, weekly 40, 7th-day — splitWeekHours mirrors
  // calc_weekly_paycheck; verify:overtime keeps them in step). For the week
  // range this is exact; for month/custom it sums every workweek the range
  // touches, which can include a few adjacent padded days.
  const splitByUser = useMemo(() => {
    const dayHours = new Map<string, Map<string, number[]>>(); // user → week → Mon..Sun
    for (const e of data?.entries ?? []) {
      if (!e.clock_out) continue;
      const wk = weekStartOfISO(e.log_date);
      const byWeek = dayHours.get(e.user_id) ?? new Map<string, number[]>();
      const days = byWeek.get(wk) ?? [0, 0, 0, 0, 0, 0, 0];
      days[weekSlotOf(e.log_date)] += Number(e.billable_hours ?? 0);
      byWeek.set(wk, days);
      dayHours.set(e.user_id, byWeek);
    }
    const out = new Map<string, { reg: number; ot: number; dt: number }>();
    for (const [userId, byWeek] of dayHours) {
      const sum = { reg: 0, ot: 0, dt: 0 };
      for (const days of byWeek.values()) {
        const s = splitWeekHours(days);
        sum.reg += s.reg;
        sum.ot += s.ot;
        sum.dt += s.dt;
      }
      out.set(userId, sum);
    }
    return out;
  }, [data?.entries]);

  // All history edits flow through the reasoned RPCs: the database rejects a
  // privileged time edit without a reason, and every change lands in
  // time_entry_audit with actor + before/after. log_date is stamped
  // server-side from the LA calendar day of the new clock-in. One save
  // commits the whole row — punch times via admin_update_time_entry, lunch
  // via admin_set_meal — under the same reason.
  const saveMut = useMutation({
    mutationFn: async ({
      id,
      clock,
      meal,
      reason,
    }: {
      id: string;
      clock: { clock_in: string; clock_out: string | null } | null;
      meal: { start: string; end: string } | null;
      reason: string;
    }) => {
      if (clock) {
        const { error } = await supabase.rpc("admin_update_time_entry", {
          _id: id,
          _clock_in: clock.clock_in,
          // null = still clocked in — the RPC accepts SQL NULL for this
          // required arg; the generated types can't express that.
          _clock_out: clock.clock_out as unknown as string,
          _reason: reason,
        });
        if (error) throw error;
      }
      if (meal) {
        const { error } = await supabase.rpc("admin_set_meal", {
          _time_entry_id: id,
          _meal_start: meal.start,
          _meal_end: meal.end,
          _reason: reason,
        });
        if (error)
          throw new Error(
            clock ? `Punch times saved, but the lunch didn't: ${error.message}` : error.message,
          );
      }
    },
    onSuccess: (_d, vars) => {
      toast.success("Entry saved — hours repriced");
      setEdits((e) => {
        const { [vars.id]: _omit, ...rest } = e;
        return rest;
      });
      invalidatePunchCaches(qc);
    },
    onError: (e: Error) => toast.error("Update failed", { description: e.message }),
  });

  const voidMut = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) => {
      const { error } = await supabase.rpc("void_time_entry", { _id: id, _reason: reason });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Time entry voided");
      invalidatePunchCaches(qc);
    },
    onError: (e: Error) => toast.error("Void failed", { description: e.message }),
  });

  function saveRow(e: Entry) {
    const edit = edits[e.id];
    if (!edit) return;
    let clockIn = e.clock_in;
    let clockOut: string | null = e.clock_out;
    const clockDirty = edit.clock_in !== undefined || edit.clock_out !== undefined;
    if (edit.clock_in !== undefined) {
      const iso = fromLocalInput(edit.clock_in);
      if (!iso) {
        toast.error("Invalid clock-in time");
        return;
      }
      clockIn = iso;
    }
    if (edit.clock_out !== undefined) {
      if (edit.clock_out === "" || edit.clock_out === null) {
        clockOut = null;
      } else {
        const iso = fromLocalInput(edit.clock_out);
        if (!iso) {
          toast.error("Invalid clock-out time");
          return;
        }
        clockOut = iso;
      }
    }

    // Lunch: HH:MM fields anchored to the shift's day AS SAVED (edited
    // clock-in included), so fixing a wrong punch date moves the lunch with
    // it in the same save. An untouched field falls back to the recorded
    // lunch so editing just one side works.
    let meal: { start: string; end: string } | null = null;
    if (edit.lunch_out !== undefined || edit.lunch_in !== undefined) {
      const { lunch } = lunchOf(e);
      const outHM = edit.lunch_out ?? toTimeInput(lunch?.meal_start ?? null);
      const inHM = edit.lunch_in ?? toTimeInput(lunch?.meal_end ?? null);
      if (!outHM && !inHM) {
        toast.error(
          lunch
            ? "Recorded lunches can't be erased — type the corrected times instead."
            : "Enter both lunch times, or leave them blank.",
        );
        return;
      }
      if (!outHM || !inHM) {
        toast.error("Lunch needs both times — out and back in.");
        return;
      }
      // LA wall times on the shift's LA day — never the viewer's timezone.
      const day = laWallFromISO(clockIn).slice(0, 10);
      const startISO = laWallToUtcISO(`${day}T${outHM}`);
      const endISO = laWallToUtcISO(`${day}T${inHM}`);
      if (!startISO || !endISO) {
        toast.error("Invalid lunch time");
        return;
      }
      if (endISO <= startISO) {
        toast.error("Lunch end must be after lunch start");
        return;
      }
      if (
        new Date(startISO).getTime() < new Date(clockIn).getTime() ||
        (clockOut && new Date(endISO).getTime() > new Date(clockOut).getTime())
      ) {
        toast.error("Lunch must fall inside the shift", {
          description: "Off by design? Fix the clock-in/out times in the same save.",
        });
        return;
      }
      meal = { start: startISO, end: endISO };
    }

    if (!clockDirty && !meal) return;
    const name = profileById.get(e.user_id)?.display_name ?? "this player";
    setReasonReq({
      kind: "save",
      id: e.id,
      clock: clockDirty ? { clock_in: clockIn, clock_out: clockOut } : null,
      meal,
      prompt: `Save the corrected times on ${name}'s ${e.log_date} entry.`,
    });
  }

  function voidRow(e: Entry, name: string) {
    setReasonReq({
      kind: "void",
      id: e.id,
      prompt: `Void ${name}'s ${e.log_date} entry — it stops counting toward hours and pay.`,
    });
  }

  // One-tap version of the same reasoned save — ends the shift right now,
  // for the worker who left without punching out. Blocked mid-lunch: fix the
  // real lunch times on the row first, or the deduction comes out wrong.
  function clockOutNow(e: Entry) {
    const name = profileById.get(e.user_id)?.display_name ?? "this player";
    const { lunch } = lunchOf(e);
    if (lunch && !lunch.meal_end) {
      toast.error(`${name} is on lunch`, {
        description: "Set their real Lunch In time on this row first, then clock them out.",
      });
      return;
    }
    setReasonReq({
      kind: "clockout",
      id: e.id,
      clockIn: e.clock_in,
      prompt: `Clock ${name} out as of right now.`,
    });
  }

  function submitReason(reason: string) {
    if (!reasonReq) return;
    if (reasonReq.kind === "save") {
      saveMut.mutate({ id: reasonReq.id, clock: reasonReq.clock, meal: reasonReq.meal, reason });
    } else if (reasonReq.kind === "void") {
      voidMut.mutate({ id: reasonReq.id, reason });
    } else {
      saveMut.mutate({
        id: reasonReq.id,
        clock: { clock_in: reasonReq.clockIn, clock_out: new Date().toISOString() },
        meal: null,
        reason,
      });
    }
    setReasonReq(null);
  }

  /** "12.0 reg · 3.5 OT · 1.0 DT" — exact for a week; for month/custom it
   *  covers every workweek the range touches (how payroll will pay them). */
  const splitLabel = (s: { reg: number; ot: number; dt: number } | null) => {
    if (!s || mode === "day") return null;
    if (s.ot + s.dt <= 0) return null;
    return `${s.reg.toFixed(1)} reg · ${s.ot.toFixed(1)} OT${s.dt > 0 ? ` · ${s.dt.toFixed(1)} DT` : ""}`;
  };

  // One handler for every editable field (mobile/desktop × clock/lunch).
  const editField = (
    id: string,
    field: "clock_in" | "clock_out" | "lunch_out" | "lunch_in",
    value: string,
  ) => setEdits((s) => ({ ...s, [id]: { ...s[id], [field]: value } }));

  // Shared by the desktop table and mobile card list so both render identical
  // edit state through the same handlers.
  const rows = useMemo(
    () =>
      visibleEntries.map((e) => {
        const edit = edits[e.id] ?? {};
        const { lunch } = lunchOf(e);
        return {
          e,
          name: profileById.get(e.user_id)?.display_name ?? "Unknown",
          edit,
          dirty:
            edit.clock_in !== undefined ||
            edit.clock_out !== undefined ||
            edit.lunch_out !== undefined ||
            edit.lunch_in !== undefined,
          inVal: edit.clock_in ?? toLocalInput(e.clock_in),
          outVal: edit.clock_out !== undefined ? (edit.clock_out ?? "") : toLocalInput(e.clock_out),
          lunchOutVal: edit.lunch_out ?? toTimeInput(lunch?.meal_start ?? null),
          lunchInVal: edit.lunch_in ?? toTimeInput(lunch?.meal_end ?? null),
          // Open meal punch = they're at lunch right now.
          onLunchNow: !!lunch && !lunch.meal_end && edit.lunch_in === undefined,
        };
      }),
    [visibleEntries, edits, profileById],
  );

  // One section per person: name, week rollup, compliance chips, and the
  // person-level tools (Add day, History). Day-ordered rows nest inside.
  const groups = useMemo(() => {
    const byUser = new Map<string, typeof rows>();
    for (const r of rows) {
      const list = byUser.get(r.e.user_id) ?? [];
      list.push(r);
      byUser.set(r.e.user_id, list);
    }
    return [...byUser.entries()]
      .map(([userId, list]) => {
        const dayTotals = new Map<string, number>();
        for (const r of list) {
          dayTotals.set(
            r.e.log_date,
            (dayTotals.get(r.e.log_date) ?? 0) + Number(r.e.billable_hours ?? 0),
          );
        }
        const rangeTotal = totalsByUser.get(userId) ?? 0;
        return {
          userId,
          name: list[0].name,
          list,
          rangeTotal,
          split: splitByUser.get(userId) ?? null,
          otDay: [...dayTotals.values()].some((h) => h > 8),
          over40: mode === "week" && rangeTotal > 40,
          reviewCount: list.filter((r) => r.e.needs_correction).length,
          mealCount: list.filter((r) => MEAL_ATTENTION[r.e.meal_status]).length,
          restCount: list.filter((r) => r.e.clock_out && REST_ATTENTION[r.e.rest_break_status])
            .length,
          attestation:
            mode === "week" && attestQ.data ? (attestQ.data.get(userId) ?? null) : undefined,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [rows, totalsByUser, splitByUser, mode, attestQ.data]);

  const grand = useMemo(
    () => ({
      people: groups.length,
      hours: groups.reduce((s, g) => s + g.rangeTotal, 0),
      ot: groups.reduce((s, g) => s + (g.split?.ot ?? 0), 0),
      dt: groups.reduce((s, g) => s + (g.split?.dt ?? 0), 0),
    }),
    [groups],
  );

  const groupHeaderChips = (g: (typeof groups)[number]) => (
    <span className="inline-flex flex-wrap items-center gap-1">
      {g.otDay && (
        <span className="text-[9px] font-display uppercase tracking-widest text-neon border border-neon/40 rounded px-1">
          OT
        </span>
      )}
      {g.over40 && (
        <span className="text-[9px] font-display uppercase tracking-widest text-neon border border-neon/40 rounded px-1">
          40h+
        </span>
      )}
      {g.reviewCount > 0 && (
        <span className="text-[9px] font-display uppercase tracking-widest text-destructive border border-destructive/40 rounded px-1">
          {g.reviewCount} to review
        </span>
      )}
      {g.mealCount > 0 && (
        <span className="text-[9px] font-display uppercase tracking-widest text-warning border border-warning/40 rounded px-1">
          {g.mealCount} meal
        </span>
      )}
      {g.restCount > 0 && (
        <span className="text-[9px] font-display uppercase tracking-widest text-warning border border-warning/40 rounded px-1">
          {g.restCount} rest
        </span>
      )}
      <AttestChip a={g.attestation} />
    </span>
  );

  const groupHeaderActions = (g: (typeof groups)[number]) => (
    <span className="inline-flex items-center gap-1">
      <Button
        size="sm"
        variant="ghost"
        className="min-h-11 md:min-h-7 md:h-7 px-2 text-[9px] font-display uppercase tracking-widest text-muted-foreground"
        onClick={() => {
          setAddEntryUserId(g.userId);
          setAddEntryOpen(true);
        }}
      >
        <CalendarPlus className="w-3 h-3 mr-1" />
        Add day
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="min-h-11 md:min-h-7 md:h-7 px-2 text-[9px] font-display uppercase tracking-widest text-muted-foreground"
        onClick={() =>
          setAuditFor({ ids: g.list.map((r) => r.e.id), title: `${g.name} · range history` })
        }
      >
        <History className="w-3 h-3 mr-1" />
        History
      </Button>
    </span>
  );

  return (
    <div className="space-y-4">
      {/* Flagged punches — approve here (one tap or Approve all), Locate
          jumps to the editable row below. HR/Admin surface only (owner ask
          2026-12-17: Zuleyma owns time-clock approval; the queue left the
          mentor Command dashboards). */}
      {!scope && (
        <TimeClockReviewQueue
          onLocate={(row) => {
            setMode("week");
            setAnchor(weekStartOfISO(row.log_date));
            setFilterUser(row.name);
            setNeedsReviewOnly(false);
          }}
        />
      )}
      {/* Pending day-off requests, all vans (captains review theirs on
          Command). Silent when empty or pre-deploy. */}
      {!scope && <DayOffQueue />}
      {/* Which owners approve OFFICE staff time off (Tyler + Shai — owner
          decision 2026-11-23). Owner-only; silent pre-deploy. */}
      {!scope && realRole === "owner" && <OfficeTimeOffApproverSettings />}

      <ArcadePanel
        title={scope ? "Crew Timesheets" : "Timesheets"}
        action={
          <div className="flex items-center gap-2">
            <Dialog
              open={addEntryOpen}
              onOpenChange={(o) => {
                setAddEntryOpen(o);
                if (!o) setAddEntryUserId(null);
              }}
            >
              <DialogTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  className="font-display text-[10px] tracking-widest uppercase"
                >
                  <CalendarPlus className="w-3.5 h-3.5 mr-1.5" />
                  Add Entry
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle className="font-display uppercase tracking-widest text-sm">
                    Backfill · Add Entry
                  </DialogTitle>
                  <DialogDescription>
                    Create a whole shift for anyone — a missed punch, a forgotten day, a new hire's
                    first shift.
                  </DialogDescription>
                </DialogHeader>
                <TimeClockBackfill
                  profiles={pickerProfiles}
                  initialUserId={addEntryUserId ?? undefined}
                  onDone={() => setAddEntryOpen(false)}
                />
              </DialogContent>
            </Dialog>
            <Dialog open={absenceOpen} onOpenChange={setAbsenceOpen}>
              <DialogTrigger asChild>
                <Button
                  size="sm"
                  variant="outline"
                  className="font-display text-[10px] tracking-widest uppercase"
                >
                  <CalendarOff className="w-3.5 h-3.5 mr-1.5" />
                  Absence
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle className="font-display uppercase tracking-widest text-sm">
                    Mark an absence
                  </DialogTitle>
                  <DialogDescription>
                    Sick / excused / unexcused / no-show — any date or range, past days included. It
                    lands approved; the person gets a notification.
                  </DialogDescription>
                </DialogHeader>
                <AdminAbsenceDialog
                  profiles={pickerProfiles}
                  onDone={() => setAbsenceOpen(false)}
                />
              </DialogContent>
            </Dialog>
            {!scope && (
              <Dialog open={passesOpen} onOpenChange={setPassesOpen}>
                <DialogTrigger asChild>
                  <Button
                    size="sm"
                    variant="outline"
                    className="font-display text-[10px] tracking-widest uppercase"
                  >
                    <KeyRound className="w-3.5 h-3.5 mr-1.5" />
                    Passes
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-lg">
                  <DialogHeader>
                    <DialogTitle className="font-display uppercase tracking-widest text-sm">
                      Early / Late Passes
                    </DialogTitle>
                    <DialogDescription>
                      Pre-approve one day's early clock-in or late finish so it never flags.
                    </DialogDescription>
                  </DialogHeader>
                  <TimeClockExceptions profiles={pickerProfiles} />
                </DialogContent>
              </Dialog>
            )}
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded border border-border overflow-hidden">
              {RANGE_MODES.map((m) => (
                <button
                  key={m.mode}
                  type="button"
                  onClick={() => setMode(m.mode)}
                  className={cn(
                    "min-h-11 md:min-h-8 px-2.5 text-[10px] font-display uppercase tracking-widest transition-colors",
                    mode === m.mode
                      ? "bg-neon/15 text-neon"
                      : "text-muted-foreground hover:bg-surface-elevated",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {mode === "custom" ? (
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-[150px] text-base md:text-xs"
                />
                <span className="text-muted-foreground text-xs">–</span>
                <Input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-[150px] text-base md:text-xs"
                />
              </div>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => shiftRange(-1)}>
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <Popover open={weekPickerOpen} onOpenChange={setWeekPickerOpen}>
                  <PopoverTrigger asChild>
                    <button
                      type="button"
                      className="font-display text-sm text-neon px-2 tabular-nums min-h-11 md:min-h-8 hover:underline"
                      title="Jump to a date"
                    >
                      {rangeLabel}
                    </button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      selected={dateFromISO(anchor)}
                      onSelect={(d) => {
                        if (d) {
                          setAnchor(toISODate(d));
                          setWeekPickerOpen(false);
                        }
                      }}
                      initialFocus
                      className="p-3 pointer-events-auto"
                    />
                  </PopoverContent>
                </Popover>
                <Button variant="outline" size="sm" onClick={() => shiftRange(1)}>
                  <ChevronRight className="w-4 h-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setAnchor(laTodayISO())}>
                  {mode === "day" ? "Today" : mode === "week" ? "This Week" : "This Month"}
                </Button>
              </>
            )}
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 min-h-11 md:min-h-0 text-[10px] font-display uppercase tracking-widest text-muted-foreground cursor-pointer">
              <input
                type="checkbox"
                checked={needsReviewOnly}
                onChange={(e) => setNeedsReviewOnly(e.target.checked)}
                className="accent-[var(--warning)] w-4 h-4"
              />
              Needs review
            </label>
            <Input
              value={filterUser}
              onChange={(e) => setFilterUser(e.target.value)}
              placeholder="Filter by CD Rep name…"
              className="max-w-xs"
            />
          </div>
        </div>

        <div className="mt-3 flex items-start gap-2 text-[11px] text-muted-foreground border-l-2 border-warning/60 pl-2">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 text-warning shrink-0" />
          <span>
            Edit any field and hit Save — every change needs a reason and is audited. Flagged and
            auto-closed shifts need resolving before payroll can freeze the week.
          </span>
        </div>

        {/* Approved absences this week — a missing timesheet day with a chip
            here is excused, not a no-show. (Weekly strip: week range only.) */}
        {mode === "week" && <DayOffWeekStrip weekStartISO={start} teamId={scope?.teamId} />}

        {groups.length > 0 && (
          <div className="mt-3 text-[10px] font-display uppercase tracking-widest text-muted-foreground tabular-nums">
            {grand.people} player{grand.people === 1 ? "" : "s"} ·{" "}
            <span className="text-victory">{grand.hours.toFixed(2)}h</span>
            {grand.ot + grand.dt > 0 && (
              <>
                {" "}
                · <span className="text-neon">{grand.ot.toFixed(1)}h OT</span>
                {grand.dt > 0 && <> · {grand.dt.toFixed(1)}h DT</>}
              </>
            )}
          </div>
        )}

        {isLoading ? (
          <div className="text-sm text-muted-foreground">Loading time entries…</div>
        ) : visibleEntries.length === 0 ? (
          <div className="text-sm text-muted-foreground py-8 text-center">
            <Clock className="w-6 h-6 mx-auto mb-2 opacity-40" />
            No time entries in this range.
          </div>
        ) : (
          <>
            <MobileCardList>
              {groups.map((g) => (
                <div key={g.userId} className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-1.5 pt-2">
                    <div className="min-w-0">
                      <span className="font-display text-sm">{g.name}</span>
                      <span className="ml-2 font-display text-xs text-victory tabular-nums">
                        {g.rangeTotal.toFixed(2)}h
                      </span>
                      {splitLabel(g.split) && (
                        <span
                          className="ml-2 text-[9px] text-muted-foreground tabular-nums"
                          title="CA overtime is computed per Mon–Sun workweek; month/custom ranges count every workweek they touch."
                        >
                          {splitLabel(g.split)}
                        </span>
                      )}
                      <div className="mt-0.5">{groupHeaderChips(g)}</div>
                    </div>
                    {groupHeaderActions(g)}
                  </div>
                  {g.list.map(
                    ({
                      e,
                      name,
                      edit,
                      dirty,
                      inVal,
                      outVal,
                      lunchOutVal,
                      lunchInVal,
                      onLunchNow,
                    }) => (
                      <MobileCard key={e.id}>
                        <MobileCardHeader
                          left={
                            <>
                              <span className="tabular-nums">{e.log_date}</span>
                              <EntryFlags e={e} />
                            </>
                          }
                          right={
                            <span className="text-neon tabular-nums">
                              {Number(e.billable_hours ?? 0).toFixed(2)}h
                            </span>
                          }
                        />
                        <label className="block space-y-1">
                          <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                            Clock In
                          </span>
                          <Input
                            type="datetime-local"
                            value={inVal}
                            onChange={(v) => editField(e.id, "clock_in", v.target.value)}
                            className="w-full"
                          />
                        </label>
                        <div className="grid grid-cols-2 gap-2">
                          <label className="block space-y-1">
                            <span className="flex items-center gap-1.5 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                              <Utensils className="w-3 h-3 text-warning" />
                              Lunch Out
                            </span>
                            <Input
                              type="time"
                              value={lunchOutVal}
                              onChange={(v) => editField(e.id, "lunch_out", v.target.value)}
                              className="w-full"
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="flex items-center gap-1.5 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                              Lunch In
                              {onLunchNow && (
                                <span className="text-[9px] text-warning animate-pulse">
                                  out now
                                </span>
                              )}
                            </span>
                            <Input
                              type="time"
                              value={lunchInVal}
                              onChange={(v) => editField(e.id, "lunch_in", v.target.value)}
                              className="w-full"
                            />
                          </label>
                        </div>
                        <label className="block space-y-1">
                          <span className="flex items-center gap-1.5 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                            Clock Out
                            {!e.clock_out && !edit.clock_out && (
                              <button
                                type="button"
                                disabled={saveMut.isPending}
                                onClick={() => clockOutNow(e)}
                                className="inline-flex min-h-11 md:min-h-0 items-center gap-1 normal-case tracking-normal text-victory animate-pulse hover:animate-none hover:underline disabled:opacity-50"
                              >
                                <Square className="w-2.5 h-2.5" />
                                live — tap to clock out
                              </button>
                            )}
                          </span>
                          <Input
                            type="datetime-local"
                            value={outVal}
                            onChange={(v) => editField(e.id, "clock_out", v.target.value)}
                            className="w-full"
                          />
                        </label>
                        <TimeEntryActions
                          dirty={dirty}
                          saving={saveMut.isPending}
                          deleting={voidMut.isPending}
                          onSave={() => saveRow(e)}
                          onVoid={() => voidRow(e, name)}
                          onHistory={() =>
                            setAuditFor({ ids: [e.id], title: `${name} · ${e.log_date}` })
                          }
                          onResolve={
                            canResolve(e) ? () => setResolveFor({ entry: e, name }) : undefined
                          }
                        />
                      </MobileCard>
                    ),
                  )}
                </div>
              ))}
            </MobileCardList>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-[10px] font-display uppercase tracking-widest text-muted-foreground border-b border-border">
                    <th className="text-left py-2 pr-3">CD Rep</th>
                    <th className="text-left py-2 pr-3">Date</th>
                    <th className="text-left py-2 pr-3">Clock In</th>
                    <th className="text-left py-2 pr-3">Lunch Out</th>
                    <th className="text-left py-2 pr-3">Lunch In</th>
                    <th className="text-left py-2 pr-3">Clock Out</th>
                    <th className="text-right py-2 pr-3">Billable</th>
                    <th className="text-right py-2 pr-3">Range Total</th>
                    <th className="text-right py-2 pr-1">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {groups.map((g) => (
                    <Fragment key={g.userId}>
                      <tr className="border-b border-border/60 bg-surface-elevated/30">
                        <td colSpan={9} className="py-1.5 pr-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2">
                              <span className="font-display text-xs">{g.name}</span>
                              <span className="font-display text-[11px] text-victory tabular-nums">
                                {g.rangeTotal.toFixed(2)}h
                              </span>
                              {splitLabel(g.split) && (
                                <span
                                  className="text-[9px] text-muted-foreground tabular-nums"
                                  title="CA overtime is computed per Mon–Sun workweek; month/custom ranges count every workweek they touch."
                                >
                                  {splitLabel(g.split)}
                                </span>
                              )}
                              {groupHeaderChips(g)}
                            </span>
                            {groupHeaderActions(g)}
                          </div>
                        </td>
                      </tr>
                      {g.list.map(
                        ({
                          e,
                          name,
                          edit,
                          dirty,
                          inVal,
                          outVal,
                          lunchOutVal,
                          lunchInVal,
                          onLunchNow,
                        }) => {
                          return (
                            <tr
                              key={e.id}
                              className="border-b border-border/40 transition-colors duration-200 hover:bg-surface-elevated"
                            >
                              <td className="py-2 pr-3 font-medium">
                                {name}
                                <EntryFlags e={e} />
                              </td>
                              <td className="py-2 pr-3 text-xs text-muted-foreground tabular-nums">
                                {e.log_date}
                              </td>
                              <td className="py-2 pr-3">
                                <Input
                                  type="datetime-local"
                                  value={inVal}
                                  onChange={(v) => editField(e.id, "clock_in", v.target.value)}
                                  className="h-8 text-xs w-full min-w-[150px]"
                                />
                              </td>
                              <td className="py-2 pr-3">
                                <Input
                                  type="time"
                                  value={lunchOutVal}
                                  onChange={(v) => editField(e.id, "lunch_out", v.target.value)}
                                  className="h-8 text-xs w-[92px]"
                                />
                              </td>
                              <td className="py-2 pr-3">
                                <div className="flex items-center gap-1">
                                  <Input
                                    type="time"
                                    value={lunchInVal}
                                    onChange={(v) => editField(e.id, "lunch_in", v.target.value)}
                                    className="h-8 text-xs w-[92px]"
                                  />
                                  {onLunchNow && (
                                    <span className="text-[9px] font-display uppercase text-warning animate-pulse">
                                      out now
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 pr-3">
                                <div className="flex items-center gap-1">
                                  <Input
                                    type="datetime-local"
                                    value={outVal}
                                    onChange={(v) => editField(e.id, "clock_out", v.target.value)}
                                    className="h-8 text-xs w-full min-w-[150px]"
                                  />
                                  {!e.clock_out && !edit.clock_out && (
                                    <button
                                      type="button"
                                      disabled={saveMut.isPending}
                                      onClick={() => clockOutNow(e)}
                                      title="Clock them out right now"
                                      className="inline-flex items-center gap-0.5 whitespace-nowrap text-[9px] font-display uppercase text-victory animate-pulse hover:animate-none hover:underline disabled:opacity-50"
                                    >
                                      <Square className="w-2.5 h-2.5" />
                                      live
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 pr-3 text-right font-display text-neon tabular-nums">
                                {Number(e.billable_hours ?? 0).toFixed(2)}h
                              </td>
                              <td className="py-2 pr-3 text-right font-display text-victory tabular-nums">
                                {(totalsByUser.get(e.user_id) ?? 0).toFixed(2)}h
                              </td>
                              <td className="py-2 pr-1 text-right">
                                <TimeEntryActions
                                  compact
                                  dirty={dirty}
                                  saving={saveMut.isPending}
                                  deleting={voidMut.isPending}
                                  onSave={() => saveRow(e)}
                                  onVoid={() => voidRow(e, name)}
                                  onHistory={() =>
                                    setAuditFor({ ids: [e.id], title: `${name} · ${e.log_date}` })
                                  }
                                  onResolve={
                                    canResolve(e)
                                      ? () => setResolveFor({ entry: e, name })
                                      : undefined
                                  }
                                />
                              </td>
                            </tr>
                          );
                        },
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </ArcadePanel>

      <ReasonDialog
        open={!!reasonReq}
        onOpenChange={(o) => !o && setReasonReq(null)}
        title={reasonReq?.kind === "void" ? "Void entry" : "Reason required"}
        prompt={reasonReq?.prompt ?? ""}
        confirmLabel={
          reasonReq?.kind === "void"
            ? "Void"
            : reasonReq?.kind === "clockout"
              ? "Clock Out"
              : "Save"
        }
        destructive={reasonReq?.kind === "void"}
        pending={saveMut.isPending || voidMut.isPending}
        onSubmit={submitReason}
      />

      <TimeEntryAuditSheet
        open={!!auditFor}
        onOpenChange={(o) => !o && setAuditFor(null)}
        entryIds={auditFor?.ids ?? []}
        title={auditFor?.title ?? "Change history"}
      />

      <ResolveStatusDialog target={resolveFor} onClose={() => setResolveFor(null)} />
    </div>
  );
}

/** Manager resolution for the attestation states nobody answered: was the
 *  lunch missed (premium) or just unrecorded, were the rest breaks taken or
 *  missed (premium). This is for when nobody knows the TIMES — when the real
 *  lunch times are known, the row's Lunch Out/In fields are the right fix.
 *  Backed by admin_set_shift_status (reasoned + audited; captains own-team
 *  only, never themselves). */
function ResolveStatusDialog({
  target,
  onClose,
}: {
  target: { entry: Entry; name: string } | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [meal, setMeal] = useState<"" | "missed" | "unrecorded">("");
  const [rest, setRest] = useState<"" | "ok" | "missed">("");
  const [reason, setReason] = useState("");
  const entryId = target?.entry.id;
  useEffect(() => {
    setMeal("");
    setRest("");
    setReason("");
  }, [entryId]);

  const mut = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("admin_set_shift_status", {
        _entry_id: entryId!,
        // Required-but-nullable RPC args (see TimeClockExceptions note).
        _meal: (meal || null) as unknown as string,
        _rest: (rest || null) as unknown as string,
        _reason: reason.trim(),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Resolved — hours repriced");
      invalidatePunchCaches(qc);
      onClose();
    },
    onError: (e: Error) => toast.error("Couldn't resolve", { description: e.message }),
  });

  const e = target?.entry;
  const mealPending = e?.meal_status === "pending";
  const mealUnrecorded = e?.meal_status === "unrecorded";
  const restPending = e?.rest_break_status === "pending";

  const choiceBtn = (active: boolean, danger = false) =>
    cn(
      "min-h-11 md:min-h-9 flex-1 rounded border px-2 text-[10px] font-display uppercase tracking-widest transition-colors",
      active
        ? danger
          ? "border-warning bg-warning/15 text-warning"
          : "border-victory bg-victory/15 text-victory"
        : "border-border text-muted-foreground hover:bg-surface-elevated",
    );

  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display uppercase tracking-widest text-sm">
            Resolve · {target?.name} · {e?.log_date}
          </DialogTitle>
          <DialogDescription>
            For when nobody has the actual times. If the real lunch times are known, enter them on
            the row instead — that resolves it with the record itself.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {(mealPending || mealUnrecorded) && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                Lunch{mealUnrecorded ? " · worker says taken, times unknown" : ""}
              </div>
              <div className="flex flex-col sm:flex-row gap-1.5">
                <button
                  type="button"
                  onClick={() => setMeal(meal === "missed" ? "" : "missed")}
                  className={choiceBtn(meal === "missed", true)}
                >
                  No lunch taken · pay premium
                </button>
                {mealPending && (
                  <button
                    type="button"
                    onClick={() => setMeal(meal === "unrecorded" ? "" : "unrecorded")}
                    className={choiceBtn(meal === "unrecorded")}
                  >
                    Taken, times unknown
                  </button>
                )}
              </div>
            </div>
          )}
          {restPending && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                Rest breaks (paid 10 min per 4h)
              </div>
              <div className="flex flex-col sm:flex-row gap-1.5">
                <button
                  type="button"
                  onClick={() => setRest(rest === "ok" ? "" : "ok")}
                  className={choiceBtn(rest === "ok")}
                >
                  Breaks were taken
                </button>
                <button
                  type="button"
                  onClick={() => setRest(rest === "missed" ? "" : "missed")}
                  className={choiceBtn(rest === "missed", true)}
                >
                  Missed · pay premium
                </button>
              </div>
            </div>
          )}
          <Input
            value={reason}
            onChange={(ev) => setReason(ev.target.value)}
            placeholder='Reason (required) — e.g. "confirmed with worker by text"'
            className="text-base md:text-sm"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" className="min-h-11 md:min-h-9" onClick={onClose}>
              Cancel
            </Button>
            <Button
              disabled={(!meal && !rest) || !reason.trim() || mut.isPending}
              onClick={() => mut.mutate()}
              className="min-h-11 md:min-h-9 bg-victory text-background hover:bg-victory/90"
            >
              Save
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
