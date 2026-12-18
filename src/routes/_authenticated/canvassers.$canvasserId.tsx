import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import {
  StatCard,
  ArcadePanel,
  TeamBadge,
  ArcadeCard,
  MobileCardList,
  MobileCard,
  MobileCardHeader,
  MobileStatGrid,
  MobileStat,
  metricText,
} from "@/components/arcade";
import { useAuth } from "@/hooks/useAuth";
import { isAdminRole, isManagerRole, MANAGER_ROLES, requireRoleBeforeLoad } from "@/lib/roles";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { formatCurrency } from "@/lib/utils";
import { addDaysISO, fmtWorkedDay, laTodayISO } from "@/lib/dates";
import { useDateRange } from "@/hooks/useDateRange";
import { RangeTabs } from "@/components/RangeTabs";
import { buildRepMatcher } from "@/lib/rep-identity";
import {
  DoorResultsGrid,
  FunnelStageBars,
  funnelStages,
  type PinRowLite,
} from "@/components/ConversionPanels";
import { useState } from "react";
import { CoachingFlagChip, CoachingPanel } from "@/components/CoachingCard";
import { CoachMessageComposer } from "@/components/CoachMessageComposer";
import { ScorecardPanel } from "@/components/ScorecardPanel";
import { AttendanceStrip } from "@/components/AttendanceBoard";
import { EmployeeRecordsPanel } from "@/components/EmployeeRecords";
import { Lock, EyeOff, Video } from "lucide-react";
import { SpinningFighter } from "@/components/SpinningFighter";
import { useRepCartoons, cartoonFor } from "@/hooks/useRepCartoons";
import { fetchConfirmedByCanvasserDay } from "@/hooks/useSelfMetrics";

export const Route = createFileRoute("/_authenticated/canvassers/$canvasserId")({
  head: () => ({ meta: [{ title: "Player profile — Turf Invaders" }] }),
  // Leadership + HR (owner decision 2026-12-18: full HR console — this page
  // is where the scorecard and coaching record live): canvassers/sales reps
  // bounce in beforeLoad (real DB roles) before any queries fire. Also gates
  // the /field child route.
  beforeLoad: requireRoleBeforeLoad([...MANAGER_ROLES, "hr"]),
  component: CanvasserProfile,
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Month starts at midnight America/Los_Angeles on the 1st (LA calendar).

type DayActivity = {
  date: string;
  doors: number;
  contacts: number;
  leadsCalledIn: number;
  sits: number;
  sales: number;
};

const ZERO_DAY = (date: string): DayActivity => ({
  date,
  doors: 0,
  contacts: 0,
  leadsCalledIn: 0,
  sits: 0,
  sales: 0,
});

function CanvasserProfile() {
  const { canvasserId } = Route.useParams();
  const { role, teamId, user } = useAuth();
  const isRealUser = UUID_RE.test(canvasserId);
  // Day / Week / Month selector — defaults to the pay week (the old fixed
  // "week to date" anchor) and drives both production stats and revenue.
  const rangeControls = useDateRange({ initialTab: "week" });
  const { range } = rangeControls;
  const cartoons = useRepCartoons().data;

  const { data: settings } = useQuery({
    queryKey: ["company_settings"],
    queryFn: async () => (await supabase.from("company_settings").select("*").maybeSingle()).data,
  });

  const profileQuery = useQuery({
    enabled: isRealUser,
    queryKey: ["canvasser_profile", canvasserId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("display_name, team_id")
        .eq("id", canvasserId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const profileTeamId = profileQuery.data?.team_id ?? null;

  const teamQuery = useQuery({
    enabled: !!profileTeamId,
    queryKey: ["canvasser_profile_team", profileTeamId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("teams")
        .select("id, name, color")
        .eq("id", profileTeamId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  // Real revenue from confirmed leads, scoped to the selected range (leads
  // are timestamptz, so the window is the range's LA-midnight UTC instants).
  const revenueQuery = useQuery({
    enabled: isRealUser,
    queryKey: ["canvasser_revenue", canvasserId, range.startISO, range.endISO],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("sale_amount")
        .eq("canvasser_id", canvasserId)
        .eq("status", "confirmed")
        .eq("is_sale", true)
        .gte("created_at", range.startUtcISO)
        .lt("created_at", range.endUtcExclusiveISO);
      if (error) throw error;
      return (data ?? []).reduce((a, r) => a + Number(r.sale_amount ?? 0), 0);
    },
  });

  const isSelf = !!user && user.id === canvasserId;
  const sameTeam = teamId && profileTeamId && teamId === profileTeamId;
  const visibility = !!settings?.global_visibility;
  // Coach-message composer (Phase 5).
  const [msgOpen, setMsgOpen] = useState(false);

  // VISIBILITY of the profile itself
  const canViewFull = isManagerRole(role) || role === "hr" || isSelf || sameTeam || visibility;

  // Who may read this player's daily_logs — mirrors the "daily_logs read
  // scoped" RLS policy since 20260803010000 (+hr, 20261026120000): self,
  // Admins, HR, and ANY captain (role-based global reads; /teams/$teamId
  // already shows every captain any van's logs). Peers get zero rows back,
  // so don't render fake zeros for them.
  const canReadLogs = isSelf || isAdminRole(role) || role === "captain" || role === "hr";
  const canViewRevenue = canReadLogs;

  // RepCard 2026 season for this rep — imported, read-only history. Leadership
  // only (RLS: owner/office_staff/captain), matched to the profile by name via
  // the same conservative matcher used elsewhere. A rep split across teams in
  // RepCard has >1 row, so sum every row `isMe` accepts. This is display-only:
  // it never touches daily_logs/leads or the points/pay engine.
  const repcardResultsQuery = useQuery({
    enabled: isRealUser && canReadLogs,
    queryKey: ["repcard_results_all"],
    staleTime: 60 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("repcard_canvasser_results")
        .select("rep_name, doors_knocked, talked_to, appts_set, door_knocked_days");
      if (error) throw error;
      return data ?? [];
    },
  });

  const repcard = (() => {
    const rows = repcardResultsQuery.data ?? [];
    const dn = profileQuery.data?.display_name;
    if (!dn || rows.length === 0) return null;
    const { matched, isMe } = buildRepMatcher(
      dn,
      rows.map((r) => r.rep_name),
    );
    if (!matched) return null;
    const mine = rows.filter((r) => isMe(r.rep_name));
    if (mine.length === 0) return null;
    const sum = (k: "doors_knocked" | "talked_to" | "appts_set" | "door_knocked_days") =>
      mine.reduce((a, r) => a + Number(r[k] ?? 0), 0);
    return {
      name: matched,
      doors: sum("doors_knocked"),
      talked: sum("talked_to"),
      appts: sum("appts_set"),
      days: sum("door_knocked_days"),
    };
  })();

  // Production stats from real daily_logs, scoped to the selected range —
  // the range TOTALS plus a per-day breakdown (a rep can have two rows on one
  // day when they work SD + OC, so days are summed across offices).
  const statsQuery = useQuery({
    enabled: isRealUser && canReadLogs,
    queryKey: ["canvasser_stats", canvasserId, range.startISO, range.endISO],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      // Confirms come from daily_metrics — daily_logs.confirmed_leads is a
      // dead column nothing writes (the funnel's Leads figure read 0 forever).
      const [{ data, error }, metricRows] = await Promise.all([
        supabase
          .from("daily_logs")
          .select("log_date, doors_knocked, people_talked_to, leads_called_in, demos_sits, sales")
          .eq("canvasser_id", canvasserId)
          .gte("log_date", range.startISO)
          .lte("log_date", range.endISO),
        fetchConfirmedByCanvasserDay({
          sinceISO: range.startISO,
          untilISO: range.endISO,
          canvasserId,
        }),
      ]);
      if (error) throw error;
      const rows = data ?? [];
      const confirmedTotal = metricRows.reduce((a, r) => a + (r.leads_confirmed ?? 0), 0);
      const byDay = new Map<string, DayActivity>();
      for (const r of rows) {
        const d = byDay.get(r.log_date) ?? ZERO_DAY(r.log_date);
        d.doors += r.doors_knocked ?? 0;
        d.contacts += r.people_talked_to ?? 0;
        d.leadsCalledIn += r.leads_called_in ?? 0;
        d.sits += r.demos_sits ?? 0;
        d.sales += r.sales ?? 0;
        byDay.set(r.log_date, d);
      }
      const total = rows.reduce(
        (acc, r) => ({
          doors: acc.doors + (r.doors_knocked ?? 0),
          contacts: acc.contacts + (r.people_talked_to ?? 0),
          leadsCalledIn: acc.leadsCalledIn + (r.leads_called_in ?? 0),
          leads: acc.leads,
          sits: acc.sits + (r.demos_sits ?? 0),
          sales: acc.sales + (r.sales ?? 0),
        }),
        { doors: 0, contacts: 0, leadsCalledIn: 0, leads: confirmedTotal, sits: 0, sales: 0 },
      );
      return { ...total, byDay };
    },
  });

  // What happened at this player's doors, result by result (same range).
  const pinsQuery = useQuery({
    enabled: isRealUser && canReadLogs,
    queryKey: ["canvasser_pins_range", canvasserId, range.startISO, range.endISO],
    placeholderData: (prev) => prev,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("field_pins")
        .select("pin_type, is_remote_drop")
        .eq("canvasser_id", canvasserId)
        .gte("log_date", range.startISO)
        .lte("log_date", range.endISO);
      if (error) throw error;
      return (data ?? []) as PinRowLite[];
    },
  });

  if (!isRealUser) throw notFound();

  const team = teamQuery.data;
  const stats = statsQuery.data;
  const revenue = revenueQuery.data ?? 0;

  // Per-day activity for the range, newest first, zero-filling worked-but-idle
  // days so gaps are visible — capped at today so a mid-month view doesn't
  // list future dates.
  const activityDays: DayActivity[] = (() => {
    if (!stats) return [];
    const today = laTodayISO();
    const last = range.endISO < today ? range.endISO : today;
    const out: DayActivity[] = [];
    for (let d = range.startISO; d <= last; d = addDaysISO(d, 1)) {
      out.push(stats.byDay.get(d) ?? ZERO_DAY(d));
    }
    return out.reverse();
  })();
  const funnelEmpty =
    !stats ||
    (stats.doors === 0 &&
      stats.contacts === 0 &&
      stats.leads === 0 &&
      stats.sits === 0 &&
      stats.sales === 0);

  return (
    <div className="space-y-8">
      <div>
        {team ? (
          <Link
            to="/teams/$teamId"
            params={{ teamId: team.id }}
            className="text-xs text-muted-foreground hover:text-neon"
          >
            ← Back to {team.name}
          </Link>
        ) : null}
        <div className="mt-3 flex items-center gap-3 flex-wrap">
          {/* The character-select turntable — this player's full-body fighter
              slowly spins above their stats (owner mandate 2026-11-02). */}
          <SpinningFighter
            name={profileQuery.data?.display_name ?? "Player"}
            cartoon={cartoonFor(cartoons, profileQuery.data?.display_name)}
            className="h-20 w-14"
            textClassName="text-sm"
          />
          <h1 className="font-display text-2xl text-neon">
            {(profileQuery.data?.display_name ?? "PLAYER").toUpperCase()}
          </h1>
          {team && <TeamBadge name={team.name} color={team.color ?? "#10b981"} />}
          {/* 14-day coaching flag — the move, next to the name (Phase 2 §4) */}
          <CoachingFlagChip canvasserId={canvasserId} />
          {/* Message from Shai (Phase 5) — owner anywhere, captain their van
              (the RPC re-checks server-side) */}
          {!isSelf && (isAdminRole(role) || role === "captain") && (
            <button
              type="button"
              onClick={() => setMsgOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded border border-neon/50 bg-neon/10 px-3 font-display text-[10px] uppercase tracking-widest text-neon hover:bg-neon/20"
            >
              <Video className="h-3.5 w-3.5" /> Message
            </button>
          )}
          {(isManagerRole(role) || isSelf) && (
            <Link
              to="/canvassers/$canvasserId/field"
              params={{ canvasserId }}
              className="ml-auto inline-flex items-center gap-2 rounded border border-neon/50 bg-neon/10 px-3 py-2 min-h-10 text-xs font-display uppercase tracking-widest text-neon hover:bg-neon/20 transition"
            >
              👁 View Field Activity
            </Link>
          )}
        </div>
      </div>

      {/* Weekly 1-on-1 scorecard (owner asks 2026-12-14/15) — the mentor's
          surface, FIRST on the page so a mentor landing here for the weekly
          sit-down doesn't hunt below the stats: read the CD rep's half, fill
          the mentor half with them in the meeting. RLS scopes it server-side:
          the rep their own card, a mentor their own van, managers everyone. */}
      {isRealUser && (
        <ScorecardPanel
          canvasserId={canvasserId}
          displayName={profileQuery.data?.display_name ?? null}
          mode="mentor"
        />
      )}

      {/* Last 4 weeks of clock-scored attendance (owner audit 2026-12-18) —
          the 1-on-1's second data point after the scorecard. Renders nothing
          until the engine has rows. RLS scopes it like the scorecard. */}
      {isRealUser && <AttendanceStrip userId={canvasserId} />}

      {/* The paper trail (owner audit 2026-12-18): write-ups, Comeback and
          Training Plans, recognition — the governor ladder's forms. Creation
          is blocked on yourself (RLS enforces it too). */}
      {isRealUser && (
        <EmployeeRecordsPanel
          userId={canvasserId}
          displayName={profileQuery.data?.display_name ?? null}
          canCreate={user?.id !== canvasserId}
        />
      )}

      {!canViewFull ? (
        <ArcadeCard className="p-8 text-center">
          <Lock className="w-6 h-6 mx-auto text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">
            This player's profile is private. Ask the Owner to enable Global Visibility to see peer
            stats.
          </p>
        </ArcadeCard>
      ) : (
        <>
          <RangeTabs controls={rangeControls} />

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <StatCard
              label="Doors Knocked"
              value={canReadLogs && stats ? stats.doors.toLocaleString() : "—"}
              sublabel={range.label}
              accent="neon"
            />
            <StatCard
              label="Contacts Made"
              value={canReadLogs && stats ? stats.contacts.toLocaleString() : "—"}
              sublabel={range.label}
              accent="warning"
            />
            <StatCard
              label="Sales Closed"
              value={canReadLogs && stats ? stats.sales.toLocaleString() : "—"}
              sublabel={range.label}
              accent="accent"
            />
            <StatCard
              label="Revenue Generated"
              value={canViewRevenue ? formatCurrency(revenue) : "—"}
              sublabel={range.label}
              accent="victory"
            />
          </div>

          {/* RepCard 2026 season — imported field history for reps who also
              worked in RepCard this year. Its own all-2026 block (RepCard data
              is a single yearly aggregate with no per-day breakdown, so it must
              never fold into the range-scoped cards above). Display only. */}
          {repcard && (
            <ArcadePanel
              title="2026 Season · RepCard"
              action={
                <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                  Jan 1 – Sep 14, 2026
                </span>
              }
            >
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <StatCard
                  label="Doors Knocked"
                  value={repcard.doors.toLocaleString()}
                  sublabel="RepCard · 2026"
                  accent="neon"
                />
                <StatCard
                  label="Talked To"
                  value={repcard.talked.toLocaleString()}
                  sublabel="RepCard · 2026"
                  accent="warning"
                />
                <StatCard
                  label="Appts Set"
                  value={repcard.appts.toLocaleString()}
                  sublabel="RepCard · 2026"
                  accent="accent"
                />
                <StatCard
                  label="Days Knocked"
                  value={repcard.days.toLocaleString()}
                  sublabel="RepCard · 2026"
                  accent="victory"
                />
              </div>
              <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground">
                Imported from RepCard — historical field activity across 2026. Shown for context
                only; not counted toward points, standings, or pay.
              </p>
            </ArcadePanel>
          )}

          {/* Daily Activity — the front of the funnel (doors → talks → leads
              called in) that Fleet Dispatch doesn't carry, day by day. */}
          <ArcadePanel
            title="Daily Activity"
            action={
              <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                {range.label}
              </span>
            }
          >
            {!canReadLogs ? (
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <EyeOff className="w-4 h-4" />
                Activity is visible to the player, their captain, and the office.
              </div>
            ) : statsQuery.isPending ? (
              <div className="text-sm text-muted-foreground">Loading activity…</div>
            ) : statsQuery.isError ? (
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                Couldn't load activity for this range.
              </div>
            ) : (
              <DailyActivity
                days={activityDays}
                total={{
                  doors: stats?.doors ?? 0,
                  contacts: stats?.contacts ?? 0,
                  leadsCalledIn: stats?.leadsCalledIn ?? 0,
                  sits: stats?.sits ?? 0,
                  sales: stats?.sales ?? 0,
                }}
              />
            )}
          </ArcadePanel>

          {canViewRevenue ? (
            <ArcadePanel title="Revenue · Confirmed Sales">
              <StatCard
                label="Revenue"
                value={formatCurrency(revenue)}
                accent="victory"
                sublabel={`${range.label} · confirmed sales only`}
              />
            </ArcadePanel>
          ) : (
            <ArcadePanel title="Revenue · Confirmed Sales">
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <EyeOff className="w-4 h-4" />
                Revenue is hidden on peer profiles. You see production metrics only.
              </div>
            </ArcadePanel>
          )}

          {canReadLogs && stats ? (
            <>
              <ArcadePanel
                title="Conversion Funnel"
                action={
                  <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                    {range.label}
                  </span>
                }
              >
                {funnelEmpty ? (
                  <div className="text-sm text-muted-foreground">
                    No funnel activity in this range yet.
                  </div>
                ) : (
                  <FunnelStageBars
                    stages={funnelStages({
                      doors: stats.doors,
                      talks: stats.contacts,
                      leads: stats.leads,
                      sits: stats.sits,
                      sales: stats.sales,
                    })}
                  />
                )}
              </ArcadePanel>
              <ArcadePanel
                title="At the Door"
                action={
                  <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                    {range.label}
                  </span>
                }
              >
                {pinsQuery.isPending ? (
                  <div className="text-sm text-muted-foreground">Loading pins…</div>
                ) : pinsQuery.isError ? (
                  <div className="text-sm text-muted-foreground">
                    Couldn't load pins for this range.
                  </div>
                ) : (
                  <DoorResultsGrid pins={pinsQuery.data ?? []} />
                )}
              </ArcadePanel>
              {/* Coaching flag detail + ride-along pairing + note log.
                  canReadLogs ⇒ self, captain, or office; only the latter two
                  write (RLS re-checks van membership server-side). */}
              <CoachingPanel
                canvasserId={canvasserId}
                canWrite={!isSelf && (isAdminRole(role) || role === "captain")}
                onSendMessage={
                  !isSelf && (isAdminRole(role) || role === "captain")
                    ? () => setMsgOpen(true)
                    : undefined
                }
              />
            </>
          ) : !canReadLogs ? (
            <ArcadePanel title="Conversion Funnel">
              <div className="flex items-center gap-3 text-sm text-muted-foreground">
                <EyeOff className="w-4 h-4" />
                Detailed production stats are visible to the player, their captain, and the office.
              </div>
            </ArcadePanel>
          ) : null}
        </>
      )}

      <CoachMessageComposer
        open={msgOpen}
        onOpenChange={setMsgOpen}
        recipient={{
          id: canvasserId,
          name: profileQuery.data?.display_name ?? "this player",
          teamId: team?.id ?? null,
        }}
      />
    </div>
  );
}

/** Range totals + a per-day grind table (newest first). Zeros dim, real
 *  numbers ignite (metricText), same rule as the dispatch board. */
function DailyActivity({
  days,
  total,
}: {
  days: DayActivity[];
  total: { doors: number; contacts: number; leadsCalledIn: number; sits: number; sales: number };
}) {
  const COLS: Array<{
    key: "doors" | "contacts" | "leadsCalledIn" | "sits" | "sales";
    label: string;
    lit: string;
  }> = [
    { key: "doors", label: "Doors", lit: "text-neon" },
    { key: "contacts", label: "Talked To", lit: "text-warning" },
    { key: "leadsCalledIn", label: "Leads Called In", lit: "text-accent" },
    { key: "sits", label: "Sits", lit: "text-accent" },
    { key: "sales", label: "Sales", lit: "text-victory" },
  ];
  return (
    <div className="space-y-4">
      {/* range totals */}
      <div className="grid grid-cols-3 sm:grid-cols-5 gap-3">
        {COLS.map((c) => (
          <div key={c.key} className="min-w-0">
            <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground truncate">
              {c.label}
            </div>
            <div
              className={`font-display text-2xl tabular-nums ${metricText(total[c.key], c.lit)}`}
            >
              {total[c.key].toLocaleString()}
            </div>
          </div>
        ))}
      </div>

      {days.length === 0 ? (
        <div className="text-sm text-muted-foreground">No days in this range yet.</div>
      ) : (
        <>
          {/* Desktop: one row per day */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[10px] font-display uppercase tracking-widest text-muted-foreground border-b border-border">
                  <th className="py-2 pr-3 font-normal">Day</th>
                  {COLS.map((c) => (
                    <th key={c.key} className="py-2 px-3 text-right font-normal">
                      {c.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.date} className="border-b border-border/40">
                    <td className="py-2 pr-3 font-medium whitespace-nowrap">
                      {fmtWorkedDay(d.date)}
                    </td>
                    {COLS.map((c) => (
                      <td
                        key={c.key}
                        className={`py-2 px-3 text-right tabular-nums ${metricText(d[c.key] as number, c.lit)}`}
                      >
                        {(d[c.key] as number).toLocaleString()}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone: a card per day */}
          <MobileCardList>
            {days.map((d) => (
              <MobileCard key={d.date}>
                <MobileCardHeader left={fmtWorkedDay(d.date)} />
                <MobileStatGrid cols={3}>
                  {COLS.map((c) => (
                    <MobileStat
                      key={c.key}
                      label={c.label}
                      value={d[c.key] as number}
                      lit={c.lit}
                    />
                  ))}
                </MobileStatGrid>
              </MobileCard>
            ))}
          </MobileCardList>
        </>
      )}
    </div>
  );
}
