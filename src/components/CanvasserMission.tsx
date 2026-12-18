import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useRealtimeInvalidate } from "@/hooks/useRealtimeInvalidate";
import { useAuth } from "@/hooks/useAuth";
import { useCanvasserStats } from "@/hooks/useCanvasserStats";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PushAlertsCard } from "@/components/PushAlertsCard";
import { TimeClock } from "@/components/TimeClock";
import { WeekAttestationCard } from "@/components/WeekAttestationCard";
import { DayOffRequestCard } from "@/components/DayOffRequestCard";
import { PlanPanel } from "@/components/PlanPanel";
import { DailyLogPanel } from "@/components/DailyLogPanel";
import { CanvasserStats, GrindCounter } from "@/components/CanvasserStats";
import { ScorecardNudge, ScorecardPanel } from "@/components/ScorecardPanel";
import { MyRecordsCard } from "@/components/EmployeeRecords";
import { FighterCard } from "@/components/FighterCard";
import { PaycheckCard } from "@/components/PaycheckCard";
import type { CanvasserStatsData } from "@/hooks/useCanvasserStats";
import { CalendarClock, DoorOpen, MessageSquare, PhoneCall } from "lucide-react";

/**
 * The canvasser Mission page — Stats, Playbook, and the Daily Log merged into
 * one screen (2026-08-14). Always-on header stack — time clock, then the ONE
 * Fighter card (identity + SCCE rank + arcade level + badges) and the ONE
 * Paycheck card (week/month take-home) that the 2026-10-05 consolidation
 * collapsed the old TakeHome / SCCE-rank / MyFighter / PaycheckHud panels into
 * — then three tabs in day order: Plan (goal → funnel back-solve), Today (the
 * live working surface: counters + desk log — tab VALUE stays "log" for deep
 * links), Stats (the pure analytics scoreboard: funnel, at-the-door, leads/day).
 * Tab selection lives in the host route's ?tab= search param so /playbook and
 * /log deep links can land on the right tab. The host route owns the search
 * value + navigate (canvassers mount this on /dashboard, captains on /mission),
 * so this component is route-agnostic — it takes the raw ?tab value and a
 * setter as props rather than binding to one route's API.
 */

// "learn" left this list 2026-09-08 — Learn is a bottom-bar tab (/learn) now.
// Old ?tab=learn deep links coerce through isCanvasserTab → last-viewed tab.
// "scorecard" (2026-12-14): the weekly 1-on-1 scorecard with the mentor.
export const CANVASSER_TABS = ["plan", "log", "stats", "scorecard"] as const;
export type CanvasserTab = (typeof CANVASSER_TABS)[number];
export const isCanvasserTab = (t: unknown): t is CanvasserTab =>
  (CANVASSER_TABS as readonly unknown[]).includes(t);

const LAST_TAB_KEY = "mission.last_tab";
function getStoredTab(): CanvasserTab {
  try {
    const stored = sessionStorage.getItem(LAST_TAB_KEY);
    return isCanvasserTab(stored) ? stored : "log";
  } catch {
    return "log";
  }
}

export function CanvasserMission({
  userId,
  displayName,
  teamId,
  previewing = false,
  rawTab,
  setTab,
}: {
  userId: string;
  displayName: string | null;
  teamId: string | null;
  /** View As canvasser pick: `userId` is the PICKED canvasser's — reads show
   *  their data, and every write surface (clock, requests, desk log, goals,
   *  lead submit, fighter upload) hides or locks so nothing can ever be
   *  written as them. */
  previewing?: boolean;
  /** The host route's raw ?tab value (any type — coerced below). */
  rawTab: unknown;
  /** Writes the host route's ?tab (e.g. dashboard/mission navigate, replace). */
  setTab: (t: CanvasserTab) => void;
}) {
  // Foreign tab values reach here constantly — the logo link and old Stats
  // bookmarks carry ?tab=dispatch, and the search-less bottom-bar item and
  // swipe nav commit the validateSearch default ("dispatch") too. Coerce in
  // RENDER only (never rewrite the URL: an owner using View As would lose
  // their leadership tab), falling back to the last tab this session viewed
  // so returning to Mission via swipe/bottom bar doesn't reset to Log.
  const tab: CanvasserTab = isCanvasserTab(rawTab) ? rawTab : getStoredTab();
  useEffect(() => {
    try {
      sessionStorage.setItem(LAST_TAB_KEY, tab);
    } catch {
      /* private-mode quota — non-essential */
    }
  }, [tab]);

  // Desk confirmations land across browsers only via realtime — refresh the
  // status pills (Today tab) and MTD revenue (Stats tab) the moment Office
  // Staff confirms or denies.
  useRealtimeInvalidate({
    channel: "canvasser-leads-live",
    tables: ["leads"],
    invalidateKeys: [
      ["my_leads", userId],
      ["my_confirmed_sales", "mtd", userId],
    ],
  });

  const teamQuery = useQuery({
    enabled: !!teamId,
    queryKey: ["canvasser_team", teamId],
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
  const myTeam = teamQuery.data ?? { id: "", name: "Unassigned", color: "#10b981" };

  const stats = useCanvasserStats(userId);

  // Confirmers (experienceRole, pre-collapse) live this exact Mission — only
  // the nouns change: Plan back-solves to dials, Stats shows call results in
  // place of the field_pins panel (owner mandate 2026-10-19).
  const { experienceRole } = useAuth();
  const channel = experienceRole === "confirmer" ? ("phone" as const) : ("door" as const);

  return (
    <div className="space-y-6">
      {/* The login photo request now lives app-wide in AppShell (owner
          2026-10-05) so it fires right after sign-in on any page — the
          MyFighterCard below stays as the always-available control. */}
      {/* The old PLAYER name block is gone (audit 2026-09-11): the page a
          grinder opens to check money spent its best space telling them
          their own name. Van identity rides the Paycheck card instead. */}
      {previewing ? (
        /* Previewing a picked canvasser: their clock, attestation, and
           day-off controls are THEIR private write surfaces — a preview must
           never punch, sign, or request as them, so the cards go away. */
        <div className="rounded-lg border border-[var(--neon-magenta)]/40 bg-[color-mix(in_oklab,var(--neon-magenta)_8%,var(--surface))] px-4 py-3 text-xs text-muted-foreground">
          <span className="font-display uppercase tracking-widest text-[var(--neon-magenta)]">
            Previewing {displayName ?? "a CD Rep"}
          </span>{" "}
          — their numbers, read-only. Clock, requests, and edits are hidden.
        </div>
      ) : (
        <>
          <div data-tour="mission-clock">
            <TimeClock userId={userId} />
          </div>
          {/* Weekly sign-off on LAST week's hours (CA defense for manager /
              captain-entered punches). Renders nothing until the attestation
              table ships, when the week was empty, or once signed. */}
          <WeekAttestationCard userId={userId} />
          {/* Self-serve day-off requests (captain approves). Ships dark until
              the day_off_requests table lands. */}
          <DayOffRequestCard userId={userId} />
        </>
      )}
      {/* ONE Fighter card (identity + rank + level + badges) at the top, then
          the ONE Paycheck card — the two cards the consolidation merged the
          old TakeHome / SCCE-rank / MyFighter / PaycheckHud panels into. */}
      <FighterCard userId={userId} displayName={displayName} readOnly={previewing} />
      <div data-tour="mission-pay">
        <PaycheckCard
          userId={userId}
          stats={stats}
          teamName={myTeam.id ? myTeam.name : null}
          teamColor={myTeam.color}
          onEditGoal={() => setTab("plan")}
        />
      </div>
      {/* Device-level alerts are the OWNER's own in a preview — hide them so
          the card can't read as the previewed player's setting. */}
      {!previewing && (
        <PushAlertsCard
          title="Alerts"
          description="Turf drops and schedule changes, straight to your phone."
        />
      )}

      {/* Where THIS week's 1-on-1 card stands, one tap from any tab (owner
          ask 2026-12-15: the form was invisible behind the 4th tab). Hidden
          while that tab is open. */}
      <ScorecardNudge
        canvasserId={userId}
        hidden={tab === "scorecard"}
        onOpen={() => setTab("scorecard")}
      />

      <Tabs value={tab} onValueChange={(v) => setTab(v as CanvasserTab)}>
        <div
          className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto scrollbar-hide"
          data-tour="mission-tabs"
        >
          <TabsList className="flex w-max min-w-full flex-nowrap whitespace-nowrap md:grid md:w-full md:grid-cols-4 bg-surface border border-border p-1 h-auto">
            <ArcadeTab value="plan">Plan</ArcadeTab>
            {/* value stays "log" — /log's redirect, tour search params, and
                the /mission default all deep-link it; only the label moved
                to "Today" (owner merge 2026-09-12). */}
            <ArcadeTab value="log">Today</ArcadeTab>
            <ArcadeTab value="stats">Stats</ArcadeTab>
            <ArcadeTab value="scorecard">1-on-1</ArcadeTab>
          </TabsList>
        </div>

        <TabsContent value="plan" className="mt-6">
          <PlanPanel
            userId={userId}
            readOnly={previewing}
            unit={channel === "phone" ? "dials" : "doors"}
          />
        </TabsContent>

        <TabsContent value="log" className="mt-6">
          <TodayPanel userId={userId} stats={stats} previewing={previewing} />
        </TabsContent>

        <TabsContent value="stats" className="mt-6 space-y-5">
          <CanvasserStats
            stats={stats}
            userId={userId}
            onEditGoal={() => setTab("plan")}
            channel={channel}
          />
        </TabsContent>

        <TabsContent value="scorecard" className="mt-6 space-y-4 md:space-y-6">
          {/* The weekly 1-on-1 scorecard (owner ask 2026-12-14): the rep's
              half here; the mentor fills their half from the player profile.
              A previewed player's card is read-only like every write surface. */}
          <ScorecardPanel canvasserId={userId} mode="rep" readOnly={previewing} />
          {/* The rep's own paper trail (owner audit 2026-12-18): write-ups,
              Comeback/Training Plans to read + acknowledge. Silent when clean. */}
          <MyRecordsCard userId={userId} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** The TODAY tab — the live working surface (owner merge 2026-09-12: today's
 *  numbers used to be split across Log and Stats). The big live counters up
 *  top, the Desk Log below. Projected money lives on the Active Run map pill
 *  and the cinematic Wrap now (consolidation 2026-10-05), not here. Lives HERE,
 *  not inside DailyLogPanel, so the leadership /log route keeps the bare desk
 *  panel without pulling funnel queries for non-canvassing roles. */
function TodayPanel({
  userId,
  stats,
  previewing = false,
}: {
  userId: string;
  stats: CanvasserStatsData;
  previewing?: boolean;
}) {
  const { role, experienceRole } = useAuth();
  const today = stats.today;
  // Same counter, same ledger — the phone room just calls a door a dial.
  const phones = experienceRole === "confirmer";
  return (
    <div className="space-y-6">
      <div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <GrindCounter
            label={phones ? "Dials" : "Doors"}
            counterLabel={phones ? "DIALS · TODAY" : "DOORS · TODAY"}
            size="md"
            value={today.doors_knocked}
            icon={phones ? <PhoneCall className="w-4 h-4" /> : <DoorOpen className="w-4 h-4" />}
            accent="#ff2d55"
          />
          <GrindCounter
            label="Talked"
            counterLabel="TALKED · TODAY"
            size="md"
            value={today.people_talked_to}
            icon={<MessageSquare className="w-4 h-4" />}
            accent="var(--accent)"
          />
          <GrindCounter
            label="Leads"
            counterLabel="LEADS · TODAY"
            size="md"
            value={today.leads_called_in}
            icon={<PhoneCall className="w-4 h-4" />}
            accent="var(--neon)"
          />
          {/* Next-day + future confirms merged (audit P1-6): both mean "a
              confirmed appointment is booked" — one tile, one number. */}
          <GrindCounter
            label="Booked"
            counterLabel="BOOKED · TODAY"
            size="md"
            value={today.next_days + today.future_leads}
            icon={<CalendarClock className="w-4 h-4" />}
            accent="var(--victory)"
          />
        </div>
        <p className="mt-2 text-[10px] text-muted-foreground">
          {phones
            ? "Counts live as calls land on Dial Run. Leads credit from the Monday board."
            : `Counts live as pins land on Active Run.${
                role === "captain"
                  ? " Missed pins on a dead-phone day? You're the mentor — flag it to the office."
                  : " Missed pins on a dead-phone day? Tell your mentor."
              }`}
        </p>
      </div>
      <DailyLogPanel
        canEditMondayUrl={false}
        overrideUserId={previewing ? userId : undefined}
        readOnly={previewing}
      />
    </div>
  );
}

function ArcadeTab({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <TabsTrigger
      value={value}
      data-tour={`tab-${value}`}
      className="font-display text-[10px] uppercase tracking-widest data-[state=active]:bg-[color-mix(in_oklab,var(--neon)_15%,transparent)] data-[state=active]:text-neon data-[state=active]:shadow-[0_0_18px_-4px_var(--neon)] py-2.5"
    >
      {children}
    </TabsTrigger>
  );
}
