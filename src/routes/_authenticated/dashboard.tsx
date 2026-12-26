import { lazy, Suspense, useEffect, useState } from "react";
import { createFileRoute, Link, Navigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { isAdminRole, isOfficeWorkerRole } from "@/lib/roles";
import { destinationByRole } from "@/lib/redirect-by-role";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRealtimeInvalidate } from "@/hooks/useRealtimeInvalidate";
import { supabase } from "@/integrations/supabase/client";
import {
  ArcadePanel,
  TeamBadge,
  MobileCardList,
  MobileCard,
  MobileCardHeader,
  MobileStatGrid,
  MobileStat,
  metricText,
  ArcadeCard,
  NeonButton,
} from "@/components/arcade";
import { LiveLeadCounter } from "@/components/LiveLeadCounter";
import { CommandCenter } from "@/components/CommandCenter";
import { ActiveJobsCommand } from "@/components/ActiveJobsCommand";
import { HistoricalImporter } from "@/components/HistoricalImporter";
import { PayrollLedger } from "@/components/PayrollLedger";
import { TimesheetEditor } from "@/components/TimesheetEditor";
import { FleetDispatch, WebhookUrlBanner, MondayTokenCard } from "@/components/FleetDispatch";
import { ManualEntryBar } from "@/components/ExecutiveDashboard";
import { StillInHouseQueue } from "@/components/StillInHouseQueue";
import { WeeklyScheduleSettings } from "@/components/WeeklyScheduleSettings";
import { CompanySettingsPanel } from "@/components/CompanySettingsPanel";
import { AddPlayerDialog } from "@/components/AddPlayerDialog";
import { useDispatchVans } from "@/hooks/useFleetRoster";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CanvasserMission, isCanvasserTab, type CanvasserTab } from "@/components/CanvasserMission";
import { TimeClock } from "@/components/TimeClock";
import { VanClockConsole } from "@/components/VanClockConsole";
import { DayOffQueue } from "@/components/DayOffQueue";
import { AttendanceBoard } from "@/components/AttendanceBoard";
import { AdminRespawn } from "@/components/CloseKombatRespawnTab";
import { DayOffRequestCard } from "@/components/DayOffRequestCard";
import { ObjectionReviewPanel } from "@/components/ObjectionReviewPanel";
import { MentorOneOnOnes } from "@/components/MentorOneOnOnes";
import { PeopleHub } from "@/components/PeopleHub";
import { CoachTriggersCard } from "@/components/CoachTriggersCard";
import { CaptainVanWarsCard } from "@/components/CaptainVanWarsCard";
import { ShoutoutComposer } from "@/components/ShoutoutComposer";
import { BountyComposer } from "@/components/BountyComposer";
import { ArenaMode } from "@/components/ArenaMode";
import { PushAlertsCard } from "@/components/PushAlertsCard";
import { ArcadeRulesAdmin } from "@/components/ArcadeRulesAdmin";
import { FormerBadge } from "@/components/FormerBadge";
import { useTodayLeads } from "@/hooks/useTodayLeads";
import { useDateRange } from "@/hooks/useDateRange";
import { RangeTabs } from "@/components/RangeTabs";
import { formatCurrency } from "@/lib/utils";
import { isLeadSourceName } from "@/lib/lead-sources";
import { Zap, Truck, FileSpreadsheet, UserPlus } from "lucide-react";

// God Mode is 3.6k lines of owner-only business cockpit — lazy so every
// other role's dashboard chunk never carries it (folded in 2026-12-26).
const GodModeLazy = lazy(() =>
  import("@/components/GodMode").then((m) => ({ default: m.GodMode })),
);

// The one ?tab= param serves both audiences: leadership tabs on the left,
// canvasser Mission tabs on the right. validateSearch is role-blind — each
// role's view coerces foreign values into its own set (OwnerDashboard →
// "dispatch", CanvasserMission → "log") so shadcn Tabs never gets a value
// with no matching trigger.
// "pulse" is the folded-in God Mode (cockpit overhaul 2026-12-26) — the tab
// renders for OWNERS ONLY (never office_staff: it leads with collections
// money, the 2026-09-30 decision), so OwnerDashboard coerces it away for
// the admin tier below.
const OWNER_TABS = ["dispatch", "oneonones", "pulse", "timesheets", "payroll", "settings"] as const;
type OwnerTab = (typeof OWNER_TABS)[number];
// The mentor's Command tabs (owner ask 2026-12-18). "board" not "dispatch":
// the logo link carries ?tab=dispatch, which must keep coercing mentors to
// their Crew default, not deep-linking the dispatch board.
const CAPTAIN_TABS = ["crew", "scoreboard", "board"] as const;
type CaptainTab = (typeof CAPTAIN_TABS)[number];
type DashboardTab = OwnerTab | CanvasserTab | CaptainTab;

const isOwnerTab = (t: unknown): t is OwnerTab => (OWNER_TABS as readonly unknown[]).includes(t);
const isCaptainTab = (t: unknown): t is CaptainTab =>
  (CAPTAIN_TABS as readonly unknown[]).includes(t);

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Turf Invaders" }] }),
  validateSearch: (
    s: Record<string, unknown>,
  ): { tab: DashboardTab; week?: string; person?: string; month?: string } => {
    // The old "fleet"/"executive" aliases (merged 2026-08-04) are gone
    // (2026-12-26): an unknown tab already falls through to "dispatch"
    // below, so old bookmarks land exactly where the aliases sent them.
    const t = s.tab;
    // Timesheets deep link (payroll ledger → "timesheets"): open on a week
    // and/or a person's name filter. One-shot — tab switches drop them.
    const week =
      typeof s.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.week) ? s.week : undefined;
    const person =
      typeof s.person === "string" && s.person.trim() ? s.person.slice(0, 80) : undefined;
    // Pulse month (?month=YYYY-MM-01) — the /god-mode shareable-month param,
    // carried over when the page folded into this tab (2026-12-26).
    const month =
      typeof s.month === "string" && /^\d{4}-\d{2}-01$/.test(s.month) ? s.month : undefined;
    return {
      tab: isOwnerTab(t) || isCanvasserTab(t) || isCaptainTab(t) ? t : "dispatch",
      ...(week ? { week } : {}),
      ...(person ? { person } : {}),
      ...(month ? { month } : {}),
    };
  },
  component: Dashboard,
});

function Dashboard() {
  const { role, loading, teamId, displayName, user, previewCanvasserId } = useAuth();
  // CanvasserMission is route-agnostic — this route owns its ?tab search
  // (captains mount the same component on /mission with that route's ?tab).
  const { tab: rawTab } = Route.useSearch();
  const navigate = Route.useNavigate();

  const { data: settings } = useQuery({
    queryKey: ["company_settings"],
    queryFn: async () => {
      const { data } = await supabase.from("company_settings").select("*").maybeSingle();
      return data;
    },
  });

  // View As canvasser pick: Mission is id-keyed, so the preview swaps the
  // whole data subject — including the van badge, which rides the PICKED
  // canvasser's team, not the owner's.
  const previewProfile = useQuery({
    enabled: !!previewCanvasserId,
    queryKey: ["view-as-canvasser-profile", previewCanvasserId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("team_id")
        .eq("id", previewCanvasserId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  if (loading) return <Loading />;
  if (!role) return <NoRole />;

  // Owners and Office Staff (Admins) both get the full Command view.
  if (isAdminRole(role)) return <OwnerDashboard visibility={!!settings?.global_visibility} />;
  // Bookkeeper's home is the Reports console — never the canvasser Mission
  // the unknown-role fallthrough below would hand her.
  if (role === "bookkeeper") return <Navigate to="/reports" search={{ tab: "exports" }} replace />;
  // HR's home is the full timesheet/attendance editor (owner ask 2026-10-15).
  if (role === "hr") return <HrDashboard />;
  // Office workers' home is the Office Portal (clock + time off).
  if (isOfficeWorkerRole(role)) return <Navigate to="/office" search={{ tab: "clock" }} replace />;
  if (role === "captain")
    return <CaptainDashboard teamId={teamId} visibility={!!settings?.global_visibility} />;
  return user?.id ? (
    <CanvasserMission
      displayName={displayName}
      teamId={previewCanvasserId ? (previewProfile.data?.team_id ?? null) : teamId}
      userId={previewCanvasserId ?? user.id}
      previewing={!!previewCanvasserId}
      rawTab={rawTab}
      setTab={(t) => navigate({ search: { tab: t }, replace: true })}
    />
  ) : (
    <div className="text-sm text-muted-foreground">Loading your dashboard…</div>
  );
}

function Loading() {
  return <div className="text-muted-foreground text-sm">Loading dashboard…</div>;
}

/** Day-1 waiting room. Roles are Owner/Captain-granted (security decision
 *  2026-08-12 — signup must NOT self-assign), so instead of a dead card this
 *  screen watches user_roles and unlocks itself the moment the grant lands:
 *  refreshSession(), then a HARD navigation to the granted role's home
 *  screen — a full load guarantees a fresh role hydrate, and canvassers land
 *  on /field (Active Run) as the card promises, not this route's Mission. */
function NoRole() {
  const { user } = useAuth();
  const userId = user?.id;
  const qc = useQueryClient();
  const { data: hasRole } = useQuery({
    enabled: !!user,
    queryKey: ["waiting_room_role", user?.id],
    refetchInterval: 8_000,
    queryFn: async () => {
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", user!.id);
      return (data ?? []).length > 0;
    },
  });

  // One-shot roster self-claim on arrival (claim_roster_spot): covers Google
  // signups (no claim ran on the auth page) and accounts created before the
  // claim RPC existed. A hit grants the role server-side; poking the poll
  // below turns the grant into the normal unlock, no special path.
  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase.rpc("claim_roster_spot");
      if (!cancelled && (data as { status?: string } | null)?.status === "claimed") {
        qc.invalidateQueries({ queryKey: ["waiting_room_role"] });
      }
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, qc]);

  useEffect(() => {
    if (!hasRole || !userId) return;
    toast.success("You're on the roster — loading your run!");
    // Deliberately un-cancelled: even when refreshSession()'s soft hydrate
    // unmounts this card first, the hard navigation must still fire so the
    // destination — not this route's role fan-out — decides the screen.
    (async () => {
      await supabase.auth.refreshSession();
      const dest = await destinationByRole(userId);
      window.location.assign(dest.search ? `${dest.to}?tab=${dest.search.tab}` : dest.to);
    })().catch(() => window.location.reload());
  }, [hasRole, userId]);

  // Signup intent (a claim, never a grant) personalizes the wait. The email
  // form collects it at signup; OAuth (Google) accounts arrive without one,
  // so this screen doubles as the one-time picker for them — the choice
  // saves to the same auth metadata, which also lights up the managers'
  // "wants …" chip. `picked` bridges the moment before USER_UPDATED
  // re-hydrates useAuth with fresh metadata.
  const [picked, setPicked] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const requested = picked ?? (user?.user_metadata?.requested_role as string | undefined);

  async function chooseRole(role: "canvasser" | "sales_rep") {
    setSaving(true);
    const { error } = await supabase.auth.updateUser({ data: { requested_role: role } });
    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setPicked(role);
    toast.success(
      role === "canvasser" ? "CD Rep it is — clipboard ready!" : "Closer confirmed — sharpen up!",
    );
  }

  if (!requested) {
    return (
      <ArcadeCard glow className="p-8 text-center max-w-md mx-auto">
        <h1 className="font-display text-base text-neon">HOW DO YOU PLAY?</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Pick your side — your manager confirms it when they activate you.
        </p>
        <div className="mt-5 grid gap-3">
          <NeonButton tone="turf-pink" disabled={saving} onClick={() => chooseRole("canvasser")}>
            CD Rep — I knock doors
          </NeonButton>
          <NeonButton tone="kombat-gold" disabled={saving} onClick={() => chooseRole("sales_rep")}>
            Sales Rep — I close deals
          </NeonButton>
        </div>
      </ArcadeCard>
    );
  }

  const destination =
    requested === "sales_rep"
      ? "you'll spawn straight into Close Kombat"
      : requested === "canvasser"
        ? "you'll spawn straight into your Active Run"
        : "you'll spawn straight into your screen";

  return (
    <ArcadeCard glow className="p-8 text-center max-w-md mx-auto">
      <h1 className="font-display text-base text-neon">PLAYER CREATED</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Your account is live — an Owner or Mentor now confirms your role
        {requested === "sales_rep" ? " (you asked for Sales Rep)" : ""}
        {requested === "canvasser" ? " (you asked for CD Rep)" : ""} and van. The moment that
        happens {destination} — nothing to refresh, no need to sign out.
      </p>
      <p className="mt-3 text-xs text-muted-foreground">
        Starting a shift right now? Ping your Mentor to activate you on the spot. Heads up: if you
        signed up under a different name than the office uses for you, that's usually why you're
        waiting.
      </p>
      <div className="mt-5 inline-flex items-center gap-2 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
        <span className="w-2 h-2 rounded-full bg-neon animate-pulse" aria-hidden />
        Watching for your roster spot…
      </div>
      <button
        type="button"
        onClick={() => chooseRole(requested === "canvasser" ? "sales_rep" : "canvasser")}
        disabled={saving}
        className="mt-4 text-[10px] text-muted-foreground underline underline-offset-2 hover:text-foreground min-h-11 md:min-h-0"
      >
        Wrong side? Switch to {requested === "canvasser" ? "Sales Rep" : "CD Rep"}
      </button>
    </ArcadeCard>
  );
}

function VisibilityChip({ on }: { on: boolean }) {
  return (
    <span
      className={`text-[10px] font-display uppercase tracking-widest px-2 py-1 rounded border ${
        on ? "border-[var(--victory)] text-victory" : "border-border text-muted-foreground"
      }`}
    >
      Global Vis · {on ? "ON" : "OFF"}
    </span>
  );
}

/* ============ HR ============ */
/** HR (Zuleyma): the whole time & attendance surface — the review queue,
 *  day-off queue, timesheet editor with the range views, the Absence and
 *  Passes dialogs — plus push alerts for flagged punches and day-off
 *  requests. No fleet ops, no settings — payroll SHE reads on /reports
 *  (PAYROLL_READ_ROLES gained hr in the console build; the server
 *  enforces all three regardless of what renders). Deep links from
 *  elsewhere (?week=&person=) land the same way they do for Admins. */
function HrDashboard() {
  const { tab, week, person } = Route.useSearch();
  const { user } = useAuth();
  // The 1-on-1s nav item (owner decision 2026-12-18: full HR console) rides
  // the same ?tab the owner view uses; every other value lands on the time
  // surface, HR's daily driver.
  if (tab === "oneonones") {
    return (
      <div className="space-y-4 md:space-y-6">
        <h1 className="font-display text-lg md:text-2xl text-foreground">PEOPLE</h1>
        {/* The People hub (owner ask 2026-12-26): the Pulse feed of every
            people event, then the weekly 1-on-1s readable inline. */}
        <PeopleHub />
      </div>
    );
  }
  return (
    <div className="space-y-4 md:space-y-6">
      <h1 className="font-display text-lg md:text-2xl text-foreground">TIME &amp; ATTENDANCE</h1>
      <PushAlertsCard
        title="Alerts on this device"
        description="One switch: flagged punches and day-off requests ping you here once it's on."
      />
      {/* HR punches a clock too (owner ask 2026-11-23: office staff clock in;
          the hr role can't also hold `office`, so her clock lives here). */}
      {user?.id ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <TimeClock userId={user.id} />
          <DayOffRequestCard userId={user.id} />
        </div>
      ) : null}
      {/* Attendance (owner audit 2026-12-18): clock-scored, whole company. */}
      <AttendanceBoard teamId={null} canEdit />
      <TimesheetEditor
        key={`${week ?? ""}|${person ?? ""}`}
        initial={week || person ? { week, person } : undefined}
      />
      {/* Sales-rep time off (Respawn): HR joined the approver tier in the HR
          console build — this is her queue (same admin surface Close Kombat
          shows the Managers). */}
      <AdminRespawn />
    </div>
  );
}

/* ============ OWNER ============ */
function OwnerDashboard({ visibility }: { visibility: boolean }) {
  const [arenaOpen, setArenaOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const { tab: rawTab, week, person, month } = Route.useSearch();
  const navigate = Route.useNavigate();
  // Pulse (God Mode) is owner-only — never office_staff (collections money,
  // 2026-09-30). realRole so View As can't flip the gate.
  const { realRole } = useAuth();
  const pulseAllowed = realRole === "owner";
  // Canvasser deep links (?tab=plan|log|stats) land on Fleet Dispatch here.
  const tab: OwnerTab =
    isOwnerTab(rawTab) && (rawTab !== "pulse" || pulseAllowed) ? rawTab : "dispatch";
  // ...and normalize the stranded value out of the URL — the Command/Fleet
  // nav items match on search ({tab:"dispatch"}), so a lingering ?tab=plan
  // (e.g. leadership following a /playbook link) would leave the top nav
  // with nothing highlighted.
  useEffect(() => {
    if (!isOwnerTab(rawTab) || (rawTab === "pulse" && !pulseAllowed))
      navigate({ search: { tab: "dispatch" }, replace: true });
  }, [rawTab, pulseAllowed, navigate]);

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-display text-lg md:text-2xl text-foreground truncate">COMMAND</h1>
          <VisibilityChip on={visibility} />
        </div>
        {/* One toolbar row (owner ask 2026-12-18, "Apple-simple"): the
            broadcast tools used to float on a second row above the tabs. */}
        {/* Broadcast tools only — Import CSV moved to Settings with the
            rest of the data tools (cockpit overhaul 2026-12-26). */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setArenaOpen(true)}
            className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border px-3 font-display text-xs uppercase tracking-widest text-neon transition hover:bg-surface md:min-h-0"
          >
            📺 Arena Mode
          </button>
          <ShoutoutComposer />
          <BountyComposer />
        </div>
      </div>
      {arenaOpen && <ArenaMode onExit={() => setArenaOpen(false)} />}

      <Tabs
        value={tab}
        onValueChange={(v) => navigate({ search: { tab: v as OwnerTab }, replace: true })}
        className="space-y-4"
      >
        <div className="-mx-4 sm:mx-0 overflow-x-auto scrollbar-hide">
          <TabsList className="bg-surface flex w-max min-w-full flex-nowrap whitespace-nowrap px-4 sm:px-0">
            <TabsTrigger value="dispatch">Fleet Dispatch</TabsTrigger>
            <TabsTrigger value="oneonones">People</TabsTrigger>
            {pulseAllowed && <TabsTrigger value="pulse">Pulse</TabsTrigger>}
            <TabsTrigger value="timesheets">Timesheets</TabsTrigger>
            <TabsTrigger value="payroll">Payroll</TabsTrigger>
            <TabsTrigger value="settings">Settings</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="dispatch" className="mt-0">
          {/* The per-device alerts switch rides the landing tab (owner ask
              2026-12-18) — it lived at the bottom of Settings, where nobody
              newly handed an owner seat would find it. */}
          <div className="mb-4 md:mb-6">
            <PushAlertsCard
              title="Alerts"
              description="One switch per device: flagged punches, Objection Dojo submissions, and sale KA-CHINGs all ping you here once it's on."
            />
          </div>
          {/* Phase 5: today's coaching moments worth a 🎥, one-tap send.
              Renders nothing on a quiet day (it owns its bottom margin). */}
          <CoachTriggersCard />
          {/* Reps stuck in a sit who can't make their next lead — live GPS
              pings needing a cover rep or a push call. Nothing on a quiet day. */}
          <StillInHouseQueue />
          <FleetDispatch />
        </TabsContent>
        <TabsContent value="oneonones" className="mt-0 space-y-4">
          {/* People (owner ask 2026-12-26, was "1-on-1s"): the Pulse feed —
              every 1-on-1 sign-off, write-up, hire/offboard, absence and
              coaching note — then the weekly 1-on-1 list with the full card
              readable inline. The mentor half is still edited on the rep's
              profile. */}
          <PeopleHub />
        </TabsContent>
        {pulseAllowed && (
          <TabsContent value="pulse" className="mt-0">
            {/* God Mode, folded in (2026-12-26) — the whole business on one
                tab. Lazy: 3.6k lines nobody else's dashboard should pay for.
                ?month keeps the shareable-month deep link /god-mode had. */}
            <Suspense
              fallback={<div className="text-sm text-muted-foreground">Loading Pulse…</div>}
            >
              <GodModeLazy
                monthParam={month ?? null}
                setMonthParam={(m) =>
                  navigate({ search: { tab: "pulse", month: m }, replace: true })
                }
              />
            </Suspense>
          </TabsContent>
        )}
        <TabsContent value="timesheets" className="mt-0 space-y-4 md:space-y-6">
          {/* Attendance (owner audit 2026-12-18): clock-scored, whole company. */}
          <AttendanceBoard teamId={null} canEdit />
          {/* Keyed so a payroll "timesheets" deep link re-applies even when
              the tab is already mounted. */}
          <TimesheetEditor
            key={`${week ?? ""}|${person ?? ""}`}
            initial={week || person ? { week, person } : undefined}
          />
        </TabsContent>
        <TabsContent value="payroll" className="mt-0">
          <PayrollLedger />
        </TabsContent>
        <TabsContent value="settings" className="mt-0 space-y-6">
          {/* Player admin consolidated onto Manage Players (2026-09-16) —
              this tab keeps company-wide settings only. */}
          <ArcadeCard faction="turf" className="flex items-center justify-between gap-3 flex-wrap">
            <div className="text-sm text-muted-foreground">
              Every player — roles, vans, invites &amp; logins, new signups, cleanup — lives on
              Manage Players.
            </div>
            <NeonButton asChild tone="turf-pink">
              <Link to="/users">Manage Players</Link>
            </NeonButton>
          </ArcadeCard>
          <WeeklyScheduleSettings />
          <CompanySettingsPanel />
          {/* Integrations & data tools (cockpit overhaul 2026-12-26) — the
              set-once Monday config and the rare manual-data paths, out of
              the daily dispatch board. */}
          <div className="space-y-4">
            <h2 className="font-display text-sm uppercase tracking-widest text-foreground">
              Integrations &amp; Data
            </h2>
            <WebhookUrlBanner />
            <MondayTokenCard />
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex-1 min-w-0">
                <ManualEntryBar />
              </div>
              <Dialog open={importOpen} onOpenChange={setImportOpen}>
                <DialogTrigger asChild>
                  <Button
                    size="lg"
                    variant="outline"
                    className="w-full sm:w-auto h-12 md:h-14 font-display text-sm uppercase tracking-widest"
                  >
                    <FileSpreadsheet className="w-4 h-4 mr-2" />
                    Import CSV
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-3xl">
                  <DialogHeader>
                    <DialogTitle className="font-display uppercase tracking-widest text-sm">
                      Import Monday.com CSV
                    </DialogTitle>
                    <DialogDescription>
                      Auto-detects BO/OL/RS/PM/Sale outcomes and pipes totals into the Paycheck
                      Engine.
                    </DialogDescription>
                  </DialogHeader>
                  <HistoricalImporter onImported={() => setImportOpen(false)} />
                </DialogContent>
              </Dialog>
            </div>
          </div>
          {/* Arcade Score v2 — the canvasser points economy, live-tunable
              (engagement audit 2026-11-03). The switch is the master flag.
              Last: the most specialized panel, touched the least. */}
          <ArcadeRulesAdmin />
        </TabsContent>
      </Tabs>
    </div>
  );
}
/* ============ CAPTAIN ============ */
/** The mentor's Command view, one job per tab (owner ask 2026-12-18 — "like
 *  Apple, super self intuitive"):
 *    Crew       — the daily people ritual: alerts switch, van clock, the
 *                 approve/review queues, weekly 1-on-1s, timesheet fixes.
 *    Scoreboard — the numbers: live leads, Van Wars, the Command Center
 *                 stats, other vans.
 *    Board      — the dispatch board + active-jobs map.
 *  Inactive tabs don't render (Radix unmount), so opening Command no longer
 *  fires the dispatch board's and Command Center's heavy queries until the
 *  mentor actually goes there — most opens are Crew. Tab selection rides the
 *  route's ?tab=, Mission-style: foreign values (logo links carry
 *  ?tab=dispatch) coerce to Crew in RENDER only, never a URL rewrite. */
function CaptainDashboard({ teamId, visibility }: { teamId: string | null; visibility: boolean }) {
  const { data: leads } = useTodayLeads();
  const { tab: rawTab } = Route.useSearch();
  const navigate = Route.useNavigate();
  const tab: CaptainTab = isCaptainTab(rawTab) ? rawTab : "crew";
  // The one Add Player dialog (2026-09-16) — defaults new players onto the
  // captain's own van.
  const [addOpen, setAddOpen] = useState(false);
  const [crewSheetsOpen, setCrewSheetsOpen] = useState(false);
  const { data: dispatchVans = [] } = useDispatchVans({ enabled: addOpen });
  // Day / Week / Month selector — defaults to the pay week, matching the old
  // week-to-date board, and drives every Scoreboard panel below the counter.
  const rangeControls = useDateRange({ initialTab: "week" });
  const { range } = rangeControls;

  const teamQuery = useQuery({
    enabled: !!teamId,
    queryKey: ["captain_team", teamId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("teams")
        .select("id, name, color")
        .eq("id", teamId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  // Only role==="captain" reaches this component, and captain reads are
  // role-based since 20260803010000 (global SELECT on daily_logs/leads/etc) —
  // so a captain's assigned van IS their command view. teams.captain_id is
  // seed-era data with no UI writer; never gate on it. `van` stays null for a
  // dangling profiles.team_id so a deleted team can't render as "Unassigned".
  const van = teamQuery.data ?? null;

  // Cross-van cards read daily_metrics (the leaderboard pipeline) — one
  // aggregated row per canvasser/day, far cheaper than summing raw logs.
  // (Captains CAN read other vans' logs since 20260803010000; perf choice.)
  // Gated on the Scoreboard tab being open — its only consumer.
  const otherVansQuery = useQuery({
    enabled: visibility && tab === "scoreboard",
    queryKey: ["captain_other_vans", range.startISO, range.endISO],
    queryFn: async () => {
      const [teamsRes, profilesRes, logsRes] = await Promise.all([
        supabase.from("teams").select("id, name, color"),
        supabase.from("profiles").select("id, team_id, display_name"),
        // daily_logs team snapshots — van-at-the-time attribution for
        // metrics rows, so removed members' history stays on their old van.
        supabase
          .from("daily_logs")
          .select("canvasser_id, team_id, log_date")
          .gte("log_date", range.startISO)
          .lte("log_date", range.endISO),
      ]);
      if (teamsRes.error) throw teamsRes.error;
      if (profilesRes.error) throw profilesRes.error;
      if (logsRes.error) throw logsRes.error;
      // daily_metrics.team_id ships in migration 20260827010000 — until the
      // owner applies it, retry without the column (42703) and lean on the
      // log-snapshot cascade below.
      type MetricRow = {
        canvasser_id: string;
        metric_date: string;
        leads_submitted: number | null;
        leads_confirmed: number | null;
        sales: number | null;
        team_id?: string | null;
      };
      let metricRows: MetricRow[];
      const metricsRes = await supabase
        .from("daily_metrics")
        .select("canvasser_id, metric_date, leads_submitted, leads_confirmed, sales, team_id")
        .gte("metric_date", range.startISO)
        .lte("metric_date", range.endISO);
      if (metricsRes.error) {
        if (metricsRes.error.code !== "42703") throw metricsRes.error;
        const retry = await supabase
          .from("daily_metrics")
          .select("canvasser_id, metric_date, leads_submitted, leads_confirmed, sales")
          .gte("metric_date", range.startISO)
          .lte("metric_date", range.endISO);
        if (retry.error) throw retry.error;
        metricRows = (retry.data ?? []) as MetricRow[];
      } else {
        metricRows = (metricsRes.data ?? []) as MetricRow[];
      }

      const teamByCanvasser = new Map((profilesRes.data ?? []).map((p) => [p.id, p.team_id]));
      // Pseudo lead-source channels (Job Walk, Upsell, …) are office credit,
      // never a van's field production — same gate as the Command Center
      // panel (owner ask 2026-10-16).
      const pseudoIds = new Set(
        (profilesRes.data ?? []).filter((p) => isLeadSourceName(p.display_name)).map((p) => p.id),
      );
      // Same-day snapshot beats the live pointer (mid-week movers, removed
      // members); the last fallback is the latest snapshot ON OR BEFORE the
      // metric date — the same rule migration 20260827010000's backfill
      // uses, so attribution doesn't shift when the owner applies it.
      // Unattributable rows drop, as before.
      const snapByDay = new Map<string, string>();
      const snapsByUser = new Map<string, Array<{ date: string; teamId: string }>>();
      for (const l of logsRes.data ?? []) {
        if (!l.canvasser_id || !l.team_id || !l.log_date) continue;
        snapByDay.set(`${l.canvasser_id}|${l.log_date}`, l.team_id);
        const list = snapsByUser.get(l.canvasser_id) ?? [];
        list.push({ date: l.log_date, teamId: l.team_id });
        snapsByUser.set(l.canvasser_id, list);
      }
      const snapOnOrBefore = (cid: string, date: string) => {
        let best: { date: string; teamId: string } | undefined;
        for (const s of snapsByUser.get(cid) ?? []) {
          if (s.date <= date && (!best || s.date > best.date)) best = s;
        }
        return best?.teamId;
      };
      const perTeam = new Map<string, { submits: number; confirmed: number; sales: number }>();
      for (const m of metricRows) {
        if (pseudoIds.has(m.canvasser_id)) continue;
        const tid =
          m.team_id ??
          snapByDay.get(`${m.canvasser_id}|${m.metric_date}`) ??
          teamByCanvasser.get(m.canvasser_id) ??
          snapOnOrBefore(m.canvasser_id, m.metric_date);
        if (!tid) continue;
        const t = perTeam.get(tid) ?? { submits: 0, confirmed: 0, sales: 0 };
        t.submits += m.leads_submitted ?? 0;
        t.confirmed += m.leads_confirmed ?? 0;
        t.sales += m.sales ?? 0;
        perTeam.set(tid, t);
      }
      return { teams: teamsRes.data ?? [], perTeam };
    },
  });

  const myTeam = teamQuery.data ?? { id: teamId ?? "", name: "Unassigned", color: "#10b981" };

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
            Mentor View
          </div>
          <h1 className="font-display text-2xl text-neon mt-1 flex items-center gap-3">
            <TeamBadge name={myTeam.name} color={myTeam.color} />
          </h1>
        </div>
        <div className="flex items-center gap-3">
          <Button variant="outline" className="gap-2" onClick={() => setAddOpen(true)}>
            <UserPlus className="h-4 w-4" />+ Add Team Member
          </Button>
          <AddPlayerDialog
            open={addOpen}
            onOpenChange={setAddOpen}
            vans={dispatchVans}
            initialVanId={teamId}
          />
        </div>
      </div>

      <Tabs
        value={tab}
        onValueChange={(v) => navigate({ search: { tab: v as CaptainTab }, replace: true })}
        className="space-y-4 md:space-y-6"
      >
        <div className="-mx-4 sm:mx-0 overflow-x-auto scrollbar-hide">
          <TabsList className="bg-surface flex w-max min-w-full flex-nowrap whitespace-nowrap px-4 sm:px-0">
            <TabsTrigger value="crew">Crew</TabsTrigger>
            <TabsTrigger value="scoreboard">Scoreboard</TabsTrigger>
            <TabsTrigger value="board">Board</TabsTrigger>
          </TabsList>
        </div>

        {/* ── CREW — the daily people ritual, top to bottom ────────────── */}
        <TabsContent value="crew" className="mt-0 space-y-4 md:space-y-6">
          {/* The one switch that makes the phone part of the job work —
              first, so no mentor misses it (owner ask 2026-12-18). */}
          <PushAlertsCard
            title="Alerts"
            description="One switch per device: day-off requests, Dojo takes and 1-on-1 sign-offs all ping you here."
          />
          {/* The captain's own punching lives on Mission (owner call
              2026-09-12); the CREW's clock lives here. Van Clock = one-tap
              bulk punches for the whole van (owner ask 2026-10-01). */}
          {teamId && <VanClockConsole teamId={teamId} />}
          {/* Flagged-punch review left this tab (owner ask 2026-12-17):
              time-clock approval is HR's desk now — the queue lives in the
              admin/HR TimesheetEditor only. Mentors still FIX punches in
              Crew Timesheets below; fixing resolves the flag too. */}
          {/* Crew day-off requests awaiting this captain (approve/deny with a
              note; the RPC blocks self-review). Silent when empty. */}
          <DayOffQueue teamId={teamId} />
          {/* The van's week, scored from the time clock (owner audit
              2026-12-18). Mentors correct their own crew's days here. */}
          {teamId && <AttendanceBoard teamId={teamId} canEdit />}
          {/* Dojo takes from THIS van awaiting review (owner decision
              2026-10-15: captains coach their own crew). RLS scopes the
              queue; the review RPC enforces same-team + no self-review. */}
          <ObjectionReviewPanel variant="captain" />
          {/* Weekly 1-on-1 scorecards, whole van at a glance (owner ask
              2026-12-15): who's filled their half, who's signed off. Rows
              link to the rep's profile, where the full card lives. */}
          {teamId && <MentorOneOnOnes teamId={teamId} />}
          {/* Crew time corrections — the same audited editor the office uses,
              scoped to this van (own team only, never the captain's own
              entries; the RPCs enforce both). Collapsed: edits are rare. */}
          {teamId &&
            (crewSheetsOpen ? (
              <TimesheetEditor scope={{ teamId }} />
            ) : (
              <button
                type="button"
                onClick={() => setCrewSheetsOpen(true)}
                className="w-full min-h-11 rounded border border-border/60 text-[10px] font-display uppercase tracking-widest text-muted-foreground hover:text-neon hover:border-neon/40 transition-colors"
              >
                Crew Timesheets · fix punches
              </button>
            ))}
        </TabsContent>

        {/* ── SCOREBOARD — the numbers ─────────────────────────────────── */}
        <TabsContent value="scoreboard" className="mt-0 space-y-4 md:space-y-6">
          <div className="flex justify-end">
            <VisibilityChip on={visibility} />
          </div>
          {/* Van-level Live Lead Counter */}
          <ArcadeCard className="p-5 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <Truck className="w-5 h-5 text-neon" />
              <div>
                <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                  Live · This Van
                </div>
                <div className="font-display text-sm text-neon mt-0.5">
                  {myTeam.name.toUpperCase()} · LEADS TODAY
                </div>
              </div>
            </div>
            <LiveLeadCounter value={leads.byTeam[myTeam.id] ?? 0} size="md" accent="victory" />
          </ArcadeCard>

          {/* §5 — this captain's crew standing in the weekly Van Wars race. */}
          <CaptainVanWarsCard teamId={teamId} />

          {/* Day / Week / Month — governs the Command Center and Other Vans */}
          <RangeTabs controls={rangeControls} />

          {teamId ? (
            van ? (
              <CommandCenter
                teamId={teamId}
                range={{ startISO: range.startISO, endISO: range.endISO, label: range.label }}
              />
            ) : teamQuery.isSuccess ? (
              <NoVanCard />
            ) : (
              <div className="text-sm text-muted-foreground">Loading van…</div>
            )
          ) : (
            <NoVanCard />
          )}

          {visibility ? (
            <ArcadePanel title="Other Vans">
              <div className="grid sm:grid-cols-2 gap-4">
                {(otherVansQuery.data?.teams ?? [])
                  .filter((t) => t.id !== teamId)
                  .map((t) => {
                    const tt = otherVansQuery.data?.perTeam.get(t.id) ?? {
                      submits: 0,
                      confirmed: 0,
                      sales: 0,
                    };
                    return (
                      <ArcadeCard key={t.id} asChild className="hover:arcade-card-glow">
                        <Link to="/teams/$teamId" params={{ teamId: t.id }}>
                          <div className="flex items-center justify-between mb-3">
                            <TeamBadge name={t.name} color={t.color ?? "#10b981"} />
                            <LiveLeadCounter
                              value={leads.byTeam[t.id] ?? 0}
                              size="sm"
                              label="LEADS"
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <Mini label="Submits" value={tt.submits.toLocaleString()} />
                            <Mini label="Confirmed" value={tt.confirmed.toLocaleString()} />
                            <Mini label="Sales" value={tt.sales.toLocaleString()} />
                          </div>
                        </Link>
                      </ArcadeCard>
                    );
                  })}
              </div>
            </ArcadePanel>
          ) : (
            <ArcadeCard className="p-5 text-sm text-muted-foreground flex items-center gap-2">
              <Zap className="w-4 h-4" /> Global Visibility is off. Only your van is visible. Ask
              the Owner to flip it on for cross-team views.
            </ArcadeCard>
          )}
        </TabsContent>

        {/* ── BOARD — dispatch + the active-jobs map ───────────────────── */}
        <TabsContent value="board" className="mt-0 space-y-4 md:space-y-6">
          {/* Reps stuck in a sit who can't make their next lead — live GPS
              pings needing a cover rep or a push call. Nothing on a quiet day. */}
          <StillInHouseQueue />
          {/* "10 doors around every active job" (owner ask 2026-11-04). */}
          <ActiveJobsCommand />
          {van ? (
            /* The full dispatch board — same columns as the owner's Fleet
               Dispatch tab, scoped to this van (owner, 2026-08-25). It brings
               its own Day/Week/Month range. */
            <FleetDispatch readOnly focusTeamId={teamId} />
          ) : (
            <NoVanCard />
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

// Shown when the captain has no profiles.team_id, or when it points at a
// team row that no longer exists (deleted van) — same remedy either way.
function NoVanCard() {
  return (
    <ArcadeCard className="p-8 text-center">
      <h2 className="font-display text-sm text-neon">NO VAN ASSIGNED</h2>
      <p className="mt-3 text-sm text-muted-foreground">
        You are not assigned to a van yet. Ask an Owner to add you to a team to see your roster and
        stats.
      </p>
    </ArcadeCard>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[9px] font-display uppercase tracking-widest text-muted-foreground">
        {label}
      </div>
      <div className="text-sm font-medium mt-1">{value}</div>
    </div>
  );
}
