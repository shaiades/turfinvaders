// The People hub (owner ask 2026-12-26: "we need to be able to see the
// one-on-ones and everything happening in the app") — the owner/HR People
// tab: a Pulse feed of every people event across the company, then the
// weekly 1-on-1 list with the full card readable inline.
//
// The feed is a client-side merge of five reads — no view, no migration.
// RLS scopes every source server-side (office tier + HR read all; if this
// ever mounts for a mentor they'd see their own van's slice). Each read
// fails open to empty so one missing table never blanks the tab.

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ChevronRight } from "lucide-react";
import { ArcadePanel } from "@/components/arcade";
import { MentorOneOnOnes } from "@/components/MentorOneOnOnes";
import { supabase } from "@/integrations/supabase/client";
import { useDispatchRoster, useDispatchVans } from "@/hooks/useFleetRoster";
import { RECORD_TYPE_META, type EmployeeRecordType } from "@/hooks/useEmployeeRecords";
import { NEXT_STEPS, verdictDef, type NextStep, type Verdict } from "@/lib/scorecard";
import { addDaysISO, laTodayISO } from "@/lib/dates";
import { cn } from "@/lib/utils";

/* Tables that postdate the last full types regen read through the raw
 * client (arcade_flags / coaching_notes precedent). */
const rawTable = (name: string) => (supabase as unknown as SupabaseClient).from(name);

/* ── Feed vocabulary ─────────────────────────────────────────────────── */

type FeedKind = "oneonone" | "record" | "move" | "attendance" | "coaching";

const KIND_META: Record<FeedKind, { label: string; dot: string }> = {
  oneonone: { label: "1-on-1s", dot: "bg-neon" },
  record: { label: "Records", dot: "bg-warning" },
  move: { label: "Hires & moves", dot: "bg-[var(--accent)]" },
  attendance: { label: "Attendance", dot: "bg-destructive" },
  coaching: { label: "Coaching", dot: "bg-victory" },
};
const KIND_ORDER: FeedKind[] = ["oneonone", "record", "move", "attendance", "coaching"];

type FeedItem = {
  key: string;
  ts: string; // ISO timestamp, sort key
  userId: string;
  kind: FeedKind;
  title: string;
  detail: string | null;
  /** Chip classes for the title badge; KIND_META.dot colors the rail. */
  tone: string;
};

const DAYS_BACK = 30;
const PAGE = 25;

const EVENT_LABELS: Record<string, string> = {
  hired: "Hired",
  role_granted: "Role granted",
  role_revoked: "Role removed",
  archived: "Offboarded",
  reactivated: "Reactivated",
  terminated: "Terminated",
  note: "Employment note",
};

const nextStepLabel = (id: NextStep | null) =>
  NEXT_STEPS.find((s) => s.id === id)?.label ?? null;

/** "Dec 24 · 3:10 PM" in the company's LA clock. */
const fmtWhen = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

/* ── The merged read ─────────────────────────────────────────────────── */

function usePulseFeed() {
  const sinceDay = addDaysISO(laTodayISO(), -DAYS_BACK);
  const sinceTs = `${sinceDay}T00:00:00Z`;

  return useQuery({
    queryKey: ["people_pulse", sinceDay],
    staleTime: 60_000,
    retry: false,
    queryFn: async (): Promise<FeedItem[]> => {
      const [cards, records, moves, attendance, notes] = await Promise.all([
        supabase
          .from("cd_scorecards")
          .select("id, canvasser_id, verdict, next_step, mentor_signed_at")
          .not("mentor_signed_at", "is", null)
          .gte("mentor_signed_at", sinceTs)
          .order("mentor_signed_at", { ascending: false })
          .limit(100),
        supabase
          .from("employee_records")
          .select("id, user_id, type, title, created_at")
          .gte("created_at", sinceTs)
          .order("created_at", { ascending: false })
          .limit(100),
        rawTable("employment_events")
          .select("id, user_id, event, detail, reason, created_at")
          .gte("created_at", sinceTs)
          .order("created_at", { ascending: false })
          .limit(100),
        rawTable("attendance_days")
          .select("user_id, day, status, minutes_late, source, override_reason")
          .gte("day", sinceDay)
          .or("status.eq.absent,source.eq.override")
          .order("day", { ascending: false })
          .limit(150),
        rawTable("coaching_notes")
          .select("id, canvasser_id, note_text, created_at")
          .gte("created_at", sinceTs)
          .order("created_at", { ascending: false })
          .limit(100),
      ]);

      const items: FeedItem[] = [];

      for (const r of (cards.error ? [] : (cards.data ?? [])) as Array<{
        id: string;
        canvasser_id: string;
        verdict: Verdict | null;
        next_step: NextStep | null;
        mentor_signed_at: string;
      }>) {
        const v = verdictDef(r.verdict);
        const step = nextStepLabel(r.next_step);
        items.push({
          key: `card-${r.id}`,
          ts: r.mentor_signed_at,
          userId: r.canvasser_id,
          kind: "oneonone",
          title: v ? `1-on-1 signed · ${v.label}` : "1-on-1 signed",
          detail: step ? `Next step: ${step}` : null,
          tone: v?.tone ?? "text-neon border-neon/50",
        });
      }

      for (const r of (records.error ? [] : (records.data ?? [])) as Array<{
        id: string;
        user_id: string;
        type: EmployeeRecordType;
        title: string;
        created_at: string;
      }>) {
        const meta = RECORD_TYPE_META[r.type] ?? RECORD_TYPE_META.note;
        items.push({
          key: `rec-${r.id}`,
          ts: r.created_at,
          userId: r.user_id,
          kind: "record",
          title: meta.label,
          detail: r.title,
          tone: meta.tone,
        });
      }

      for (const r of (moves.error ? [] : (moves.data ?? [])) as Array<{
        id: string;
        user_id: string;
        event: string;
        detail: { role?: string } | null;
        reason: string | null;
        created_at: string;
      }>) {
        const role = r.detail?.role ? ` · ${r.detail.role}` : "";
        items.push({
          key: `move-${r.id}`,
          ts: r.created_at,
          userId: r.user_id,
          kind: "move",
          title: `${EVENT_LABELS[r.event] ?? r.event}${role}`,
          detail: r.reason,
          tone:
            r.event === "archived" || r.event === "terminated"
              ? "text-destructive border-destructive/50"
              : "text-[var(--accent)] border-border",
        });
      }

      for (const r of (attendance.error ? [] : (attendance.data ?? [])) as Array<{
        user_id: string;
        day: string;
        status: string;
        minutes_late: number | null;
        source: string;
        override_reason: string | null;
      }>) {
        const corrected = r.source === "override";
        items.push({
          key: `att-${r.user_id}-${r.day}`,
          ts: `${r.day}T23:59:59Z`,
          userId: r.user_id,
          kind: "attendance",
          title: corrected ? `Attendance corrected · ${r.status}` : "Marked absent",
          detail: corrected ? r.override_reason : null,
          tone: corrected
            ? "text-warning border-warning/50"
            : "text-destructive border-destructive/50",
        });
      }

      for (const r of (notes.error ? [] : (notes.data ?? [])) as Array<{
        id: string;
        canvasser_id: string;
        note_text: string;
        created_at: string;
      }>) {
        items.push({
          key: `note-${r.id}`,
          ts: r.created_at,
          userId: r.canvasser_id,
          kind: "coaching",
          title: "Coaching note",
          detail: r.note_text.length > 120 ? `${r.note_text.slice(0, 120)}…` : r.note_text,
          tone: "text-victory border-victory/50",
        });
      }

      return items.sort((a, b) => (a.ts < b.ts ? 1 : -1));
    },
  });
}

/* ── Pulse feed panel ────────────────────────────────────────────────── */

function PulseFeed() {
  const feed = usePulseFeed();
  const roster = useDispatchRoster();
  const vans = useDispatchVans({ enabled: true });
  const [kind, setKind] = useState<FeedKind | "all">("all");
  const [shown, setShown] = useState(PAGE);

  const nameById = useMemo(
    () =>
      new Map(
        (roster.data?.profiles ?? []).map((p) => [p.id, p.display_name ?? "Unknown"]),
      ),
    [roster.data],
  );
  const vanByUser = useMemo(() => {
    const vanName = new Map((vans.data ?? []).map((v) => [v.id, v.name]));
    return new Map(
      (roster.data?.profiles ?? []).map((p) => [
        p.id,
        p.team_id ? (vanName.get(p.team_id) ?? null) : null,
      ]),
    );
  }, [roster.data, vans.data]);

  const all = feed.data ?? [];
  const filtered = kind === "all" ? all : all.filter((i) => i.kind === kind);
  const visible = filtered.slice(0, shown);

  return (
    <ArcadePanel
      title="Pulse"
      info={`Everything happening with your people over the last ${DAYS_BACK} days — 1-on-1 sign-offs, write-ups and plans, hires and offboards, absences and corrections, coaching notes. Tap a row to open that person.`}
    >
      <div className="space-y-3">
        {/* Kind filter — a chip strip (nav-style, scrollbar-hide is allowed here). */}
        <div className="-mx-4 sm:mx-0 overflow-x-auto scrollbar-hide">
          <div className="flex w-max min-w-full gap-1.5 px-4 sm:px-0">
            {(["all", ...KIND_ORDER] as const).map((k) => {
              const active = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    setShown(PAGE);
                  }}
                  className={cn(
                    "min-h-11 md:min-h-0 md:py-1 px-3 rounded-full border font-display text-[10px] uppercase tracking-widest whitespace-nowrap transition-colors",
                    active
                      ? "border-neon/60 text-neon bg-neon/10"
                      : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {k === "all" ? "All" : KIND_META[k].label}
                </button>
              );
            })}
          </div>
        </div>

        {feed.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading the feed…</p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing in the last {DAYS_BACK} days{kind === "all" ? "" : " for this filter"}.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {visible.map((item) => (
              <li key={item.key}>
                <Link
                  to="/canvassers/$canvasserId"
                  params={{ canvasserId: item.userId }}
                  className="flex items-start gap-3 rounded-md border border-border/60 px-3 py-2.5 min-h-11 hover:border-neon/50 transition-colors"
                >
                  <span
                    className={cn(
                      "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                      KIND_META[item.kind].dot,
                    )}
                  />
                  <span className="flex-1 min-w-0">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm text-foreground font-medium truncate">
                        {nameById.get(item.userId) ?? "Unknown"}
                      </span>
                      {vanByUser.get(item.userId) ? (
                        <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
                          {vanByUser.get(item.userId)}
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-xs text-muted-foreground mt-0.5">
                      <span
                        className={cn(
                          "inline-block rounded border px-1.5 py-0.5 text-[9px] font-display uppercase tracking-widest mr-1.5",
                          item.tone,
                        )}
                      >
                        {item.title}
                      </span>
                      {item.detail}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-[10px] text-muted-foreground whitespace-nowrap">
                      {fmtWhen(item.ts)}
                    </span>
                    <ChevronRight className="w-4 h-4 text-muted-foreground inline-block mt-1" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {filtered.length > shown && (
          <button
            type="button"
            onClick={() => setShown((n) => n + PAGE)}
            className="w-full min-h-11 md:min-h-9 rounded-md border border-border font-display text-[10px] uppercase tracking-widest text-muted-foreground hover:text-neon hover:border-neon/60 transition-colors"
          >
            Show more ({filtered.length - shown} left)
          </button>
        )}
      </div>
    </ArcadePanel>
  );
}

/* ── The hub ─────────────────────────────────────────────────────────── */

export function PeopleHub() {
  return (
    <div className="space-y-4 md:space-y-6">
      <PulseFeed />
      {/* The weekly 1-on-1 list, whole company — rows expand to the full
          card inline (no click-through needed to read a 1-on-1). */}
      <MentorOneOnOnes teamId={null} expandable />
    </div>
  );
}
