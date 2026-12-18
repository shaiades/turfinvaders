import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { isAdminRole, privilegeRole } from "@/lib/roles";
import { buildRepMatcher } from "@/lib/rep-identity";
import { DEFAULT_OFFICE, OFFICE_FILTER_OPTIONS, OFFICE_LOCATIONS } from "@/lib/offices";
import {
  OfficeFilterProvider,
  OfficeFilterToggle,
  useOfficeFilter,
} from "@/components/OfficeFilterContext";
import {
  ArcadeCard,
  ArcadePanel,
  ArcadePill,
  MobileCard,
  MobileCardHeader,
  MobileCardList,
  NeonButton,
  RangeChip,
  metricText,
} from "@/components/arcade";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { useWeekSelector } from "@/hooks/useWeekSelector";
import { useRealtimeInvalidate } from "@/hooks/useRealtimeInvalidate";
import {
  addDaysISO,
  dateFromISO,
  formatWeekRange,
  laMonthStartISO,
  laTodayISO,
  laWeekStartISO,
  monthStartISO,
  nextMonthStartISO,
} from "@/lib/dates";
import {
  aggregateCloseKombat,
  aggregateReportYear,
  auditBlockCards,
  buildPendingReportCheck,
  CARD_COLUMNS,
  countReps,
  filterReportRows,
  isReload,
  mergeMonthStandings,
  mergeYearStandings,
  resolveCards,
  SAVE_LINK_PAD_DAYS,
  volumeReps,
  type AttentionItem,
  type AttentionKind,
  type BlockCard,
  type CardOutcome,
  type KombatTotals,
  type RepStats,
  type ReportSaleRow,
  type YearAggregate,
  type YearRepRow,
} from "@/lib/close-kombat";
import { getKombatSyncInfo, syncBlockCards } from "@/lib/close-kombat.functions";
import { syncCollections } from "@/lib/collections.functions";
import { GlossarySheet, type GlossarySections } from "@/components/GlossarySheet";
import { PushAlertsCard } from "@/components/PushAlertsCard";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { CloseKombatMoneyTab } from "@/components/CloseKombatMoneyTab";
import { CloseKombatPlanTab, PlanTabBadge } from "@/components/CloseKombatPlanTab";
import { CloseKombatGoalsTab } from "@/components/CloseKombatGoalsTab";
import { ActivityTestPanel } from "@/components/ActivityTestPanel";
import { CloseKombatLearnTab } from "@/components/CloseKombatLearnTab";
import { CloseKombatRespawnTab } from "@/components/CloseKombatRespawnTab";
import { CloseKombatOohTab } from "@/components/CloseKombatOohTab";
import { MyLeads } from "@/components/MyLeads";
import { usePendingOohCount } from "@/hooks/usePendingOohCount";
import { KombatMonthTab, useKombatRules } from "@/components/KombatMonth";
import { contestFinalizeAfterISO } from "@/lib/kombat-month";
import { KombatHeroBanner } from "@/components/KombatHeroBanner";
import { ArcadeFxToggle } from "@/components/ArcadeFxToggle";
import { makeBeeper } from "@/components/intro-fx";
import { RepAvatar } from "@/components/RepAvatar";
import { SpinningFighter } from "@/components/SpinningFighter";
import { useRepCartoons, cartoonFor } from "@/hooks/useRepCartoons";
import { useRepAliases } from "@/hooks/useRepAliases";
import { toast } from "sonner";
import { rewardToast } from "@/lib/reward-toast";
import { useCountUp } from "@/hooks/useCountUp";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { SaleVictoryOverlay, useSaleVictory, type VictoryFx } from "@/components/SaleVictoryFx";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleHelp,
  Crown,
  RefreshCw,
} from "lucide-react";

/**
 * Close Kombat — sales-rep standings straight from the Monday.com Block
 * boards, in Monday's own column language (Iss / BO / OL / RS / PM / Sale).
 * Day / Week / Month / Year ranges are all LA-calendar (card_date is the
 * physical appointment date — no report-lock clock here). Standings are ranked by sale
 * volume in every range (owner, 2026-07-30). Shared cards: each rep gets
 * full RESULT credit but the sale VOLUME splits evenly (owner, 2026-07-29);
 * Office Appointments are not leads and aren't tracked here (owner,
 * 2026-07-29 — upsale money still counts in Revenue). The totals row counts
 * each card exactly once.
 */
// Page-level tabs (owner request 2026-09-17: Money/Goals/Learn added
// alongside the existing stats screen). Separate from RangeTab below — that
// one picks the day/week/month/year window, this one picks which SECTION of
// the page is showing.
export const CLOSE_KOMBAT_PAGE_TABS = [
  "stats",
  "leads",
  "plan",
  "kombat",
  "money",
  "goals",
  "respawn",
  "learn",
] as const;
export type CloseKombatPageTab = (typeof CLOSE_KOMBAT_PAGE_TABS)[number];
export const isCloseKombatPageTab = (t: unknown): t is CloseKombatPageTab =>
  (CLOSE_KOMBAT_PAGE_TABS as readonly unknown[]).includes(t);
// Rep-only sections: a non-rep landing on one of these (leadership link,
// View As switched back mid-preview) coerces to Stats — the TabsContent is
// `isRep &&`-gated, so without this they'd get an empty page.
const REP_ONLY_TABS = new Set<CloseKombatPageTab>(["plan", "money", "goals"]);
// The combined "Leads/Dispo" tab: reps see their leads + the Dispo buttons;
// the office (admin) additionally sees the write-back cockpit below. Visible to
// either, so a user who is NEITHER coerces to Stats (both halves are gated).

export function CloseKombat({
  rawTab,
  setTab: setPageTab,
}: {
  /** The host route's raw ?tab value (any type — coerced below). */
  rawTab: unknown;
  /** Writes the host route's ?tab (close-kombat.tsx navigate, replace). */
  setTab: (t: CloseKombatPageTab) => void;
}) {
  return (
    // Sticky per device: most reps work one office, and this page is their
    // whole app — resetting to All Offices cost a tap every open (R-13).
    <OfficeFilterProvider storageKey="ti_kombat_office">
      <CloseKombatInner rawTab={rawTab} setPageTab={setPageTab} />
    </OfficeFilterProvider>
  );
}

type RangeTab = "day" | "week" | "month" | "year";
type DayPreset = "today" | "yesterday";

type ResolvedRange = {
  start: string;
  end: string;
  label: string;
  sub: string;
  isLive: boolean;
};

const fmtMoney = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);

/** Result counts are whole numbers (full credit each rep); only revenue
 *  splits, and that renders through fmtMoney. */
const fmtCount = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/* One recipe for the standings' numeric cells; metricText composes the
 * dim-at-zero / kombat-faction coloring on top. */
const kbCell = "py-2.5 px-2 text-right tabular-nums";

const fmtPct = (p: number | null) => (p === null ? "—" : `${Math.round(p * 100)}%`);

/** Leads / Sale is a rate, not a share — one decimal, no % sign (owner,
 *  2026-07-30: "4.5, not 4.5654"). */
const fmtRatio = (n: number | null) => (n === null ? "—" : n.toFixed(1));

/** The company-totals tile wall as data (same pattern as StatLine's items):
 *  label · getter · accent, optional companion stat sharing the tile. */
type TileDef = {
  label: string;
  value: (t: KombatTotals) => string;
  accent: TileAccent;
  sub?: { label: string; value: (t: KombatTotals) => string; accent: TileAccent };
};
const COMPANY_TILES: TileDef[] = [
  { label: "Appts", value: (t) => fmtCount(t.appts), accent: "neon" },
  {
    label: "No Show",
    value: (t) => fmtCount(t.noShow),
    accent: "destructive",
    sub: { label: "NS %", value: (t) => fmtPct(t.noShowPct), accent: "destructive" },
  },
  {
    label: "No Demo",
    value: (t) => fmtCount(t.noDemo),
    accent: "destructive",
    sub: { label: "ND %", value: (t) => fmtPct(t.noDemoPct), accent: "destructive" },
  },
  {
    label: "OL",
    value: (t) => fmtCount(t.ol),
    accent: "warning",
    sub: { label: "OL %", value: (t) => fmtPct(t.olPct), accent: "warning" },
  },
  {
    label: "Reset",
    value: (t) => fmtCount(t.reset),
    accent: "accent",
    sub: { label: "Reset %", value: (t) => fmtPct(t.resetPct), accent: "accent" },
  },
  {
    label: "PM",
    value: (t) => fmtCount(t.pm),
    accent: "warning",
    sub: { label: "PM %", value: (t) => fmtPct(t.pmPct), accent: "warning" },
  },
  {
    label: "Sold",
    value: (t) => fmtCount(t.sold),
    accent: "victory",
    sub: { label: "Close %", value: (t) => fmtPct(t.closePct), accent: "neon" },
  },
  {
    label: "Reload",
    value: (t) => fmtCount(t.reloads),
    accent: "victory",
    sub: { label: "Reload %", value: (t) => fmtPct(t.reloadPct), accent: "victory" },
  },
  {
    label: "Cancels",
    value: (t) => fmtCount(t.cancels),
    accent: "destructive",
    sub: { label: "Cancel %", value: (t) => fmtPct(t.cancelPct), accent: "destructive" },
  },
  {
    // Sit count = lead demos (PM + Sold), the exact numerator of sitPct.
    label: "Sits",
    value: (t) => fmtCount(t.pm + t.sold),
    accent: "accent",
    sub: { label: "Sit %", value: (t) => fmtPct(t.sitPct), accent: "accent" },
  },
  { label: "Leads / Sale", value: (t) => fmtRatio(t.leadsToSale), accent: "neon" },
  { label: "Revenue", value: (t) => fmtMoney(t.revenue), accent: "victory" },
];

function CloseKombatInner({
  rawTab,
  setPageTab,
}: {
  rawTab: unknown;
  setPageTab: (t: CloseKombatPageTab) => void;
}) {
  const qc = useQueryClient();
  const { user, realRole, role, displayName, realDisplayName } = useAuth();
  const { matches, office } = useOfficeFilter();
  const isAdmin = isAdminRole(realRole);
  // Handle→board-name aliases feed every self-identity matcher on this page
  // (Stats, Year, Goals), so a rep with a stylized display_name still binds
  // to their own rows. Omitting it would leave handles unmatched here.
  const repAliases = useRepAliases().data;
  // OOH admin-queue badge (needs-review + errors) — admins only (hook returns 0
  // for everyone else), mirrors the Respawn badge discipline.
  const pendingOoh = usePendingOohCount();
  // The rep-first layout keys off the EFFECTIVE role so View As previews it;
  // the admin controls above keep keying off realRole (the sync buttons must
  // not vanish from the owner mid-preview).
  const isRep = role === "sales_rep";
  // The contest tab retires itself for reps once the month finalizes (the
  // cancel window after month-end); a new contest month in contest_rules
  // brings it straight back. Admins keep it for payout history + tools.
  const kombatRules = useKombatRules();
  const kombatOver = !!kombatRules.data && laTodayISO() > contestFinalizeAfterISO(kombatRules.data);
  const showKombatTab = isAdmin || !kombatOver;
  // The role's home: reps open onto Leads — the daily driver — everyone
  // else onto Stats (owner ask 2026-12-18). Foreign values (a stray
  // bookmark, a link from a non-rep session), rep-only tabs under a non-rep
  // role, and a hidden Kombat tab all coerce home rather than rendering an
  // empty page.
  const homeTab: CloseKombatPageTab = isRep ? "leads" : "stats";
  const pageTab: CloseKombatPageTab =
    isCloseKombatPageTab(rawTab) &&
    (isRep || !REP_ONLY_TABS.has(rawTab)) &&
    // Leads/Dispo is for reps (their leads) OR admins (the office cockpit).
    (rawTab !== "leads" || isRep || isAdmin) &&
    (rawTab !== "kombat" || showKombatTab)
      ? rawTab
      : homeTab;
  // View As doesn't swap user.id (useAuth.ts) — only role/displayName are
  // overridden — so a preview must never let Goals write to the admin's own
  // profile row believing it's the previewed rep's.
  const isPreview = role !== realRole;
  // Activity-test gap rows pulse the matching Goals funnel tile — a one-shot
  // ring keyed by seq so repeat taps re-fire (High-Performer Profile panel).
  const [leverFlash, setLeverFlash] = useState<{
    lever: "closePct" | "sitPct";
    seq: number;
  } | null>(null);
  // Expire the pulse after it plays — a remounted Goals tab must never
  // replay a stale seq.
  const leverFlashTimer = useRef(0);
  const pulseLever = (lever: "closePct" | "sitPct") => {
    setLeverFlash((f) => ({ lever, seq: (f?.seq ?? 0) + 1 }));
    window.clearTimeout(leverFlashTimer.current);
    leverFlashTimer.current = window.setTimeout(() => setLeverFlash(null), 1300);
  };

  // The Kombat Month belt-ladder "Weekly Activity Test" gate drops the rep
  // straight into the test: jump to the Goals tab (where the panel lives) and
  // bump this nonce so the freshly-mounted ActivityTestPanel opens the sheet.
  const [activityTestSignal, setActivityTestSignal] = useState(0);
  const takeActivityTest = () => {
    setPageTab("goals");
    setActivityTestSignal((n) => n + 1);
  };

  // --- Range engine: Day / Week (Mon–Sun) / Month / Year, all LA-calendar ---
  const [tab, setTab] = useState<RangeTab>("day");
  const [dayPreset, setDayPreset] = useState<DayPreset>("today");
  // Mon–SUN (not the Mon–Sat pay week): Block boards carry Sunday groups and
  // those cards must not fall off the week view.
  const week = useWeekSelector({ endOffsetDays: 6 });
  const [monthStart, setMonthStart] = useState<string>(() => laMonthStartISO());
  const shiftMonth = (delta: 1 | -1) =>
    setMonthStart((m) => (delta > 0 ? nextMonthStartISO(m) : monthStartISO(addDaysISO(m, -1))));
  const isCurrentMonth = monthStart === laMonthStartISO();
  const monthLabel = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(
    dateFromISO(monthStart),
  );
  const todayISO = laTodayISO();
  // Year = the LA calendar year, Jan 1 → Dec 31 — the "who's really the best
  // rep" view (owner, 2026-09-10). Same window semantics as every other tab:
  // volume is the year's own, and a cross-year save still pays out on its
  // original sale's date, so a Dec sale saved in Jan stays in Dec's year.
  const currentYear = Number(todayISO.slice(0, 4));
  const [year, setYear] = useState<number>(currentYear);
  const isCurrentYear = year === currentYear;
  // The Year tab is the Shark Tank mirror (owner, 2026-09-23) — a different
  // data source and different math from every other range. See the report
  // query below.
  const isYearTab = tab === "year";
  // The Month tab is a HYBRID (owner, 2026-09-23): funnel results stay on
  // the live Block-card engine, every DOLLAR mirrors the monthly Sales
  // Report book so Month matches the monthly Shark Tank dashboards. Day and
  // Week stay fully card-based — the live board vs the official book.
  const isMonthTab = tab === "month";
  // One report fetch serves both book tabs, keyed by the year it covers —
  // Month↔Year flips inside a calendar year share the cache.
  const bookYear = isMonthTab ? Number(monthStart.slice(0, 4)) : year;

  const range: ResolvedRange = useMemo(() => {
    if (tab === "day") {
      const d = dayPreset === "yesterday" ? addDaysISO(todayISO, -1) : todayISO;
      return {
        start: d,
        end: d,
        label: dayPreset === "yesterday" ? "Yesterday" : "Today",
        sub: d,
        isLive: dayPreset === "today",
      };
    }
    if (tab === "week") {
      return {
        start: week.weekStartISO,
        end: week.weekEndISO,
        label: formatWeekRange(week.weekStart, week.weekEnd),
        sub: `${week.weekStartISO} → ${week.weekEndISO}`,
        isLive: week.isCurrentWeek,
      };
    }
    if (tab === "year") {
      return {
        start: `${year}-01-01`,
        end: `${year}-12-31`,
        label: String(year),
        sub: `${year}-01-01 → ${year}-12-31`,
        isLive: isCurrentYear,
      };
    }
    const monthEnd = addDaysISO(nextMonthStartISO(monthStart), -1);
    return {
      start: monthStart,
      end: monthEnd,
      label: monthLabel,
      sub: `${monthStart} → ${monthEnd}`,
      isLive: isCurrentMonth,
    };
  }, [
    tab,
    dayPreset,
    todayISO,
    week.weekStart,
    week.weekEnd,
    week.weekStartISO,
    week.weekEndISO,
    week.isCurrentWeek,
    monthStart,
    monthLabel,
    isCurrentMonth,
    year,
    isCurrentYear,
  ]);

  // --- Data: block_cards snapshots in range, office-filtered client-side.
  // Paged: PostgREST silently caps un-ranged selects at 1000 rows, and a
  // backfilled month (2 offices × ~4-5 boards) can exceed that — truncation
  // here would silently understate every stat. Walk until a short page.
  // One walk spans BOTH windows (stats range + volume window), padded by
  // SAVE_LINK_PAD_DAYS of pure link context on each side; the aggregate
  // takes the full set and counts only its own window.
  const fetchStart = addDaysISO(range.start, -SAVE_LINK_PAD_DAYS);
  const fetchEnd = addDaysISO(range.end, SAVE_LINK_PAD_DAYS);
  // Select list is the shared CARD_COLUMNS — usePurposeScoreboard rides the
  // same query key, so the two selects must stay byte-identical.
  const cardsQuery = useQuery({
    queryKey: ["block_cards", fetchStart, fetchEnd],
    // The abort signal MUST reach every page request (2026-09-02): a
    // full-history sync's realtime storm invalidated this query over and
    // over, react-query cancelled each stale fetch — but the un-wired page
    // requests kept running. ~1,000 zombie queries piled onto prod REST and
    // froze the page. With the signal wired, a cancelled refetch actually
    // aborts its in-flight pages.
    queryFn: async ({ signal }) => {
      const PAGE = 1000;
      const all: BlockCard[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from("block_cards")
          .select(CARD_COLUMNS)
          .gte("card_date", fetchStart)
          .lte("card_date", fetchEnd)
          .order("monday_item_id")
          .range(from, from + PAGE - 1)
          .abortSignal(signal);
        if (error) throw error;
        all.push(...((data ?? []) as unknown as BlockCard[]));
        if (!data || data.length < PAGE) break;
      }
      return all;
    },
    staleTime: 15_000,
    // Range/view flips keep showing the previous range's real numbers for
    // the second the new fetch takes — all-zero tiles read as data loss.
    placeholderData: (prev) => prev,
  });

  // --- Year tab data: the Shark Tank mirror (owner, 2026-09-23). The Year
  // standings do NOT run the Block-card engine — they aggregate the monthly
  // Sales Report rows (public.report_sales) with the dashboard's own math,
  // so the Year tab matches the office's Shark Tank YTD Leaderboard exactly
  // (see aggregateReportYear's doctrine block). Company-wide on purpose: the
  // Jan–Apr 2026 books carry no office and the YTD Leaderboard itself is
  // combined — the office filter deliberately does not apply here, and the
  // pills hide on this tab. cardsQuery stays enabled on Year: Money/My Deals
  // and the KA-CHING detector still run on cards.
  const reportQuery = useQuery({
    queryKey: ["report_sales", bookYear],
    enabled: isYearTab || isMonthTab,
    queryFn: async ({ signal }) => {
      const PAGE = 1000;
      const all: ReportSaleRow[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from("report_sales")
          .select(
            "monday_item_id, office, report_month, date_sold, sale_amt, cancel_amt, wcc, sales_count, reps, customer_name, phone",
          )
          .gte("report_month", `${bookYear}-01-01`)
          .lte("report_month", `${bookYear}-12-31`)
          .order("monday_item_id")
          .range(from, from + PAGE - 1)
          .abortSignal(signal);
        if (error) throw error;
        all.push(...((data ?? []) as unknown as ReportSaleRow[]));
        if (!data || data.length < PAGE) break;
      }
      return all;
    },
    staleTime: 15_000,
    placeholderData: (prev) => prev,
  });
  // Pending-report check (owner, 2026-09-23): just-sold cards the book
  // doesn't carry yet count at their Block price on Month/Year until the
  // office adds the row and syncs. Built from the WHOLE loaded book year so
  // a row that landed on a neighbouring month's board still claims its card.
  const pendingCheck = useMemo(
    () => buildPendingReportCheck(reportQuery.data ?? []),
    [reportQuery.data],
  );
  const yearAgg: YearAggregate = useMemo(
    () => aggregateReportYear(reportQuery.data ?? []),
    [reportQuery.data],
  );
  // Year pending money runs the card engine over the UNFILTERED fetch —
  // the Year tab is company-wide and its office pills hide, but the sticky
  // pill value still narrows officeCards. The year of cards is already
  // paged in for Money/My Deals; this only adds compute.
  const yearPending = useMemo(
    () =>
      isYearTab
        ? aggregateCloseKombat(
            cardsQuery.data ?? [],
            { start: `${year}-01-01`, end: `${year}-12-31` },
            { pendingReport: pendingCheck },
          )
        : null,
    [isYearTab, cardsQuery.data, year, pendingCheck],
  );
  const displayYearAgg: YearAggregate = useMemo(
    () =>
      yearPending
        ? mergeYearStandings(yearAgg, yearPending.reps, yearPending.totals.pendingRevenue)
        : yearAgg,
    [yearAgg, yearPending],
  );
  // Year identity runs against the REPORT pool — the page matcher is built
  // from the card fetch, which the Year standings don't use (same isolation
  // rationale as goalsMatcher below). Pending-only closers join the pool so
  // a rep whose sale hasn't reached the book yet still self-highlights.
  const yearMatcher = useMemo(() => {
    const names = new Set<string>();
    for (const r of reportQuery.data ?? []) for (const n of r.reps) names.add(n);
    for (const r of yearPending?.reps ?? []) if (r.pendingRevenue > 0) names.add(r.rep);
    return buildRepMatcher(displayName, [...names], repAliases);
  }, [displayName, reportQuery.data, yearPending, repAliases]);
  const myYearIdx = useMemo(
    () => displayYearAgg.reps.findIndex((r) => yearMatcher.isMe(r.rep)),
    [displayYearAgg.reps, yearMatcher],
  );

  useRealtimeInvalidate({
    channel: "close-kombat-live",
    tables: ["block_cards", "report_sales"],
    invalidateKeys: [["block_cards"], ["report_sales"]],
  });

  const officeCards = useMemo(
    () => (cardsQuery.data ?? []).filter((c) => matches(c.office_location)),
    [cardsQuery.data, matches],
  );
  // The whole padded fetch goes in; the window says what counts. Context
  // cards outside it only serve save→original linking (a July 30 sale saved
  // Aug 5 pays out in July at the save's price — owner, 2026-08-28). On
  // Month the engine also tallies each rep's pending-report slice, which
  // the merge below adds to the book; Day/Week never consult the check.
  const { reps, totals } = useMemo(
    () =>
      aggregateCloseKombat(
        officeCards,
        { start: range.start, end: range.end },
        isMonthTab ? { pendingReport: pendingCheck } : undefined,
      ),
    [officeCards, range.start, range.end, isMonthTab, pendingCheck],
  );
  // The standings' far-right money is the view's OWN range (owner,
  // 2026-09-08, superseding the 2026-08-04 week-in-progress convention the
  // dispatch board also dropped that day in PR #141): Today shows today's
  // volume, never yesterday's sale riding along on the week.

  // --- Month book (owner, 2026-09-23): the viewed month's Sales Report
  // rows, office-filtered by STRICT equality — never OfficeFilterContext's
  // matches(), whose null→San Diego coercion would dump the un-prefixed
  // Jan–Apr books into one office. officeBlind = that month's book records
  // no offices at all, so money shows combined whatever the pill says.
  const monthBook = useMemo(() => {
    if (!isMonthTab) return null;
    const { rows, officeBlind } = filterReportRows(reportQuery.data ?? [], {
      month: monthStart,
      office: office === "All" ? undefined : office,
    });
    return { agg: aggregateReportYear(rows), officeBlind, hasRows: rows.length > 0 };
  }, [isMonthTab, reportQuery.data, monthStart, office]);
  // Month standings = card funnel rows with revenue REPLACED by the book's
  // number PLUS each rep's pending-report slice (just-sold deals the book
  // doesn't carry yet — owner, 2026-09-23), ranked by the sum; other tabs
  // pass through untouched. The book is never faked from cards while it
  // loads — dim states cover the gap.
  const displayReps = useMemo(
    () => (monthBook ? mergeMonthStandings(reps, monthBook.agg) : reps),
    [monthBook, reps],
  );
  const displayTotals: KombatTotals = useMemo(
    () =>
      monthBook
        ? {
            ...totals,
            revenue: Math.round((monthBook.agg.totals.revenue + totals.pendingRevenue) * 100) / 100,
          }
        : totals,
    [monthBook, totals],
  );
  const bookPending = isMonthTab && (reportQuery.isPlaceholderData || reportQuery.isLoading);

  // Board-hygiene callouts. Admins get the full office queue (realRole, so
  // "View as" previews don't hide it from the owner); reps get ONLY the flags
  // on cards bearing their own name (R-3) — blank_price counts their sale as
  // $0 and orphan_save counts their save money nowhere, and the person whose
  // paycheck it is was the one viewer who couldn't see the flag.
  const attentionAll = useMemo(
    () =>
      isAdmin || isRep
        ? auditBlockCards(officeCards, todayISO, { start: range.start, end: range.end })
        : [],
    [isAdmin, isRep, officeCards, todayISO, range.start, range.end],
  );
  const attention = isAdmin ? attentionAll : [];
  const [showAllAttention, setShowAllAttention] = useState(false);

  // --- Rep self-identity (R-4): the match ladder runs against CARD-LEVEL
  // names (block reps + report reps over the whole padded fetch), never the
  // standings rows — a rep whose only card counts NOWHERE (a Sold trapped on
  // a Not Issued card, an orphaned save) has no standings row, and that is
  // exactly when they most need their flags and deals to still find them
  // (review 2026-09-12). The wider pool also keeps the ambiguity guard
  // honest: a same-surname colleague is still a candidate on their day off.
  const allBoardNames = useMemo(() => {
    const names = new Set<string>();
    for (const c of officeCards) {
      for (const n of countReps(c)) names.add(n);
      for (const n of volumeReps(c)) names.add(n);
    }
    return [...names];
  }, [officeCards]);
  const matcher = useMemo(
    () => buildRepMatcher(displayName, allBoardNames, repAliases),
    [displayName, allBoardNames, repAliases],
  );
  // Self rows read the DISPLAY standings, so on Month the hero's money,
  // rank and gap follow the book while its funnel strip stays card-based
  // (the merge preserves those fields). Limitation, accepted: a rep whose
  // name appears ONLY in the month book (zero cards in the ±42d fetch)
  // won't self-highlight — the matcher pool stays card-names so its
  // ambiguity guard can't flap across tab switches.
  const myIdx = useMemo(
    () => displayReps.findIndex((r) => matcher.isMe(r.rep)),
    [displayReps, matcher],
  );
  const myRow = myIdx >= 0 ? displayReps[myIdx] : null;
  const ahead = myIdx > 0 ? displayReps[myIdx - 1] : null;

  // --- Goals tab: a WEEK-PINNED row, independent of the Stats tab's range
  // (owner, 2026-09-17). Goals are inherently weekly, so browsing Stats to a
  // past month must never change what the Goals tab is measuring against.
  // Never shifted (no shiftWeek/goToWeek exposed) so this instance always
  // reads "the current Mon–Sun week" for the life of the mount — same
  // convention as the read-only `week` state elsewhere on this page.
  const goalsWeek = useWeekSelector({ endOffsetDays: 6 });
  const goalsFetchStart = addDaysISO(goalsWeek.weekStartISO, -SAVE_LINK_PAD_DAYS);
  const goalsFetchEnd = addDaysISO(goalsWeek.weekEndISO, SAVE_LINK_PAD_DAYS);
  const goalsCardsQuery = useQuery({
    queryKey: ["block_cards", goalsFetchStart, goalsFetchEnd],
    enabled: isRep && pageTab === "goals",
    queryFn: async ({ signal }) => {
      const PAGE = 1000;
      const all: BlockCard[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase
          .from("block_cards")
          .select(CARD_COLUMNS)
          .gte("card_date", goalsFetchStart)
          .lte("card_date", goalsFetchEnd)
          .order("monday_item_id")
          .range(from, from + PAGE - 1)
          .abortSignal(signal);
        if (error) throw error;
        all.push(...((data ?? []) as unknown as BlockCard[]));
        if (!data || data.length < PAGE) break;
      }
      return all;
    },
    staleTime: 15_000,
  });
  // The Goals tab runs on the UNFILTERED goals fetch throughout, with its
  // OWN matcher (review 2026-09-22, two catches from the same root):
  //  · the page-level `matcher` is built from the Stats tab's fetch pool, so
  //    a rep who browsed Stats to a range predating them would lose their
  //    identity here and see $0/company rates for a week they really closed;
  //  · the sticky office picker scopes officeCards, and a rep's own goal
  //    numbers must never move with a company-viewing filter (nor may an
  //    office-scoped figure hide under a "Company avg" label).
  const goalsCards = goalsCardsQuery.data;
  const goalsMatcher = useMemo(() => {
    const names = new Set<string>();
    for (const c of goalsCards ?? []) {
      for (const n of countReps(c)) names.add(n);
      for (const n of volumeReps(c)) names.add(n);
    }
    return buildRepMatcher(displayName, [...names], repAliases);
  }, [displayName, goalsCards, repAliases]);
  const weekRow = useMemo(() => {
    if (!isRep || !goalsMatcher.matched) return null;
    const { reps: weekReps } = aggregateCloseKombat(goalsCards ?? [], {
      start: goalsWeek.weekStartISO,
      end: goalsWeek.weekEndISO,
    });
    const idx = weekReps.findIndex((r) => goalsMatcher.isMe(r.rep));
    return idx >= 0 ? weekReps[idx] : null;
  }, [isRep, goalsMatcher, goalsCards, goalsWeek.weekStartISO, goalsWeek.weekEndISO]);

  // Trailing 2 COMPLETED weeks (owner, 2026-09-22): the back-solve's rates
  // come from here, never from the week in progress — Monday morning has no
  // current-week data, and Monday morning is exactly when goals get set.
  // Zero extra queries: the goals fetch is padded ±42d, which fully covers
  // weekStart−14 → weekStart−1.
  const trailingStart = addDaysISO(goalsWeek.weekStartISO, -14);
  const trailingEnd = addDaysISO(goalsWeek.weekStartISO, -1);
  const trailingRow = useMemo(() => {
    if (!isRep || !goalsMatcher.matched) return null;
    const { reps: tReps } = aggregateCloseKombat(goalsCards ?? [], {
      start: trailingStart,
      end: trailingEnd,
    });
    const idx = tReps.findIndex((r) => goalsMatcher.isMe(r.rep));
    return idx >= 0 ? tReps[idx] : null;
  }, [isRep, goalsMatcher, goalsCards, trailingStart, trailingEnd]);
  // Company fallback baseline, summed over PER-REP rows rather than the
  // card-level totals (review 2026-09-22): per-rep revenue is SPLIT volume
  // while totals revenue is full contract price, and a rep's own progress is
  // their split share — mixing the two would overstate the avg deal a new
  // rep should divide their goal by. Summing rep rows keeps the semantics
  // identical to a rep's own trailing numbers. Null until the fetch settles
  // so a loading tab can never claim "not enough data" as fact.
  const trailingCompanyBaseline = useMemo(() => {
    if (!isRep || !goalsCardsQuery.isSuccess) return null;
    const { reps: tReps } = aggregateCloseKombat(goalsCards ?? [], {
      start: trailingStart,
      end: trailingEnd,
    });
    let appts = 0,
      demos = 0,
      sold = 0,
      reloads = 0,
      revenue = 0;
    for (const r of tReps) {
      appts += r.appts;
      demos += r.pm + r.sold;
      sold += r.sold;
      reloads += r.reloads;
      revenue += r.revenue;
    }
    return {
      sold,
      reloads,
      revenue,
      sitPct: appts > 0 ? demos / appts : null,
      closePct: demos > 0 ? sold / demos : null,
    };
  }, [isRep, goalsCardsQuery.isSuccess, goalsCards, trailingStart, trailingEnd]);

  // Monday ritual (owner, 2026-09-22): a rep's FIRST Close Kombat open of a
  // new LA week lands on the Goals tab — once per week per device, stamped
  // BEFORE navigating so a storage failure can never loop (CloseKombatIntro's
  // rule). A push deep-link (?tab=goals) or any non-Stats landing stamps
  // without navigating: the rep has seen goals this week, so a later
  // Stats-first open must not yank them again. Previews never stamp or
  // navigate — View As keeps the owner's own device stamps out of this.
  const weeklyNudgeDone = useRef(false);
  useEffect(() => {
    if (weeklyNudgeDone.current) return;
    if (!isRep || isPreview || !user?.id) return;
    weeklyNudgeDone.current = true;
    const key = `ti_ck_goals_week_v1:${user.id}`;
    const thisWeek = laWeekStartISO();
    try {
      if (window.localStorage.getItem(key) === thisWeek) return;
      window.localStorage.setItem(key, thisWeek);
    } catch {
      return; // can't persist → never redirect, or every open would yank them
    }
    if (pageTab === "stats") setPageTab("goals");
    // pageTab/setPageTab are read, not reacted to — the nudge fires once when
    // the signed-in rep state first settles, and re-running on tab changes
    // would re-yank a rep who navigated away.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRep, isPreview, user?.id]);

  const cardById = useMemo(() => {
    const m = new Map<string, BlockCard>();
    for (const c of officeCards) m.set(c.monday_item_id, c);
    return m;
  }, [officeCards]);

  // Flags find the rep through EITHER credit path: the Block card's reps or
  // the report stamp (rep_mismatch's whole point is that those disagree).
  const myAttention = useMemo(() => {
    if (!isRep || !matcher.matched) return [];
    return attentionAll.filter((it) => {
      if (it.reps.some(matcher.isMe)) return true;
      const card = cardById.get(it.monday_item_id);
      return card ? volumeReps(card).some(matcher.isMe) : false;
    });
  }, [isRep, matcher, attentionAll, cardById]);

  // Per-card resolution shared with the aggregate (save linking, cancel
  // revival, excluded gate) — MY DEALS must never contradict the standings
  // sitting under it on the same screen.
  const resolution = useMemo(() => resolveCards(officeCards), [officeCards]);

  // My Deals (R-2): the rep's own cards in the range, itemized — customer,
  // date, result, dollars. Display only; `resolution` keeps every row
  // telling the same story the aggregate counts.
  const myDeals = useMemo(() => {
    if (!isRep || !matcher.matched) return [];
    const rows: MyDeal[] = [];
    for (const c of officeCards) {
      if (!c.card_date || c.card_date < range.start || c.card_date > range.end) continue;
      const mine = countReps(c).some(matcher.isMe) || volumeReps(c).some(matcher.isMe);
      if (!mine) continue;
      const res = resolution.get(c.monday_item_id);
      if (!res) continue;
      if (res.isSave) {
        rows.push({
          id: c.monday_item_id,
          name: c.lead_name,
          date: c.card_date,
          outcome: "save",
          reload: false,
          price: c.sale_price,
          counted: false,
          revived: false,
          officeAppt: false,
          saveLanded: res.consumedSave,
        });
        continue;
      }
      if (res.outcome === "unmarked") continue; // joins the list once resulted
      rows.push({
        id: c.monday_item_id,
        name: c.lead_name,
        date: c.card_date,
        outcome: res.outcome,
        reload: res.outcome === "sold" && isReload(c),
        price: res.effectivePrice,
        counted: res.counted,
        revived: res.revivedBySave,
        officeAppt: res.officeAppt,
        saveLanded: false,
      });
    }
    rows.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
    return rows;
  }, [isRep, matcher, officeCards, resolution, range.start, range.end]);
  const [dealsOpen, setDealsOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  // Staleness truth (R-5): cancels + rep splits move only when an admin runs
  // a sync — the "Live" chip is about the RANGE, not the stamps.
  const syncInfo = useQuery({
    queryKey: ["kombat_sync_info"],
    staleTime: 60_000,
    refetchInterval: 5 * 60_000,
    queryFn: () => getKombatSyncInfo(),
  });

  // Office war (R-15): SD vs OC over the range on screen, filter-independent.
  const officeRace = useMemo(() => {
    const win = { start: range.start, end: range.end };
    return OFFICE_FILTER_OPTIONS.filter((o) => o !== "All").map((o) => ({
      office: o,
      revenue: aggregateCloseKombat(
        (cardsQuery.data ?? []).filter((c) => (c.office_location ?? DEFAULT_OFFICE) === o),
        win,
      ).totals.revenue,
    }));
  }, [cardsQuery.data, range.start, range.end]);
  // Month war runs on the BOOK (owner, 2026-09-23) — summing sale_amt per
  // office equals the dashboard's own "SD Sales"/"OC Sales" tiles (the
  // per-rep split cancels out) — PLUS each office's pending-report money
  // (just-sold cards awaiting a row, 2026-09-23), so a live month's fresh
  // sales race immediately. null = an office-blind month (the Jan–Apr
  // combined books — a race would dump both lanes into one), or nothing at
  // all to race: no book rows AND no pending dollars. The old "no rows →
  // hide" alone would blank a live month whose sales are all still pending.
  const officeRaceMonth = useMemo(() => {
    if (!isMonthTab) return null;
    const monthRows = (reportQuery.data ?? []).filter((r) => r.report_month === monthStart);
    if (monthRows.length > 0 && monthRows.every((r) => r.office === null)) return null;
    const win = { start: range.start, end: range.end };
    const lanes = OFFICE_LOCATIONS.map((o) => {
      const book = aggregateReportYear(monthRows.filter((r) => r.office === o)).totals.revenue;
      const pending = aggregateCloseKombat(
        (cardsQuery.data ?? []).filter((c) => (c.office_location ?? DEFAULT_OFFICE) === o),
        win,
        { pendingReport: pendingCheck },
      ).totals.pendingRevenue;
      return {
        office: o as string,
        revenue: Math.round((book + pending) * 100) / 100,
        pending,
      };
    });
    if (monthRows.length === 0 && lanes.every((l) => l.revenue === 0)) return null;
    return lanes;
  }, [
    isMonthTab,
    reportQuery.data,
    monthStart,
    cardsQuery.data,
    range.start,
    range.end,
    pendingCheck,
  ]);

  // Today's closers (R-10): every rep with a kept sale today, any range view
  // that includes today. Celebration, not accounting — but only sales the
  // standings actually COUNT (a hidden sale on a Not Issued card must not
  // get chips before the office fixes it).
  const todaysClosers = useMemo(() => {
    if (!range.isLive) return [] as Array<[string, number]>;
    const names = new Map<string, number>();
    for (const c of officeCards) {
      if (c.card_date !== todayISO) continue;
      const res = resolution.get(c.monday_item_id);
      if (!res || res.isSave || !res.counted || res.outcome !== "sold") continue;
      for (const n of countReps(c)) names.set(n, (names.get(n) ?? 0) + 1);
    }
    return [...names.entries()].sort((a, b) => b[1] - a[1]);
  }, [officeCards, resolution, todayISO, range.isLive]);

  // KA-CHING (R-10): my kept-sale count ticking up on a live range = a sale
  // just landed on the board. Guards (review 2026-09-12): only SETTLED data
  // may write or compare the baseline — a cold load's 0→3 hydration and a
  // range flip's placeholder rows must never read as a sale landing.
  const mySales = myRow ? myRow.sold + myRow.reloads : 0;
  const kaChingRef = useRef<{ key: string; sales: number } | null>(null);
  const [heroFlash, setHeroFlash] = useState(false);
  useEffect(() => {
    if (!isRep || !range.isLive) return;
    if (!cardsQuery.isSuccess || cardsQuery.isPlaceholderData) return;
    const key = `${range.start}:${range.end}:${office}`;
    const prev = kaChingRef.current;
    kaChingRef.current = { key, sales: mySales };
    if (!prev || prev.key !== key || mySales <= prev.sales) return;
    rewardToast("KA-CHING! Sale confirmed — it's on the board. 🥊");
    setHeroFlash(true);
  }, [
    isRep,
    range.isLive,
    range.start,
    range.end,
    office,
    mySales,
    cardsQuery.isSuccess,
    cardsQuery.isPlaceholderData,
  ]);
  // Un-flash on its own timer so a tab/office flip inside the 3s window
  // can't strand the hero pulsing forever (the fire effect's cleanup used
  // to own the timer and dep churn killed it).
  useEffect(() => {
    if (!heroFlash) return;
    const t = setTimeout(() => setHeroFlash(false), 3_000);
    return () => clearTimeout(t);
  }, [heroFlash]);

  // Real rep looking at their OWN numbers — the gate for any "that's MINE"
  // celebration. During an owner's Sales Rep preview isRep is the effective
  // role and displayName IS the previewed rep's name, so without this the
  // owner's browser would cheer someone else's lead/sale; privilegeRole over
  // the REAL role (and a real rep can never carry a name override) kills that.
  const selfView =
    isRep && privilegeRole(realRole) === "sales_rep" && displayName === realDisplayName;

  // KA-CHING on a lead ISSUED to me (owner, 2026-10-06) — the in-app twin of
  // the notify-lead-issued push: the moment a fresh lead lands on my plate
  // while I have the board open, ring the cash register. Counts the "Reps"
  // column (countReps = the raw assignment, not an outcome) so it fires BEFORE
  // any sale, and mirrors the sale KA-CHING's settle guards exactly — a cold
  // load's 0→N hydration and a range/office flip's placeholder rows must never
  // read as a new lead landing. Realtime on block_cards (close-kombat-live)
  // refetches the instant the webhook mirrors the assignment.
  const myLeadsToday = useMemo(() => {
    if (!selfView || !range.isLive) return 0;
    let n = 0;
    for (const c of officeCards) {
      if (c.card_date !== todayISO) continue;
      if (countReps(c).some((r) => matcher.isMe(r))) n++;
    }
    return n;
  }, [selfView, range.isLive, officeCards, todayISO, matcher]);
  const leadKaChingRef = useRef<{ key: string; leads: number } | null>(null);
  const kachingBeepRef = useRef<ReturnType<typeof makeBeeper> | null>(null);
  useEffect(() => {
    if (!selfView || !range.isLive) return;
    if (!cardsQuery.isSuccess || cardsQuery.isPlaceholderData) return;
    const key = `${range.start}:${range.end}:${office}`;
    const prev = leadKaChingRef.current;
    leadKaChingRef.current = { key, leads: myLeadsToday };
    if (!prev || prev.key !== key || myLeadsToday <= prev.leads) return;
    // A fresh lead just got issued to me — ring the register. makeBeeper
    // self-gates on the global sound pref (OFF by default; the ArcadeFxToggle
    // on this page turns it on) and arms an unlock if the AudioContext is
    // still suspended, so a wrong note here can never break the board.
    try {
      kachingBeepRef.current ??= makeBeeper();
      const b = kachingBeepRef.current;
      // Cash-register "cha-ching": a quick lower ring, a brighter ring, then a
      // drawer-bell shimmer tail — the PiggyBank money chime, dressed up.
      b(1047, 60, 0, "triangle");
      b(1318, 70, 60, "sine");
      b(1760, 300, 140, "sine");
    } catch {
      /* audio is garnish — never let it break the board */
    }
    rewardToast("KA-CHING! New lead just landed on your plate — go close it. 🥊");
  }, [
    selfView,
    range.isLive,
    range.start,
    range.end,
    office,
    myLeadsToday,
    cardsQuery.isSuccess,
    cardsQuery.isPlaceholderData,
  ]);

  // Belt Drop — "a sale landed while you were away", once per app open.
  // VIEW-AS LANDMINE: isRep is the EFFECTIVE role, and during an owner's
  // Sales Rep preview displayName IS the picked rep's name — so the matcher
  // would happily match the previewed rep and the owner's browser would
  // celebrate (and persist a baseline for) someone else's numbers. The
  // privilegeRole(realRole) gate kills both during previews; a REAL rep can
  // never carry a name override (canUseViewAs is false for them). Do NOT
  // fold this into the KA-CHING effect above: that one is per-settle
  // in-memory keyed to the visible range; this is per-app-open persisted and
  // keyed to the LA month — they're already mutually exclusive per settle.
  const victoryEligible = selfView;
  const { fx: victoryFx, dismiss: dismissVictory } = useSaleVictory({
    userId: user?.id ?? null,
    eligible: victoryEligible,
    settled: cardsQuery.isSuccess && !cardsQuery.isPlaceholderData,
    officeCards,
    matcher,
    office,
    fetchStart,
    fetchEnd,
  });
  // ?sale_victory_demo=1 screens the ceremony from any role with canned
  // numbers and ZERO baseline reads/writes (ck_anim / piggy_demo precedent);
  // parsed post-mount because this route SSRs.
  const [victoryDemo, setVictoryDemo] = useState<VictoryFx | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("sale_victory_demo") === "1") {
      setVictoryDemo({ salesDelta: 1, dollarDelta: 12450 });
    }
  }, []);

  // --- Admin sync: pull the boards from Monday on demand ---
  const sync = useMutation({
    // Collections piggyback (owner, 2026-09-30): the same button also
    // refreshes the "<Month> Collections" mirror, ISOLATED — a collections
    // failure must never read as a Kombat sync failure, and its outcome
    // never joins the Kombat toast summary (God Mode has its own).
    mutationFn: async (scope: "active" | "all") => {
      const [blocks, col] = await Promise.allSettled([
        syncBlockCards({ data: { scope } }),
        syncCollections({ data: { scope } }),
      ]);
      if (blocks.status === "rejected") throw blocks.reason;
      return { ...blocks.value, collectionsFailed: col.status === "rejected" };
    },
    onSuccess: (res) => {
      const fetched = res.results.reduce((s, r) => s + r.fetched, 0);
      toast.success(
        `Synced ${res.results.length} board${res.results.length === 1 ? "" : "s"} · ${fetched} cards`,
      );
      if (res.skipped.length > 0) {
        toast.warning(
          `${res.skipped.length} board${res.skipped.length === 1 ? "" : "s"} skipped — see webhook logs`,
        );
      }
      const cancels = res.wcc.reports.reduce((s, r) => s + r.cancelled, 0);
      if (cancels > 0) {
        toast.info(
          `${cancels} cancelled/CTC/FTD sale${cancels === 1 ? "" : "s"} on the Sales Reports`,
        );
      }
      if (res.wcc.reps_updated > 0) {
        toast.info(
          `${res.wcc.reps_updated} card${res.wcc.reps_updated === 1 ? "" : "s"} took rep credit from the Sales Reports`,
        );
      }
      if (res.wcc.reps_cleared > 0) {
        toast.info(
          `${res.wcc.reps_cleared} stale rep stamp${res.wcc.reps_cleared === 1 ? "" : "s"} cleared`,
        );
      }
      const repsColMissing = res.wcc.reports.filter((r) => r.reps_column_missing);
      if (repsColMissing.length > 0) {
        toast.warning(
          `No "Sales Rep" column found on ${repsColMissing.map((r) => r.name).join(", ")} — rep splits from that board are frozen until it's restored`,
        );
      }
      if (res.wcc.errors.length > 0) {
        toast.warning(`Cancels pass: ${res.wcc.errors.length} report board(s) failed — see logs`);
      }
      const mirrored = res.wcc.reports.reduce((s, r) => s + (r.captured ?? 0), 0);
      if (mirrored > 0) {
        toast.info(`Book: ${mirrored} Sales Report rows mirrored`);
      }
      if (res.wcc.missing_flagged > 0) {
        toast.warning(
          `${res.wcc.missing_flagged} sold card${res.wcc.missing_flagged === 1 ? " isn't" : "s aren't"} on the Sales Reports — counting at Block price; see Needs Attention`,
        );
      }
      if (res.collectionsFailed) {
        toast.warning("Collections refresh failed — sync again from God Mode");
      }
      qc.invalidateQueries({ queryKey: ["block_cards"] });
      qc.invalidateQueries({ queryKey: ["report_sales"] });
      qc.invalidateQueries({ queryKey: ["report_collections"] });
      qc.invalidateQueries({ queryKey: ["collections_sync_info"] });
      // The freshness caption must move the moment the sync that feeds it
      // lands (review 2026-09-12).
      qc.invalidateQueries({ queryKey: ["kombat_sync_info"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Sync failed"),
  });

  // Self rows go through the conservative match ladder (R-4) — the old
  // whole-string equality died on any board-name drift.
  const isMe = matcher.isMe;
  const cartoons = useRepCartoons().data;

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header — pop-art arcade title banner (owner 2026-10-02: "missing image") */}
      <KombatHeroBanner
        {...(pageTab === "kombat"
          ? { subtitle: "IT'S ALL ABOUT THE CA$H — your points set your rate" }
          : {})}
        actions={
          <>
            {/* Sound/haptics switch — reps' easy on-switch for the Kombat FX
                (sound is off by default app-wide). Always shown. */}
            <ArcadeFxToggle />
            {isAdmin && (
              <>
                <NeonButton
                  tone="kombat-gold"
                  disabled={sync.isPending}
                  onClick={() => sync.mutate("active")}
                  title="Re-pull this week's two active Block boards"
                >
                  <RefreshCw className={`w-4 h-4 ${sync.isPending ? "animate-spin" : ""}`} />
                  Sync from Monday
                </NeonButton>
                <NeonButton
                  tone="kombat-red"
                  disabled={sync.isPending}
                  onClick={() => sync.mutate("all")}
                  title="Backfill every SD/OC Block board Monday still lists"
                >
                  Full history
                </NeonButton>
              </>
            )}
            {/* The Year tab is company-wide by design (the Shark Tank YTD is
                combined and the Jan–Apr books carry no office) — showing the
                pills there would promise a filter that doesn't apply. The Plan
                tab is the rep's own jobs regardless of office, same rule. */}
            {/* Kombat Month is company-wide (SD + OC, one contest) — no pills. */}
            {!(pageTab === "stats" && isYearTab) && pageTab !== "plan" && pageTab !== "kombat" && (
              <OfficeFilterToggle />
            )}
          </>
        }
      />

      {/* Page tabs (owner, 2026-09-17): Money/Goals are personal, Stats/Learn
          are visible to anyone who reaches this route. */}
      <Tabs value={pageTab} onValueChange={(v) => setPageTab(v as CloseKombatPageTab)}>
        <div className="-mx-4 px-4 sm:mx-0 sm:px-0 overflow-x-auto scrollbar-hide">
          {/* Day order (owner ask 2026-12-18, "Apple-simple"): the daily
              driver first, then the scoreboard, then the rep's personal
              Plan/Goals/Money, then the contest, then the occasional two. */}
          <TabsList className="flex w-max min-w-full flex-nowrap whitespace-nowrap bg-surface border border-border p-1 h-auto">
            {/* Leads/Dispo (owner, 2026-10-05): one tab — reps get their daily
                driver (today's appointments + the one-tap Dispo buttons); the
                office additionally gets the write-back cockpit below. The badge
                (needs-review count) is admin-only. */}
            {(isRep || isAdmin) && (
              <KombatTab value="leads">
                {isAdmin ? "Leads/Dispo" : "Leads"}
                {isAdmin && pendingOoh > 0 && (
                  <span className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-kombat-red px-1.5 text-[10px] font-display text-white">
                    {pendingOoh}
                  </span>
                )}
              </KombatTab>
            )}
            <KombatTab value="stats">Stats</KombatTab>
            {isRep && (
              <KombatTab value="plan">
                Plan
                <PlanTabBadge displayName={displayName} />
              </KombatTab>
            )}
            {isRep && <KombatTab value="goals">Goals</KombatTab>}
            {isRep && <KombatTab value="money">Money</KombatTab>}
            {/* Kombat Month (owner, 2026-10-02) — self-retires for reps once
                the contest finalizes; a new contest month revives it. */}
            {showKombatTab && <KombatTab value="kombat">Kombat</KombatTab>}
            {/* Respawn (owner, 2026-10-03): shift-off requests. Reps request;
                Tyler/Shai/Jorge (admin tier) get the approval queue. Visible
                to both, so it stays ungated. */}
            <KombatTab value="respawn">Time Off</KombatTab>
            <KombatTab value="learn">Learn</KombatTab>
          </TabsList>
        </div>

        <TabsContent value="stats" className="mt-4 space-y-4 md:space-y-6">
          {/* Range tabs: Day / Week / Month / Year, plus each range's own controls */}
          <div
            data-tour="kombat-range"
            className="flex items-center gap-1.5 overflow-x-auto scrollbar-hide"
          >
            {(
              [
                { id: "day", label: "Day" },
                { id: "week", label: "Week" },
                { id: "month", label: "Month" },
                { id: "year", label: "Year" },
              ] as Array<{ id: RangeTab; label: string }>
            ).map((p) => (
              <ArcadePill
                key={p.id}
                tone="kombat-gold"
                active={tab === p.id}
                onClick={() => setTab(p.id)}
              >
                {p.label}
              </ArcadePill>
            ))}

            <span className="mx-1 h-5 w-px bg-border shrink-0" aria-hidden />

            {tab === "day" && (
              <>
                {(
                  [
                    { id: "today", label: "Today" },
                    { id: "yesterday", label: "Yesterday" },
                  ] as Array<{ id: DayPreset; label: string }>
                ).map((p) => (
                  <ArcadePill
                    key={p.id}
                    tone="kombat-gold"
                    size="sm"
                    active={dayPreset === p.id}
                    onClick={() => setDayPreset(p.id)}
                  >
                    {p.label}
                  </ArcadePill>
                ))}
              </>
            )}

            {tab === "week" && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => week.shiftWeek(-1)}
                  title="Previous week"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <RangeChip>{range.label}</RangeChip>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => week.shiftWeek(1)}
                  title="Next week"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
                {!week.isCurrentWeek && (
                  <Button size="sm" variant="ghost" onClick={() => week.goToWeek()}>
                    Jump to current week
                  </Button>
                )}
              </>
            )}

            {tab === "month" && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => shiftMonth(-1)}
                  title="Previous month"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <RangeChip>{range.label}</RangeChip>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => shiftMonth(1)}
                  title="Next month"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
                {!isCurrentMonth && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setMonthStart(laMonthStartISO())}
                  >
                    Jump to current month
                  </Button>
                )}
              </>
            )}

            {tab === "year" && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setYear((y) => y - 1)}
                  title="Previous year"
                >
                  <ChevronLeft className="w-4 h-4" />
                </Button>
                <RangeChip>{range.label}</RangeChip>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setYear((y) => y + 1)}
                  title="Next year"
                >
                  <ChevronRight className="w-4 h-4" />
                </Button>
                {!isCurrentYear && (
                  <Button size="sm" variant="ghost" onClick={() => setYear(currentYear)}>
                    Jump to current year
                  </Button>
                )}
              </>
            )}

            <span className="ml-2 text-[10px] text-muted-foreground font-mono whitespace-nowrap">
              {range.sub}
            </span>
          </div>

          {/* Rep-first ordering (R-1): the closer's own range leads their one
          screen; the company tile wall moves below the standings for them.
          Admins keep the office pulse on top. On Year the hero reads the
          Shark Tank book instead of the card engine. */}
          {isRep && !isYearTab && (
            <RepHero
              row={myRow}
              rank={myIdx}
              repCount={displayReps.length}
              ahead={ahead}
              rangeLabel={range.label}
              matched={matcher.matched}
              hasNames={allBoardNames.length > 0}
              flash={heroFlash}
              dim={cardsQuery.isPlaceholderData || bookPending}
            />
          )}
          {isRep && isYearTab && (
            <YearHero
              row={myYearIdx >= 0 ? displayYearAgg.reps[myYearIdx] : null}
              rank={myYearIdx}
              repCount={displayYearAgg.reps.length}
              ahead={myYearIdx > 0 ? displayYearAgg.reps[myYearIdx - 1] : null}
              rangeLabel={range.label}
              matched={yearMatcher.matched}
              hasNames={(reportQuery.data ?? []).length > 0}
              dim={reportQuery.isPlaceholderData}
            />
          )}

          {/* Belt Drop ceremony — real detection (reps) or forced demo (any role) */}
          {(victoryFx || victoryDemo) && (
            <SaleVictoryOverlay
              fx={(victoryFx ?? victoryDemo)!}
              onDone={() => {
                dismissVictory();
                setVictoryDemo(null);
              }}
            />
          )}

          {/* Card-hygiene flags describe the Block boards — on Year the
          standings read the Sales Report book, so the flags would point at
          numbers this tab doesn't use. */}
          {isRep && !isYearTab && myAttention.length > 0 && (
            <ArcadePanel
              faction="kombat"
              title={`Your cards need office attention · ${myAttention.length}`}
              action={
                <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                  The office fixes these, then syncs
                </span>
              }
            >
              {/* Read-only by design: the rep can't fix Monday, but they're the
              most motivated auditor of their own money — a blank price means
              THEIR sale counts $0 until the office moves (R-3). */}
              <ul className="space-y-2">
                {myAttention.slice(0, ATTENTION_CAP).map((it) => (
                  <AttentionRow key={it.monday_item_id} it={it} />
                ))}
              </ul>
              <p className="mt-2 text-[10px] text-muted-foreground">
                These can shift your numbers — a blank price counts as $0, an unlinked save counts
                nowhere, and a sale missing from the Sales Report counts at its Block price only
                until the office adds the row and syncs — then the book&apos;s number takes over.
              </p>
            </ArcadePanel>
          )}

          {isRep && !isYearTab && myDeals.length > 0 && (
            <ArcadePanel
              faction="kombat"
              title={`My Deals · ${range.label}`}
              action={
                <button
                  onClick={() => setDealsOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-[10px] font-display uppercase tracking-widest text-kombat-gold min-h-11 px-2"
                >
                  {dealsOpen ? "Hide" : `Show ${myDeals.length}`}
                  {dealsOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              }
            >
              {dealsOpen ? (
                <ul className="space-y-2">
                  {myDeals.slice(0, 60).map((d) => (
                    <MyDealRow key={d.id} d={d} />
                  ))}
                  {myDeals.length > 60 && (
                    <li className="text-[10px] text-muted-foreground">
                      Showing the latest 60 of {myDeals.length}.
                    </li>
                  )}
                </ul>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Every one of your cards in this range — customer, result, and the dollars — so
                  &quot;which cancel took the money&quot; is never a mystery.
                </p>
              )}
            </ArcadePanel>
          )}

          {todaysClosers.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide">
              <span className="shrink-0 text-[10px] font-display uppercase tracking-widest text-kombat-gold">
                🎉 Today&apos;s closers
              </span>
              {todaysClosers.map(([name, n]) => (
                <span
                  key={name}
                  className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-kombat-gold/40 bg-kombat-gold/5 px-3 py-1 text-[10px] font-display uppercase tracking-widest"
                >
                  {name}
                  <span className="text-kombat-gold tabular-nums">{n} sold</span>
                </span>
              ))}
            </div>
          )}

          {/* Company totals — computed from cards, never from summed rep rows.
          Appts = resulted cards only (owner, 2026-07-30 — unresulted cards
          don't count anywhere), so No Show + No Demo + Reset + PM + Sold
          always equals Appts. Cancels sit inside PM and Reloads sit outside
          Appts entirely, so neither belongs in that sum. Result order follows
          the board's own funnel (owner, 2026-07-30). While a new range's
          fetch is in flight the previous range's real numbers stay up
          (placeholderData) but dimmed — the Year fetch pages ~15 months of
          cards and can take seconds, and full-brightness stale numbers under
          a new label read as the new range's truth. */}
          {!isRep && !isYearTab && (
            <CompanyTiles
              totals={displayTotals}
              dim={cardsQuery.isPlaceholderData || bookPending}
            />
          )}
          {!isRep && isYearTab && (
            <YearTiles totals={displayYearAgg.totals} dim={reportQuery.isPlaceholderData} />
          )}

          {!isYearTab && attention.length > 0 && (
            <ArcadePanel
              faction="kombat"
              title={`Needs Attention · ${attention.length}`}
              action={
                <span className="text-[10px] font-display uppercase tracking-widest text-warning">
                  Fix on Monday, then sync
                </span>
              }
            >
              {/* Capped so a backfilled past month can't bury the standings —
              items are sorted worst-first, so the cut only hides the tail. */}
              <ul className="space-y-2">
                {(showAllAttention ? attention : attention.slice(0, ATTENTION_CAP)).map((it) => (
                  <AttentionRow key={it.monday_item_id} it={it} />
                ))}
              </ul>
              {attention.length > ATTENTION_CAP && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2"
                  onClick={() => setShowAllAttention((v) => !v)}
                >
                  {showAllAttention
                    ? "Show fewer"
                    : `Show all ${attention.length} (${attention.length - ATTENTION_CAP} more)`}
                </Button>
              )}
            </ArcadePanel>
          )}

          {isYearTab ? (
            /* The Year standings ARE the Shark Tank book (owner, 2026-09-23):
            Sale Amt split by the report's Sales Rep column, cancels already
            zeroed at the source, Reload/Upsell rows counting. Rank / Sales /
            Volume only — appointment results live on the Block boards, which
            don't cover the whole year. */
            <div data-tour="kombat-standings">
              <ArcadePanel
                faction="kombat"
                title={`Kombat Standings · ${range.label}`}
                action={
                  reportQuery.isPlaceholderData ? (
                    <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground animate-pulse">
                      Counting…
                    </span>
                  ) : range.isLive ? (
                    <span className="text-[10px] font-display uppercase tracking-widest text-victory">
                      Live
                    </span>
                  ) : undefined
                }
              >
                <p className="mb-3 text-[10px] text-muted-foreground">
                  Mirrors the office&apos;s Shark Tank YTD — straight from the monthly Sales Report
                  boards · updates when the office syncs
                  {syncInfo.data ? ` — last sync ${relTime(syncInfo.data.lastSyncedAt)}` : ""}.
                  {yearPending && yearPending.totals.pendingDeals > 0
                    ? ` Includes ${fmtMoney(yearPending.totals.pendingRevenue)} from ${yearPending.totals.pendingDeals} just-sold ${yearPending.totals.pendingDeals === 1 ? "deal" : "deals"} not on the Sales Report yet — each swaps to the book's number when its row lands.`
                    : ""}
                </p>
                {reportQuery.isLoading ? (
                  <p className="text-sm text-muted-foreground">Loading the year book…</p>
                ) : reportQuery.isError ? (
                  <p className="text-sm text-destructive">
                    Couldn&apos;t load the Sales Report rows — try again in a minute.
                  </p>
                ) : displayYearAgg.reps.length === 0 ? (
                  <div className="text-sm text-muted-foreground space-y-1">
                    <p>No Sales Report rows for {range.label} yet.</p>
                    {isAdmin && (
                      <p className="text-xs">
                        Hit <span className="text-foreground">Full history</span> to pull every
                        month&apos;s Sales Report board.
                      </p>
                    )}
                  </div>
                ) : (
                  <YearStandings
                    agg={displayYearAgg}
                    dim={reportQuery.isPlaceholderData}
                    isMe={yearMatcher.isMe}
                  />
                )}
              </ArcadePanel>
            </div>
          ) : (
            <div data-tour="kombat-standings">
              <ArcadePanel
                faction="kombat"
                title={`Kombat Standings · ${range.label}`}
                action={
                  cardsQuery.isPlaceholderData || bookPending ? (
                    <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground animate-pulse">
                      Counting…
                    </span>
                  ) : range.isLive ? (
                    <span className="text-[10px] font-display uppercase tracking-widest text-victory">
                      Live
                    </span>
                  ) : undefined
                }
              >
                {/* Stamp freshness (R-5): the Live chip is about the RANGE — cancels
            and report splits only move when the office runs a sync. On Month
            the MONEY is the book, so the caption must not claim it's live. */}
                {isMonthTab ? (
                  <p className="mb-3 text-[10px] text-muted-foreground">
                    Funnel results land live from the boards · money mirrors the monthly Sales
                    Report book — the Shark Tank number — and moves when the office syncs
                    {syncInfo.data ? ` — last sync ${relTime(syncInfo.data.lastSyncedAt)}` : ""}.
                    {totals.pendingDeals > 0
                      ? ` Includes ${fmtMoney(totals.pendingRevenue)} from ${totals.pendingDeals} just-sold ${totals.pendingDeals === 1 ? "deal" : "deals"} not on the Sales Report yet — each swaps to the book's number when its row lands.`
                      : ""}
                    {monthBook?.officeBlind
                      ? " This month's book doesn't record offices — money shows both offices combined."
                      : ""}
                    {reportQuery.isSuccess && !reportQuery.isPlaceholderData && !monthBook?.hasRows
                      ? totals.pendingDeals > 0
                        ? ` No Sales Report rows for ${range.label} yet — money shows the Block boards' live dollars until the office syncs the book.`
                        : ` No Sales Report rows for ${range.label} yet — money shows $0 until the office syncs the book.`
                      : ""}
                  </p>
                ) : (
                  <p className="mb-3 text-[10px] text-muted-foreground">
                    Results land live from the boards · cancels &amp; rep splits update when the
                    office syncs
                    {syncInfo.data ? ` — last sync ${relTime(syncInfo.data.lastSyncedAt)}` : ""}.
                  </p>
                )}
                {cardsQuery.isLoading || (isMonthTab && reportQuery.isLoading) ? (
                  <p className="text-sm text-muted-foreground">Loading the bracket…</p>
                ) : isMonthTab && reportQuery.isError ? (
                  <p className="text-sm text-destructive">
                    Couldn&apos;t load the Sales Report rows — try again in a minute.
                  </p>
                ) : displayReps.length === 0 ? (
                  <div className="text-sm text-muted-foreground space-y-1">
                    <p>No Block cards with reps in this range yet.</p>
                    {isAdmin && (
                      <p className="text-xs">
                        Hit <span className="text-foreground">Sync from Monday</span> to pull the
                        active boards, or <span className="text-foreground">Full history</span> to
                        backfill past weeks.
                      </p>
                    )}
                  </div>
                ) : (
                  <div
                    className={cn(
                      "transition-opacity",
                      (cardsQuery.isPlaceholderData || bookPending) && "opacity-50",
                    )}
                  >
                    {/* Desktop table (Monday's column language) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-[10px] font-display uppercase tracking-widest text-muted-foreground border-b border-border">
                            <th className="text-left py-2 pr-2 font-normal">#</th>
                            <th className="text-left py-2 pr-2 font-normal">Rep</th>
                            <th className="text-right py-2 px-2 font-normal">Appts</th>
                            <th className="text-right py-2 px-2 font-normal">No Show</th>
                            <th className="text-right py-2 px-2 font-normal">No Demo</th>
                            <th className="text-right py-2 px-2 font-normal">OL</th>
                            <th className="text-right py-2 px-2 font-normal">Reset</th>
                            <th className="text-right py-2 px-2 font-normal">PM</th>
                            <th className="text-right py-2 px-2 font-normal">Sold</th>
                            <th className="text-right py-2 px-2 font-normal">Reload</th>
                            <th className="text-right py-2 px-2 font-normal">Cancels</th>
                            <th className="text-right py-2 px-2 font-normal border-l border-border/60">
                              Sit %
                            </th>
                            <th className="text-right py-2 px-2 font-normal">NS %</th>
                            <th className="text-right py-2 px-2 font-normal">ND %</th>
                            <th className="text-right py-2 px-2 font-normal">OL %</th>
                            <th className="text-right py-2 px-2 font-normal">Reset %</th>
                            <th className="text-right py-2 px-2 font-normal">PM %</th>
                            <th className="text-right py-2 px-2 font-normal">Close %</th>
                            <th className="text-right py-2 px-2 font-normal">Reload %</th>
                            <th className="text-right py-2 px-2 font-normal">Cancel %</th>
                            <th className="text-right py-2 px-2 font-normal">Leads / Sale</th>
                            <th
                              className="text-right py-2 pl-2 font-normal"
                              title={
                                isMonthTab
                                  ? "Sale Amt from the monthly Sales Report, split by its Sales Rep column — the Shark Tank number"
                                  : "Sale volume over the range on screen — Today shows today's money only"
                              }
                            >
                              Volume
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayReps.map((r, i) => (
                            <tr
                              key={r.rep}
                              className={`border-b border-border/40 transition-colors duration-200 hover:bg-surface-elevated ${
                                isMe(r.rep)
                                  ? "bg-kombat-gold/5 ring-1 ring-inset ring-kombat-gold/30"
                                  : ""
                              }`}
                            >
                              <td className="py-2.5 pr-2 text-muted-foreground tabular-nums">
                                {i === 0 && r.revenue > 0 ? (
                                  <Crown
                                    className="w-4 h-4 text-kombat-gold inline"
                                    aria-label="Champion"
                                  />
                                ) : (
                                  i + 1
                                )}
                              </td>
                              <td className="py-2.5 pr-2 font-medium">
                                <span className="flex items-center gap-2">
                                  <RepAvatar
                                    name={r.rep}
                                    cartoon={cartoonFor(cartoons, r.rep)}
                                    className="h-7 w-7"
                                    textClassName="text-[10px]"
                                    ring={isMe(r.rep)}
                                  />
                                  <span className="min-w-0 truncate">
                                    {r.rep}
                                    {isMe(r.rep) && <YouTag />}
                                    <FlawlessBadge r={r} />
                                  </span>
                                </span>
                              </td>
                              <td className={cn(kbCell, metricText(r.appts, "text-foreground"))}>
                                {fmtCount(r.appts)}
                              </td>
                              <td className={cn(kbCell, metricText(r.noShow, "text-destructive"))}>
                                {fmtCount(r.noShow)}
                              </td>
                              <td className={cn(kbCell, metricText(r.noDemo, "text-destructive"))}>
                                {fmtCount(r.noDemo)}
                              </td>
                              <td className={cn(kbCell, metricText(r.ol, "text-warning"))}>
                                {fmtCount(r.ol)}
                              </td>
                              <td className={cn(kbCell, metricText(r.reset, "text-accent"))}>
                                {fmtCount(r.reset)}
                              </td>
                              <td className={cn(kbCell, metricText(r.pm, "text-warning"))}>
                                {fmtCount(r.pm)}
                              </td>
                              <td
                                className={cn(
                                  kbCell,
                                  "font-medium",
                                  metricText(r.sold, "text-kombat-gold"),
                                )}
                              >
                                {fmtCount(r.sold)}
                              </td>
                              <td className={cn(kbCell, metricText(r.reloads, "text-kombat-gold"))}>
                                {fmtCount(r.reloads)}
                              </td>
                              <td className={cn(kbCell, metricText(r.cancels, "text-destructive"))}>
                                {fmtCount(r.cancels)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs border-l border-border/60">
                                {fmtPct(r.sitPct)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs text-destructive">
                                {fmtPct(r.noShowPct)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs text-destructive">
                                {fmtPct(r.noDemoPct)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs text-warning">
                                {fmtPct(r.olPct)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs text-accent">
                                {fmtPct(r.resetPct)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs text-warning">
                                {fmtPct(r.pmPct)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                                {fmtPct(r.closePct)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs text-victory">
                                {fmtPct(r.reloadPct)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs text-destructive">
                                {fmtPct(r.cancelPct)}
                              </td>
                              <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                                {fmtRatio(r.leadsToSale)}
                              </td>
                              <td
                                className={cn(
                                  "py-2.5 pl-2 text-right tabular-nums",
                                  metricText(r.revenue, "text-kombat-gold"),
                                )}
                              >
                                {fmtMoney(r.revenue)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-neon/40 text-foreground">
                            <td className="py-2.5 pr-2" />
                            <td className="py-2.5 pr-2 font-display text-[10px] uppercase tracking-widest">
                              All cards
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {fmtCount(totals.appts)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {fmtCount(totals.noShow)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {fmtCount(totals.noDemo)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {fmtCount(totals.ol)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {fmtCount(totals.reset)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {fmtCount(totals.pm)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {fmtCount(totals.sold)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {fmtCount(totals.reloads)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums">
                              {fmtCount(totals.cancels)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs border-l border-border/60">
                              {fmtPct(totals.sitPct)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                              {fmtPct(totals.noShowPct)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                              {fmtPct(totals.noDemoPct)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                              {fmtPct(totals.olPct)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                              {fmtPct(totals.resetPct)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                              {fmtPct(totals.pmPct)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                              {fmtPct(totals.closePct)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                              {fmtPct(totals.reloadPct)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                              {fmtPct(totals.cancelPct)}
                            </td>
                            <td className="py-2.5 px-2 text-right tabular-nums font-display text-xs">
                              {fmtRatio(totals.leadsToSale)}
                            </td>
                            <td className="py-2.5 pl-2 text-right tabular-nums">
                              {fmtMoney(displayTotals.revenue)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>

                    {/* Mobile cards — same precomputed rows */}
                    <MobileCardList>
                      {displayReps.map((r, i) => (
                        <MobileCard
                          key={r.rep}
                          className={
                            isMe(r.rep) ? "border-kombat-gold/40 bg-kombat-gold/5" : undefined
                          }
                        >
                          <MobileCardHeader
                            left={
                              <span className="flex items-center gap-1.5">
                                {i === 0 && r.revenue > 0 ? (
                                  <Crown className="w-3.5 h-3.5 text-kombat-gold shrink-0" />
                                ) : (
                                  <span className="text-muted-foreground tabular-nums">
                                    {i + 1}.
                                  </span>
                                )}
                                <RepAvatar
                                  name={r.rep}
                                  cartoon={cartoonFor(cartoons, r.rep)}
                                  className="h-6 w-6"
                                  textClassName="text-[9px]"
                                  ring={isMe(r.rep)}
                                />
                                {r.rep}
                                {isMe(r.rep) && <YouTag />}
                                <FlawlessBadge r={r} />
                              </span>
                            }
                            right={
                              <span className={metricText(r.revenue, "text-kombat-gold")}>
                                {fmtMoney(r.revenue)}
                              </span>
                            }
                          />
                          <MobileStatBlock s={r} />
                        </MobileCard>
                      ))}
                      <MobileCard className="border-neon/40">
                        <MobileCardHeader
                          left={
                            <span className="font-display text-[10px] uppercase tracking-widest">
                              All cards
                            </span>
                          }
                          right={
                            <span className="text-victory">{fmtMoney(displayTotals.revenue)}</span>
                          }
                        />
                        <MobileStatBlock s={totals} />
                      </MobileCard>
                    </MobileCardList>
                  </div>
                )}
              </ArcadePanel>
            </div>
          )}

          {/* Office war (R-15): SD vs OC over the range on screen. Ignores the
          office filter on purpose — a race needs both lanes. Hidden on Year
          (the book can't lane Jan–Apr — no office recorded) and on a Month
          whose book is missing or office-blind, for the same reason. On
          Month the lanes are the BOOK's sums — the dashboard's own SD/OC
          Sales tiles. */}
          {!isYearTab && !(isMonthTab && officeRaceMonth === null) && (
            <ArcadePanel
              faction="kombat"
              title={`Office War · ${range.label}`}
              action={
                (isMonthTab ? bookPending : cardsQuery.isPlaceholderData) ? (
                  <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground animate-pulse">
                    Counting…
                  </span>
                ) : undefined
              }
            >
              {isMonthTab && (
                <p className="mb-2 text-[10px] text-muted-foreground">
                  From the monthly Sales Report book
                  {officeRaceMonth?.some((l) => l.pending > 0)
                    ? ", plus just-sold cards awaiting a report row."
                    : "."}
                </p>
              )}
              <div
                className={cn(
                  "space-y-3 transition-opacity",
                  (isMonthTab ? bookPending : cardsQuery.isPlaceholderData) && "opacity-50",
                )}
              >
                {(() => {
                  const race = isMonthTab && officeRaceMonth ? officeRaceMonth : officeRace;
                  const max = Math.max(1, ...race.map((o) => o.revenue));
                  const top = Math.max(...race.map((o) => o.revenue));
                  return race.map((o) => {
                    const leads = o.revenue === top && o.revenue > 0;
                    return (
                      <div key={o.office} className="min-w-0">
                        <div className="flex items-baseline justify-between gap-2 text-[10px] font-display uppercase tracking-widest">
                          <span className={leads ? "text-kombat-gold" : "text-muted-foreground"}>
                            {o.office}
                            {leads ? " 👑" : ""}
                          </span>
                          <span
                            className={cn(
                              "tabular-nums",
                              leads ? "text-kombat-gold" : "text-muted-foreground",
                            )}
                          >
                            {fmtMoney(o.revenue)}
                          </span>
                        </div>
                        <div className="mt-1 h-2 rounded-full bg-surface-elevated overflow-hidden">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{
                              width: `${Math.round((o.revenue / max) * 100)}%`,
                              background: leads ? "var(--kombat-gold)" : "var(--kombat-red)",
                              boxShadow: leads ? "0 0 10px var(--kombat-gold)" : undefined,
                            }}
                          />
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </ArcadePanel>
          )}

          {/* Reps still get the company pulse — just after their own story. */}
          {isRep && (
            <div>
              <div className="mb-2 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                Company · {range.label}
              </div>
              {isYearTab ? (
                <YearTiles totals={displayYearAgg.totals} dim={reportQuery.isPlaceholderData} />
              ) : (
                <CompanyTiles
                  totals={displayTotals}
                  dim={cardsQuery.isPlaceholderData || bookPending}
                />
              )}
            </div>
          )}

          {/* The old ~600-word 10px legend paragraph carried pay-critical rules
          as one unreadable wall (rep audit R-7) — the same content lives in
          the structured glossary sheet now, phone-usable. */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button
              data-tour="kombat-legend"
              onClick={() => setGlossaryOpen(true)}
              className="inline-flex items-center gap-1.5 min-h-11 px-3 rounded-md border border-kombat-gold/40 text-[10px] font-display uppercase tracking-widest text-kombat-gold hover:bg-surface-elevated"
            >
              <CircleHelp className="w-3.5 h-3.5" /> What the columns mean
            </button>
            <span className="text-[10px] text-muted-foreground">
              Columns mirror the Monday.com Block boards · one result per card · ranked by volume in
              every range.
            </span>
          </div>
          <GlossarySheet
            open={glossaryOpen}
            onOpenChange={setGlossaryOpen}
            sections={KOMBAT_GLOSSARY}
            title="What the columns mean"
            accentClass="text-kombat-gold"
          />
        </TabsContent>

        {isRep && (
          <TabsContent value="plan" className="mt-4">
            <CloseKombatPlanTab
              userId={user?.id ?? null}
              displayName={displayName}
              isPreview={isPreview}
            />
          </TabsContent>
        )}

        <TabsContent value="kombat" className="mt-4">
          <KombatMonthTab
            userId={user?.id ?? null}
            displayName={displayName}
            isAdmin={isAdmin}
            isPreview={isPreview}
            onTakeActivityTest={isRep ? takeActivityTest : undefined}
          />
        </TabsContent>

        {isRep && (
          <TabsContent value="money" className="mt-4">
            <CloseKombatMoneyTab
              repId={user?.id}
              matchedRepName={matcher.matched}
              deals={myDeals}
              rangeLabel={range.label}
              rangeStart={range.start}
              rangeEnd={range.end}
            />
          </TabsContent>
        )}

        {isRep && (
          <TabsContent value="goals" className="mt-4 space-y-4">
            <CloseKombatGoalsTab
              userId={user?.id}
              weekLabel={formatWeekRange(goalsWeek.weekStart, goalsWeek.weekEnd)}
              weekStatus={
                goalsCardsQuery.isError ? "error" : goalsCardsQuery.isSuccess ? "ready" : "loading"
              }
              weekRow={weekRow}
              trailingRow={trailingRow}
              trailingCompanyBaseline={trailingCompanyBaseline}
              isPreview={isPreview}
              previewName={isPreview ? displayName : null}
              leverFlash={leverFlash}
            />
            <ActivityTestPanel
              userId={user?.id}
              displayName={displayName}
              isPreview={isPreview}
              onLeverPulse={pulseLever}
              openSignal={activityTestSignal}
            />
          </TabsContent>
        )}

        <TabsContent value="respawn" className="mt-4">
          <CloseKombatRespawnTab
            userId={user?.id ?? null}
            isRep={isRep}
            isAdmin={isAdmin}
            displayName={displayName}
            isPreview={isPreview}
          />
        </TabsContent>

        {/* Leads/Dispo: the rep's leads (reps) + the office write-back cockpit
            (admins) in one tab. A user who is both (owner previewing a rep via
            View As) sees their leads first, then the cockpit — the Reps/Office
            headers show only then, so a single-section view stays uncluttered. */}
        <TabsContent value="leads" className="mt-4 space-y-4 md:space-y-6">
          {/* Sale + lead alerts (R-11), on the rep's HOME tab so nobody
              misses the switch (owner ask 2026-12-18 — it used to sit at the
              bottom of Stats). One device subscription feeds every notify-*
              function: lead-issued and sale KA-CHINGs both. */}
          {isRep && (
            <PushAlertsCard
              title="Sale & lead alerts"
              description="Get a KA-CHING on this phone the moment a lead is issued to you — and again when one of your sales hits the board."
            />
          )}
          {isRep && (
            <div className="space-y-3">
              {isAdmin && (
                <div className="flex flex-wrap items-baseline gap-x-2 border-b border-border/40 pb-1.5">
                  <span className="font-display text-base uppercase tracking-widest text-neon">
                    Reps
                  </span>
                  <span className="text-xs text-muted-foreground">
                    what the field sees &amp; submits
                  </span>
                </div>
              )}
              <MyLeads displayName={displayName} />
            </div>
          )}
          {isAdmin && (
            <div className="space-y-3">
              {isRep && (
                <div className="flex flex-wrap items-baseline gap-x-2 border-b border-border/40 pb-1.5">
                  <span className="font-display text-base uppercase tracking-widest text-kombat-gold">
                    Office
                  </span>
                  <span className="text-xs text-muted-foreground">
                    review &amp; what didn't make it into Monday
                  </span>
                </div>
              )}
              <CloseKombatOohTab />
            </div>
          )}
        </TabsContent>

        <TabsContent value="learn" className="mt-4">
          <CloseKombatLearnTab userId={user?.id ?? null} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function KombatTab({ value, children }: { value: string; children: React.ReactNode }) {
  return (
    <TabsTrigger
      value={value}
      data-tour={`kombat-tab-${value}`}
      className="font-display text-[10px] uppercase tracking-widest data-[state=active]:bg-[color-mix(in_oklab,var(--kombat-gold)_15%,transparent)] data-[state=active]:text-kombat-gold data-[state=active]:shadow-[0_0_18px_-4px_var(--kombat-gold)] py-2.5 px-4"
    >
      {children}
    </TabsTrigger>
  );
}

/** The Monday column language + every pay rule, structured (was the legend
 *  paragraph). Definitions mirror close-kombat.ts — if a rule changes there,
 *  change it here. */
const KOMBAT_GLOSSARY: GlossarySections = [
  {
    heading: "The columns",
    terms: [
      [
        "Appts",
        "Resulted lead cards only — a card with nothing marked yet doesn't count anywhere. No Show + No Demo + OL + Reset + PM + Sold always adds up to Appts.",
      ],
      ["No Show", "The lead wasn't there — half of the board's BO split."],
      ["No Demo", "The appointment happened but no demo ran — the other half of BO."],
      [
        "OL",
        "One-leg: the lead ran but didn't get demoed (one decision-maker). A result of its own, never a demo.",
      ],
      ["Reset", "Rescheduled to run again."],
      [
        "PM",
        "A demo that didn't end in a kept sale — includes FTDs (financial turn-downs) and cancelled sales: the demo ran, the money didn't.",
      ],
      ["Sold", "A kept sale from an issued lead."],
      [
        "Reload",
        "A re-sale to an existing customer — its own channel. The money counts in Volume/Revenue, but it's not an Appt: no lead was issued, so it stays out of every lead rate.",
      ],
      [
        "Cancels",
        "A written sale later marked Cancelled/CTC on the monthly Sales Report. The money comes back out, but you still sat that demo — it counts as a PM and the sit stands.",
      ],
    ],
  },
  {
    heading: "The rates",
    terms: [
      ["Sit %", "(PM + Sold) ÷ Appts."],
      ["Close %", "Sold ÷ (PM + Sold) — lead demos only, reloads excluded."],
      ["PM %", "PM ÷ Appts — the share of resulted leads that sat but didn't keep the sale."],
      ["Cancel %", "Cancels ÷ (Sold + Cancels) — the share of written sales that died."],
      ["Reload %", "Reload ÷ (Sold + Reload) — the share of all sales that were reloads."],
      ["Leads/Sale", "Appts ÷ Sold, shown as a number (4.5), not a percentage."],
      ["—", 'An empty denominator. "No sales yet" and "0%" are different claims.'],
    ],
  },
  {
    heading: "The money",
    terms: [
      [
        "Volume",
        "Sale dollars over the RANGE ON SCREEN — Today shows today's money only, the Week tab that week's. On the Month and Year tabs, Volume is the monthly Sales Report book's number instead — see The official book.",
      ],
      [
        "Splits",
        "Shared cards: every rep gets full result credit, the volume splits evenly. When the monthly Sales Report's rep pair disagrees with the Block card, the money follows the report (results stay with the card).",
      ],
      [
        "Blank $",
        "A blank Sale Price counts as $0, full stop — nothing is ever guessed in. It shows as a Blank Price flag until the office fixes the board.",
      ],
      [
        "Stamps",
        "Cancels and report splits move only when the office runs a sync — results land live, those don't. The line above the standings says when the stamps last moved.",
      ],
    ],
  },
  {
    heading: "The official book (Month & Year)",
    terms: [
      [
        "Source",
        "The Month and Year tabs' MONEY mirrors the monthly Sales Report boards — the same math as the office's Shark Tank dashboards: Sale Amt split evenly across the report's Sales Rep column, counted in the board's month. A just-sold card the book doesn't carry yet counts at its Block-board Sale Price until its report row lands. The Month tab's funnel counts (Appts through Close %) still come live from the Block boards.",
      ],
      [
        "Cancels",
        "Already netted — the office zeroes a cancelled sale's amount on the report and moves it to Cancel Amt, so nothing is re-subtracted here.",
      ],
      [
        "Reloads & upsells",
        "Count toward book volume — the report records every dollar written for the rep.",
      ],
      [
        "Offices",
        "The Year tab is company-wide (the Jan–Apr 2026 books carry no office and the YTD is combined). The Month tab's money follows the office pills once the books are office-prefixed (May 2026 on); an earlier month shows combined money whatever the pill says.",
      ],
      [
        "Vs. Day & Week",
        "Day and Week are the live board — money straight from the Block cards' Sale Price, saves and all, the moment a result lands. The book's money only moves when the office syncs, a sale counts in its board's month, and weeks won't exactly sum to the month. A just-sold card the book doesn't carry yet counts at its Block price (flagged Not on Sales Report) until the office adds the row — then the book's number replaces it, so the amount can visibly shift if the report writes a different Sale Amt.",
      ],
    ],
  },
  {
    heading: "Saves",
    terms: [
      [
        "Can/Save",
        "A sold job cancelled and a rep saved it — the office writes Can/Save in the save card's Comments.",
      ],
      [
        "The split",
        "The save's price REPLACES the original volume. The saver takes 50% off the top; the original rep(s) split the rest — one seller is 50/50, two sellers 50/25/25. The saver earns volume, not a Sold.",
      ],
      [
        "The month",
        "A save always pays on the ORIGINAL sale's date — save a July deal in August and the money lands in July's standings. Page back to see it.",
      ],
      ["Failed", "A Can/Save card with no price changed nothing — the job stayed dead."],
    ],
  },
  {
    heading: "The board",
    terms: [
      [
        "One result",
        "One result per card, in this order of authority: Cancel > FTD > Sold > PM > Reset > BO > OL.",
      ],
      [
        "Rank",
        "Reps are ranked by sale volume, highest first, in every range. The All-cards row counts each card exactly once.",
      ],
      [
        "Office Appt",
        "Job visits, upsales, check pickups — not leads, not tracked here; upsale money still counts in Revenue.",
      ],
      [
        "Excluded",
        "CTC, Not Issued, and Add Rep cards count nowhere (unless the Sales Report proves the sale ran).",
      ],
    ],
  },
];

/** The four numbers a closer checks between appointments, on the card face —
 *  the full stat wall folds out behind a tap (rep audit R-8; the old
 *  18-stat single-line sideways scroller buried Close % mid-swipe and made
 *  rep-vs-rep comparison a two-handed job at 375px). */
function MobileStatBlock({ s }: { s: KombatTotals }) {
  const [open, setOpen] = useState(false);
  const headline: Array<{ label: string; value: string; className?: string }> = [
    { label: "Appts", value: fmtCount(s.appts) },
    { label: "Sold", value: fmtCount(s.sold), className: "text-victory" },
    { label: "Close", value: fmtPct(s.closePct) },
    { label: "Cancels", value: fmtCount(s.cancels), className: "text-destructive" },
  ];
  const rest: Array<{ label: string; value: string; className?: string }> = [
    { label: "No Show", value: fmtCount(s.noShow), className: "text-destructive" },
    { label: "No Demo", value: fmtCount(s.noDemo), className: "text-destructive" },
    { label: "OL", value: fmtCount(s.ol), className: "text-warning" },
    { label: "Reset", value: fmtCount(s.reset), className: "text-accent" },
    { label: "PM", value: fmtCount(s.pm), className: "text-warning" },
    { label: "Reload", value: fmtCount(s.reloads), className: "text-victory" },
    { label: "Sit", value: fmtPct(s.sitPct) },
    { label: "NS %", value: fmtPct(s.noShowPct), className: "text-destructive" },
    { label: "ND %", value: fmtPct(s.noDemoPct), className: "text-destructive" },
    { label: "OL %", value: fmtPct(s.olPct), className: "text-warning" },
    { label: "Reset %", value: fmtPct(s.resetPct), className: "text-accent" },
    { label: "PM %", value: fmtPct(s.pmPct), className: "text-warning" },
    { label: "Reload %", value: fmtPct(s.reloadPct), className: "text-victory" },
    { label: "Cancel %", value: fmtPct(s.cancelPct), className: "text-destructive" },
    { label: "Leads / Sale", value: fmtRatio(s.leadsToSale) },
  ];
  const Stat = (it: { label: string; value: string; className?: string }) => (
    <span key={it.label} className="shrink-0">
      <span className={`font-medium ${it.className ?? ""}`}>{it.value}</span>{" "}
      <span className="text-[9px] font-display uppercase tracking-wider text-muted-foreground">
        {it.label}
      </span>
    </span>
  );
  return (
    <div className="text-sm tabular-nums">
      <div className="flex items-baseline justify-between gap-2">
        <div className="flex items-baseline gap-x-3 flex-wrap gap-y-1 min-w-0">
          {headline.map(Stat)}
        </div>
        <button
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? "Hide the full stat line" : "Show the full stat line"}
          className="shrink-0 inline-flex items-center justify-center min-h-11 min-w-11 rounded text-muted-foreground hover:text-foreground"
        >
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>
      </div>
      {open && (
        <div className="mt-1.5 flex items-baseline gap-x-3 gap-y-1 flex-wrap border-t border-border/40 pt-1.5">
          {rest.map(Stat)}
        </div>
      )}
    </div>
  );
}

function YouTag() {
  return (
    <span className="ml-1.5 inline-block align-middle rounded border border-kombat-gold/60 bg-kombat-gold/10 px-1.5 py-0.5 text-[9px] font-display uppercase tracking-widest text-kombat-gold">
      You
    </span>
  );
}

/** "2h ago" for the sync-stamp caption; coarse on purpose. */
function relTime(iso: string | null): string {
  if (!iso) return "never";
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  return `${Math.round(hrs / 24)}d ago`;
}

/** The closer's own range, first (rep audit R-1). Money = REAL split volume
 *  only (owner call 2026-09-12 — no projections here); the four headline
 *  stats under it; rank + gap-to-next in ladder language (R-9). */
function RepHero({
  row,
  rank,
  repCount,
  ahead,
  rangeLabel,
  matched,
  hasNames,
  flash,
  dim,
}: {
  row: RepStats | null;
  rank: number;
  repCount: number;
  ahead: RepStats | null;
  rangeLabel: string;
  matched: string | null;
  /** Any board names existed to match against — the warning below is an
   *  IDENTITY claim and must never fire just because the rep hasn't closed
   *  in this range (review 2026-09-12: the matcher pool is card-level names
   *  over the padded fetch, so a quiet morning keeps `matched` alive). */
  hasNames: boolean;
  flash: boolean;
  dim: boolean;
}) {
  // Hooks before the identity-miss return (rules of hooks). The money tween
  // makes a landed sale COUNT UP instead of teleporting — the board's most
  // valuable number finally moves when it grows.
  const reduced = usePrefersReducedMotion();
  const { display: revenueDisplay, bump: revenueBump } = useCountUp(row?.revenue ?? 0, reduced);
  const cartoons = useRepCartoons().data;
  if (!matched && hasNames) {
    // Identity miss (R-4): say so instead of silently rendering a stranger's
    // board — the old failure mode was a rep who "wasn't on" their own ladder.
    return (
      <ArcadeCard faction="kombat" className="p-4" data-tour="kombat-hero">
        <div className="text-[10px] font-display uppercase tracking-widest text-warning">
          Couldn&apos;t find your row
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Your profile name didn&apos;t match any rep name on the boards. If you closed deals here,
          tell the office the name the boards use for you.
        </p>
      </ArcadeCard>
    );
  }
  const gap = ahead && row ? ahead.revenue - row.revenue : 0;
  return (
    <div
      data-tour="kombat-hero"
      className={cn(
        "rounded-xl border border-kombat-gold/40 bg-[color-mix(in_oklab,var(--kombat-gold)_7%,var(--surface))] p-5 transition-opacity",
        dim && "opacity-50",
        // Purpose-built gold spike (2 beats, then done) — the old
        // animate-pulse read as a loading skeleton, not a KA-CHING.
        flash && "kombat-kaching",
      )}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          {/* Your fighter, slowly spinning beside your numbers — the
              character-select turntable (owner mandate 2026-11-02). */}
          <SpinningFighter
            name={matched ?? "You"}
            cartoon={cartoonFor(cartoons, matched)}
            tone="gold"
            className="h-24 w-16 sm:h-28 sm:w-20"
          />
          <div className="min-w-0">
            <div className="text-[10px] font-display uppercase tracking-widest text-kombat-gold/80">
              Your {rangeLabel} · Volume
            </div>
            <div
              className={cn(
                "mt-1.5 font-display text-4xl sm:text-5xl text-kombat-gold leading-none tabular-nums",
                revenueBump && !reduced && "transition-transform duration-200 scale-105",
              )}
            >
              {fmtMoney(revenueDisplay)}
            </div>
          </div>
        </div>
        {row && (
          <div className="text-right">
            <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
              Rank
            </div>
            <div className="mt-1 font-display text-2xl tabular-nums">
              {rank === 0 && row.revenue > 0 ? (
                <Crown className="w-6 h-6 text-kombat-gold inline" aria-label="Champion" />
              ) : (
                `#${rank + 1}`
              )}
              <span className="text-muted-foreground text-sm"> / {repCount}</span>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-baseline gap-x-4 gap-y-1 flex-wrap text-sm tabular-nums">
        <span>
          <span className="font-medium text-victory">{fmtCount(row?.sold ?? 0)}</span>{" "}
          <span className="text-[9px] font-display uppercase tracking-wider text-muted-foreground">
            Sold
          </span>
        </span>
        <span>
          <span className="font-medium">{fmtPct(row?.closePct ?? null)}</span>{" "}
          <span className="text-[9px] font-display uppercase tracking-wider text-muted-foreground">
            Close
          </span>
        </span>
        <span>
          <span className="font-medium">{fmtPct(row?.sitPct ?? null)}</span>{" "}
          <span className="text-[9px] font-display uppercase tracking-wider text-muted-foreground">
            Sit
          </span>
        </span>
        <span>
          <span className="font-medium">{fmtCount(row?.appts ?? 0)}</span>{" "}
          <span className="text-[9px] font-display uppercase tracking-wider text-muted-foreground">
            Appts
          </span>
        </span>
      </div>
      <div className="mt-2 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
        {!row ? (
          "No resulted appointments in this range yet — the first result puts you on the board."
        ) : rank === 0 && row.revenue > 0 ? (
          "Top of the board 👑"
        ) : ahead ? (
          <>
            <span className="text-kombat-gold">{fmtMoney(gap)}</span> behind {ahead.rep}
          </>
        ) : (
          ""
        )}
      </div>
    </div>
  );
}

/** One card in MY DEALS (R-2): result-colored label + customer + dollars —
 *  the show-the-underlying-rows norm, pointed at the rep's own paycheck.
 *  Rows come pre-resolved through resolveCards, so a saved deal, an
 *  excluded card, or a re-priced sale reads EXACTLY the way the standings
 *  count it (review 2026-09-12). */
export type MyDeal = {
  id: string;
  name: string | null;
  date: string | null;
  outcome: CardOutcome | "save";
  reload: boolean;
  price: number | null;
  counted: boolean;
  revived: boolean;
  officeAppt: boolean;
  saveLanded: boolean;
};

const DEAL_META: Record<CardOutcome | "save", { label: string; className: string }> = {
  sold: { label: "Sold", className: "text-kombat-gold" },
  cancelled: { label: "Cancelled", className: "text-destructive" },
  pm: { label: "PM · demo, no sale", className: "text-warning" },
  reset: { label: "Reset", className: "text-accent" },
  no_show: { label: "No Show", className: "text-destructive" },
  no_demo: { label: "No Demo", className: "text-destructive" },
  ol: { label: "One Leg", className: "text-warning" },
  unmarked: { label: "No result yet", className: "text-muted-foreground" },
  save: { label: "Save", className: "text-victory" },
};

function MyDealRow({ d }: { d: MyDeal }) {
  const meta = DEAL_META[d.outcome];
  const label = d.reload ? "Reload" : d.revived ? "Sold · saved" : meta.label;
  const note =
    d.outcome === "save"
      ? d.saveLanded
        ? "SAVE LANDED — your 50% pays on the ORIGINAL sale's month. Page back to see it."
        : d.price != null && d.price > 0
          ? "Priced but not linked to its original yet — counts nowhere until the office matches the cards."
          : "No price on the save card — the job stayed dead, nothing counts."
      : d.outcome === "cancelled"
        ? d.officeAppt
          ? "A dead reload/upsell — the money came back out (no sit involved)."
          : "The demo still counts as your sit — the money came back out."
        : d.revived
          ? "This deal cancelled and got SAVED — re-priced, and it still counts."
          : d.outcome === "sold" && !d.counted
            ? "NOT COUNTING — the sale is trapped on a Not Issued/CTC card until the office fixes the board."
            : null;
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm border-b border-border/40 pb-2 last:border-b-0 last:pb-0">
      <span
        className={`font-display text-[10px] uppercase tracking-widest whitespace-nowrap ${
          d.outcome === "sold" && !d.counted ? "text-warning" : meta.className
        }`}
      >
        {label}
      </span>
      <span className="font-medium min-w-0 truncate">{d.name ?? "(unnamed card)"}</span>
      <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
        {d.date ?? "no date"}
      </span>
      {d.price != null && d.price > 0 && (
        <span
          className={`ml-auto tabular-nums ${
            d.outcome === "cancelled"
              ? "text-destructive line-through"
              : d.outcome === "sold" && !d.counted
                ? "text-warning"
                : "text-kombat-gold"
          }`}
        >
          {fmtMoney(d.price)}
        </span>
      )}
      {note && <span className="w-full text-[10px] text-muted-foreground">{note}</span>}
    </li>
  );
}

/** The 12-tile company wall, extracted so the rep layout can demote it
 *  below the standings (R-1) while admins keep it on top. */
function CompanyTiles({ totals, dim }: { totals: KombatTotals; dim: boolean }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6 gap-3 transition-opacity",
        dim && "opacity-50",
      )}
    >
      {COMPANY_TILES.map((d) => (
        <KombatTile
          key={d.label}
          label={d.label}
          value={d.value(totals)}
          accent={d.accent}
          sub={d.sub && { label: d.sub.label, value: d.sub.value(totals), accent: d.sub.accent }}
        />
      ))}
    </div>
  );
}

/** Year company tiles — the Shark Tank book's three numbers. No appt tiles:
 *  results live on the Block boards, which don't cover the whole year. */
function YearTiles({ totals, dim }: { totals: YearAggregate["totals"]; dim: boolean }) {
  return (
    <div
      className={cn(
        "grid grid-cols-2 sm:grid-cols-3 gap-3 transition-opacity",
        dim && "opacity-50",
      )}
    >
      <KombatTile label="Volume" value={fmtMoney(totals.revenue)} accent="victory" />
      <KombatTile label="Sales" value={fmtCount(totals.sold)} accent="neon" />
      <KombatTile label="Cancelled $" value={fmtMoney(totals.cancelAmt)} accent="destructive" />
    </div>
  );
}

/** The closer's own YEAR row — same shell as RepHero, but reading the Shark
 *  Tank book: Volume, rank, Sales. No Close/Sit/Appts (those are Block-board
 *  stats and the book doesn't carry them). */
function YearHero({
  row,
  rank,
  repCount,
  ahead,
  rangeLabel,
  matched,
  hasNames,
  dim,
}: {
  row: YearRepRow | null;
  rank: number;
  repCount: number;
  ahead: YearRepRow | null;
  rangeLabel: string;
  matched: string | null;
  hasNames: boolean;
  dim: boolean;
}) {
  const reduced = usePrefersReducedMotion();
  const { display: revenueDisplay, bump: revenueBump } = useCountUp(row?.revenue ?? 0, reduced);
  const cartoons = useRepCartoons().data;
  if (!matched && hasNames) {
    return (
      <ArcadeCard faction="kombat" className="p-4" data-tour="kombat-hero">
        <div className="text-[10px] font-display uppercase tracking-widest text-warning">
          Couldn&apos;t find your row
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          Your profile name didn&apos;t match any rep name on the Sales Reports. If you closed deals
          this year, tell the office the name the reports use for you.
        </p>
      </ArcadeCard>
    );
  }
  const gap = ahead && row ? ahead.revenue - row.revenue : 0;
  return (
    <div
      data-tour="kombat-hero"
      className={cn(
        "rounded-xl border border-kombat-gold/40 bg-[color-mix(in_oklab,var(--kombat-gold)_7%,var(--surface))] p-5 transition-opacity",
        dim && "opacity-50",
      )}
    >
      <div className="flex items-start justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          {/* Same character-select turntable as the range hero (2026-11-02). */}
          <SpinningFighter
            name={matched ?? "You"}
            cartoon={cartoonFor(cartoons, matched)}
            tone="gold"
            className="h-24 w-16 sm:h-28 sm:w-20"
          />
          <div className="min-w-0">
            <div className="text-[10px] font-display uppercase tracking-widest text-kombat-gold/80">
              Your {rangeLabel} · Volume
            </div>
            <div
              className={cn(
                "mt-1.5 font-display text-4xl sm:text-5xl text-kombat-gold leading-none tabular-nums",
                revenueBump && !reduced && "transition-transform duration-200 scale-105",
              )}
            >
              {fmtMoney(revenueDisplay)}
            </div>
          </div>
        </div>
        {row && (
          <div className="text-right">
            <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
              Rank
            </div>
            <div className="mt-1 font-display text-2xl tabular-nums">
              {rank === 0 && row.revenue > 0 ? (
                <Crown className="w-6 h-6 text-kombat-gold inline" aria-label="Champion" />
              ) : (
                `#${rank + 1}`
              )}
              <span className="text-muted-foreground text-sm"> / {repCount}</span>
            </div>
          </div>
        )}
      </div>
      <div className="mt-3 flex items-baseline gap-x-4 gap-y-1 flex-wrap text-sm tabular-nums">
        <span>
          <span className="font-medium text-victory">{fmtCount(row?.sold ?? 0)}</span>{" "}
          <span className="text-[9px] font-display uppercase tracking-wider text-muted-foreground">
            Sales
          </span>
        </span>
      </div>
      <div className="mt-2 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
        {!row ? (
          "No Sales Report rows with your name this year yet."
        ) : rank === 0 && row.revenue > 0 ? (
          "Top of the board 👑"
        ) : ahead ? (
          <>
            <span className="text-kombat-gold">{fmtMoney(gap)}</span> behind {ahead.rep}
          </>
        ) : (
          ""
        )}
      </div>
    </div>
  );
}

/** Year standings body: Rank / Rep / Sales / Volume, desktop table + mobile
 *  cards, totals footer. The numbers ARE the Shark Tank YTD Leaderboard's. */
function YearStandings({
  agg,
  dim,
  isMe,
}: {
  agg: YearAggregate;
  dim: boolean;
  isMe: (name: string) => boolean;
}) {
  const cartoons = useRepCartoons().data;
  return (
    <div className={cn("transition-opacity", dim && "opacity-50")}>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[10px] font-display uppercase tracking-widest text-muted-foreground border-b border-border">
              <th className="text-left py-2 pr-2 font-normal">#</th>
              <th className="text-left py-2 pr-2 font-normal">Rep</th>
              <th className="text-right py-2 px-2 font-normal">Sales</th>
              <th
                className="text-right py-2 pl-2 font-normal"
                title="Sale Amt split evenly across the report's Sales Rep column — the Shark Tank number"
              >
                Volume
              </th>
            </tr>
          </thead>
          <tbody>
            {agg.reps.map((r, i) => (
              <tr
                key={r.rep}
                className={`border-b border-border/40 transition-colors duration-200 hover:bg-surface-elevated ${
                  isMe(r.rep) ? "bg-kombat-gold/5 ring-1 ring-inset ring-kombat-gold/30" : ""
                }`}
              >
                <td className="py-2.5 pr-2 text-muted-foreground tabular-nums">
                  {i === 0 && r.revenue > 0 ? (
                    <Crown className="w-4 h-4 text-kombat-gold inline" aria-label="Champion" />
                  ) : (
                    i + 1
                  )}
                </td>
                <td className="py-2.5 pr-2 font-medium">
                  <span className="flex items-center gap-2">
                    <RepAvatar
                      name={r.rep}
                      cartoon={cartoonFor(cartoons, r.rep)}
                      className="h-7 w-7"
                      textClassName="text-[10px]"
                      ring={isMe(r.rep)}
                    />
                    <span className="min-w-0 truncate">
                      {r.rep}
                      {isMe(r.rep) && <YouTag />}
                    </span>
                  </span>
                </td>
                <td className={cn(kbCell, metricText(r.sold, "text-kombat-gold"))}>
                  {fmtCount(r.sold)}
                </td>
                <td
                  className={cn(
                    "py-2.5 pl-2 text-right tabular-nums",
                    metricText(r.revenue, "text-kombat-gold"),
                  )}
                >
                  {fmtMoney(r.revenue)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-neon/40 text-foreground">
              <td className="py-2.5 pr-2" />
              <td className="py-2.5 pr-2 font-display text-[10px] uppercase tracking-widest">
                All report rows
              </td>
              <td className="py-2.5 px-2 text-right tabular-nums">{fmtCount(agg.totals.sold)}</td>
              <td className="py-2.5 pl-2 text-right tabular-nums">
                {fmtMoney(agg.totals.revenue)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
      <MobileCardList>
        {agg.reps.map((r, i) => (
          <MobileCard
            key={r.rep}
            className={isMe(r.rep) ? "border-kombat-gold/40 bg-kombat-gold/5" : undefined}
          >
            <MobileCardHeader
              left={
                <span className="flex items-center gap-1.5">
                  {i === 0 && r.revenue > 0 ? (
                    <Crown className="w-3.5 h-3.5 text-kombat-gold shrink-0" />
                  ) : (
                    <span className="text-muted-foreground tabular-nums">{i + 1}.</span>
                  )}
                  <RepAvatar
                    name={r.rep}
                    cartoon={cartoonFor(cartoons, r.rep)}
                    className="h-6 w-6"
                    textClassName="text-[9px]"
                    ring={isMe(r.rep)}
                  />
                  {r.rep}
                  {isMe(r.rep) && <YouTag />}
                </span>
              }
              right={
                <span className={metricText(r.revenue, "text-kombat-gold")}>
                  {fmtMoney(r.revenue)}
                </span>
              }
            />
            <div className="text-xs text-muted-foreground tabular-nums">
              {fmtCount(r.sold)} <span className="font-display text-[9px] uppercase">Sales</span>
            </div>
          </MobileCard>
        ))}
        <MobileCard className="border-neon/40">
          <MobileCardHeader
            left={
              <span className="font-display text-[10px] uppercase tracking-widest">
                All report rows
              </span>
            }
            right={<span className="text-victory">{fmtMoney(agg.totals.revenue)}</span>}
          />
          <div className="text-xs text-muted-foreground tabular-nums">
            {fmtCount(agg.totals.sold)}{" "}
            <span className="font-display text-[9px] uppercase">Sales</span>
          </div>
        </MobileCard>
      </MobileCardList>
    </div>
  );
}

function FlawlessBadge({ r }: { r: RepStats }) {
  if (r.sold + r.reloads < 1 || r.closePct !== 1) return null;
  return (
    <span className="ml-1.5 inline-block align-middle rounded border border-victory/40 px-1.5 py-0.5 text-[9px] font-display uppercase tracking-widest text-victory whitespace-nowrap">
      Flawless Victory
    </span>
  );
}

/** Rows shown before the "Show all" toggle kicks in — enough for a normal
 *  day's issues, small enough that a backfilled month can't bury the page. */
const ATTENTION_CAP = 12;

/** Money-impacting issues read red; bookkeeping drift reads amber. */
const ATTENTION_META: Record<AttentionKind, { label: string; className: string }> = {
  // The Monday copy-step double (an automation copies new sale cards): one
  // deal counting twice — money-doubling, the reddest flag there is.
  duplicate_sale: { label: "Duplicate Sale", className: "text-destructive" },
  excluded_sale: { label: "Hidden Sale", className: "text-destructive" },
  // A priced Can/Save that linked to no original: real money counting
  // nowhere until the cards match — as red as a hidden sale.
  orphan_save: { label: "Unlinked Save", className: "text-destructive" },
  no_reps: { label: "No Reps", className: "text-destructive" },
  blank_price: { label: "Blank Price", className: "text-destructive" },
  // A sale the office never wrote into the monthly Sales Report book.
  // Amber since 2026-09-23: the Month/Year money here counts it at the
  // Block price meanwhile (pending-report hybrid), so nothing is missing
  // from THIS page — but Shark Tank itself still misses the sale, and this
  // flag is the office's "enter the row" chase list.
  missing_report_row: { label: "Not on Sales Report", className: "text-warning" },
  // Amber, not red: volume already follows the Sales Report, so nothing
  // counts wrong — but the boards CONTRADICT each other on who sat the deal.
  // (A report row that only ADDS names is the office's save split — the
  // saver in the pay pair — and never flags; owner, 2026-09-02.)
  rep_mismatch: { label: "Rep Mismatch", className: "text-warning" },
  unresolved: { label: "No Result", className: "text-warning" },
  no_weekday_group: { label: "Wrong Group", className: "text-warning" },
};

function AttentionRow({ it }: { it: AttentionItem }) {
  const meta = ATTENTION_META[it.kind];
  return (
    <li className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm border-b border-border/40 pb-2 last:border-b-0 last:pb-0">
      <span
        className={`font-display text-[10px] uppercase tracking-widest whitespace-nowrap ${meta.className}`}
      >
        {meta.label}
      </span>
      <span className="font-medium">{it.lead_name ?? "(unnamed card)"}</span>
      <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
        {it.card_date ?? "no date"} · {it.office_location}
        {it.reps.length > 0 ? ` · ${it.reps.join(", ")}` : ""}
      </span>
      <span className="text-xs text-muted-foreground">{it.detail}</span>
    </li>
  );
}

type TileAccent = "neon" | "victory" | "accent" | "warning" | "destructive" | "muted";

const TILE_ACCENT: Record<TileAccent, string> = {
  neon: "text-neon",
  victory: "text-victory",
  accent: "text-accent",
  warning: "text-warning",
  destructive: "text-destructive",
  muted: "text-muted-foreground",
};

function KombatTile({
  label,
  value,
  accent,
  sub,
}: {
  label: string;
  value: number | string;
  accent: TileAccent;
  /** Companion stat sharing the tile (e.g. Sold + Close %), right-aligned. */
  sub?: { label: string; value: number | string; accent: TileAccent };
}) {
  return (
    <ArcadeCard faction="kombat">
      <div className="flex items-baseline justify-between gap-2 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
        <span>{label}</span>
        {sub && <span className="text-right">{sub.label}</span>}
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className={`font-display text-2xl ${TILE_ACCENT[accent]}`}>{value}</span>
        {sub && (
          <span className={`font-display text-lg ${TILE_ACCENT[sub.accent]}`}>{sub.value}</span>
        )}
      </div>
    </ArcadeCard>
  );
}
