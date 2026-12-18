// Employment record on the player sheet (owner decision 2026-12-18, Phase 1
// of the full-app audit): hire date, the employment trail (hired, role
// changes, archived / reactivated / terminated — written by DB triggers no
// matter which path flipped them), and the one-tap Offboard flow that records
// WHY someone left and whether they're rehire-eligible.
//
// Viewers are the people admins only (the sheet lives on /users, gated by
// PEOPLE_ADMIN_ROLES; employment_events RLS matches). Reads fail-open to
// empty until the 20261219120000 migration lands (coaching_notes precedent).

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArchiveRestore,
  BadgeCheck,
  CalendarDays,
  DoorOpen,
  ShieldAlert,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type EmploymentEvent = {
  id: string;
  event: string;
  detail: { role?: string } | null;
  reason: string | null;
  rehire_eligible: boolean | null;
  created_at: string;
};

// New tables/fns are absent from the generated types until the migration
// applies — the casts keep the queries compiling either way (rawTable
// precedent, useScorecard).
const rpc = (fn: string, args: Record<string, unknown>) =>
  supabase.rpc(fn as never, args as never);

const EVENT_LABEL: Record<string, { label: string; icon: typeof UserPlus; tone: string }> = {
  hired: { label: "Hired", icon: UserPlus, tone: "text-victory" },
  role_granted: { label: "Role", icon: BadgeCheck, tone: "text-turf-cyan" },
  role_revoked: { label: "Role removed", icon: BadgeCheck, tone: "text-muted-foreground" },
  archived: { label: "Removed from roster", icon: UserMinus, tone: "text-warning" },
  reactivated: { label: "Reactivated", icon: ArchiveRestore, tone: "text-victory" },
  terminated: { label: "Offboarded", icon: DoorOpen, tone: "text-destructive" },
  note: { label: "Note", icon: ShieldAlert, tone: "text-muted-foreground" },
};

const fmtDay = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    year: "numeric",
  });

export function EmploymentRecord({
  userId,
  name,
  canModify,
}: {
  userId: string;
  name: string;
  canModify: boolean;
}) {
  const qc = useQueryClient();

  const hireQ = useQuery({
    queryKey: ["employment", userId, "hire_date"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("hire_date")
        .eq("id", userId)
        .maybeSingle();
      // Fail-open until the migration adds the column.
      if (error) return null;
      return (data as { hire_date?: string | null } | null)?.hire_date ?? null;
    },
  });

  const eventsQ = useQuery({
    queryKey: ["employment", userId, "events"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("employment_events" as never)
        .select("id, event, detail, reason, rehire_eligible, created_at")
        .eq("user_id" as never, userId)
        .order("created_at", { ascending: false })
        .limit(12);
      if (error) return [] as EmploymentEvent[];
      return (data ?? []) as unknown as EmploymentEvent[];
    },
  });

  const saveHireDate = useMutation({
    mutationFn: async (date: string | null) => {
      const { error } = await rpc("set_hire_date", { _user_id: userId, _hire_date: date });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Hire date saved");
      qc.invalidateQueries({ queryKey: ["employment", userId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const events = eventsQ.data ?? [];

  return (
    <div className="space-y-2">
      <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
        Employment record
      </div>
      <label className="flex items-center gap-2 text-xs">
        <CalendarDays className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
        <span className="text-muted-foreground">Hire date</span>
        <Input
          type="date"
          className="h-9 md:h-8 w-auto text-base md:text-xs"
          defaultValue={hireQ.data ?? ""}
          key={hireQ.data ?? "none"}
          disabled={!canModify || saveHireDate.isPending}
          onBlur={(e) => {
            const v = e.target.value || null;
            if (v !== (hireQ.data ?? null)) saveHireDate.mutate(v);
          }}
          aria-label={`Hire date for ${name}`}
        />
      </label>
      {events.length > 0 && (
        <ul className="space-y-1">
          {events.map((ev) => {
            const def = EVENT_LABEL[ev.event] ?? EVENT_LABEL.note;
            const Icon = def.icon;
            return (
              <li
                key={ev.id}
                className="flex items-start gap-2 rounded border border-border bg-surface px-2.5 py-1.5 text-xs min-w-0"
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${def.tone}`} />
                <span className="min-w-0 flex-1">
                  <span className={`font-semibold ${def.tone}`}>{def.label}</span>
                  {ev.detail?.role ? (
                    <span className="text-muted-foreground"> · {ev.detail.role}</span>
                  ) : null}
                  {ev.reason ? (
                    <span className="block text-muted-foreground truncate">“{ev.reason}”</span>
                  ) : null}
                  {ev.event === "terminated" && ev.rehire_eligible != null && (
                    <span
                      className={`block text-[10px] ${ev.rehire_eligible ? "text-victory" : "text-destructive"}`}
                    >
                      {ev.rehire_eligible ? "Rehire-eligible" : "Not rehire-eligible"}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-[10px] text-muted-foreground whitespace-nowrap">
                  {fmtDay(ev.created_at)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

const OFFBOARD_REASONS = [
  "Quit",
  "Let go — performance",
  "Let go — conduct",
  "Ghosted / stopped showing",
  "Seasonal end",
  "Other",
] as const;

/** The one-tap offboarding dialog: reason + rehire flag → offboard_person()
 *  archives them, revokes the login (existing is_active trigger) and writes
 *  ONE 'terminated' event carrying the reason. */
export function OffboardDialog({
  open,
  onOpenChange,
  userIds,
  name,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Every active profile riding this person's name — duplicates included,
   *  so none is left standing on a roster. */
  userIds: string[];
  name: string;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const [reason, setReason] = useState<string>("");
  const [note, setNote] = useState("");
  const [rehire, setRehire] = useState<boolean | null>(null);

  const offboard = useMutation({
    mutationFn: async () => {
      const fullReason = [reason, note.trim()].filter(Boolean).join(" — ");
      for (const id of userIds) {
        const { error } = await rpc("offboard_person", {
          _user_id: id,
          _reason: fullReason,
          _rehire_eligible: rehire,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(`${name} offboarded — reason on record, login revoked`);
      qc.invalidateQueries();
      onOpenChange(false);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display uppercase tracking-widest text-base">
            Offboard {name}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Removes them from every roster and revokes their login. The reason goes on their
            employment record — history and stats stay, and you can reactivate them anytime.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {OFFBOARD_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason((cur) => (cur === r ? "" : r))}
                className={`min-h-11 md:min-h-8 rounded-full border px-3 text-xs font-semibold transition-colors ${
                  reason === r
                    ? "border-neon/60 bg-neon/15 text-neon"
                    : "border-border text-muted-foreground hover:border-neon/60"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
          <Textarea
            value={note}
            maxLength={400}
            rows={2}
            placeholder="Details (optional) — what happened, last day, anything HR should know"
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Rehire-eligible?</span>
            {([true, false] as const).map((v) => (
              <button
                key={String(v)}
                type="button"
                onClick={() => setRehire((cur) => (cur === v ? null : v))}
                className={`min-h-11 md:min-h-8 rounded-full border px-4 text-xs font-semibold transition-colors ${
                  rehire === v
                    ? v
                      ? "border-victory/60 bg-victory/15 text-victory"
                      : "border-destructive/60 bg-destructive/15 text-destructive"
                    : "border-border text-muted-foreground hover:border-neon/60"
                }`}
              >
                {v ? "Yes" : "No"}
              </button>
            ))}
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={!reason || offboard.isPending}
            onClick={() => offboard.mutate()}
          >
            {offboard.isPending ? "Offboarding…" : "Offboard"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
