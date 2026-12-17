import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { bestBountyMultiplier, type BountyWindow } from "@/lib/arcade-rank";
import { COMMISSION_BASE, weeklyPoints } from "@/lib/pay";
import { addDaysISO, laMidnightUtcISO, laTodayISO } from "@/lib/dates";
import { DEFAULT_OFFICE } from "@/lib/offices";
import { DOORS_TRACKED_SINCE, EMPTY_SPLIT, type SplitFunnelInputs } from "@/lib/funnel";

/**
 * Aggregated per-canvasser production for the Fleet Dispatch board.
 *
 * Deliberately readable by EVERY authenticated user (owner decision,
 * 2026-07-28: "everyone should be able to see everyone's production").
 * daily_logs and leads rows stay RLS-locked (see migration 20260629213023 —
 * the visibility toggle "only controls production-metric peer views in the
 * app layer"; this function IS that app layer). Only aggregate totals per
 * canvasser leave the server — never raw rows, addresses, or lead details.
 */
/** Per-canvasser lead-result cells for the dispatch board's continuous row —
 *  same math as the Executive Weekly Results table (leadsSum / sits-minus-sales /
 *  future_leads-as-resets), summed over the selected log window. */
export type DispatchResults = {
  lds: number;
  sit: number;
  rs: number;
  bo: number;
  ctc: number;
  nc: number;
  ol: number;
  sal: number;
  /** Door-work counters (the board's "Door Work" group) — raw daily_logs
   *  field activity (map pins + Mission Log), unlike the lead results above.
   *  Drs is the total: every pin counts a door, so Drs ⊇ Tlk + NH (legacy
   *  knock pins and manual Log edits are the remainder). */
  drs: number;
  tlk: number;
  nh: number;
  ld: number;
  ni: number;
  rnt: number;
};

// Page every read — an unpaged select silently truncates at PostgREST's
// 1,000-row cap (the same failure class that dropped June's boards, PR #161).
// Builders must .order("id"): unordered LIMIT/OFFSET has no stable order
// under live writes, so pages could skip or repeat rows. Pass `key` to
// drop cross-page duplicates when the caller counts rows individually.
const PAGE = 1000;
async function pageAll<T>(
  build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
  key?: (row: T) => string,
): Promise<T[]> {
  const out: T[] = [];
  const seen = key ? new Set<string>() : null;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw error;
    for (const row of data ?? []) {
      if (seen && key) {
        const k = key(row);
        if (seen.has(k)) continue;
        seen.add(k);
      }
      out.push(row);
    }
    if ((data ?? []).length < PAGE) break;
  }
  return out;
}

export type DispatchWindow = {
  log_start: string;
  log_end: string;
  vol_start: string;
  vol_end: string;
};

export const getDispatchProduction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const obj = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const log_start = typeof obj.log_start === "string" ? obj.log_start : "";
    const log_end = typeof obj.log_end === "string" ? obj.log_end : "";
    if (!day.test(log_start) || !day.test(log_end)) throw new Error("Invalid log window");
    const vol_start = typeof obj.vol_start === "string" ? obj.vol_start : "";
    const vol_end = typeof obj.vol_end === "string" ? obj.vol_end : "";
    if (Number.isNaN(Date.parse(vol_start)) || Number.isNaN(Date.parse(vol_end))) {
      throw new Error("Invalid volume window");
    }
    return { log_start, log_end, vol_start, vol_end };
  })
  .handler(async ({ data }) => computeDispatchProduction(data));

/**
 * The aggregation itself, callable outside the serverFn wrapper (the Van Wars
 * Saturday-crown cron reuses it; src/routes/api/internal/crown-vanwars.ts).
 * Server-only: it imports the service client, so it must never be called from
 * client code — the serverFn above is the client's door.
 */
export async function computeDispatchProduction(data: DispatchWindow) {
  {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [logRows, leadRows] = await Promise.all([
      pageAll(
        (from, to) =>
          supabaseAdmin
            .from("daily_logs")
            .select(
              "id, canvasser_id, demos_sits, sales, no_demo, future_leads, ctc, non_core, one_legs, unmarked, doors_knocked, people_talked_to, not_interested, renters, not_home, leads_called_in, office_location, log_date, team_id",
            )
            .gte("log_date", data.log_start)
            .lte("log_date", data.log_end)
            .order("id", { ascending: true })
            .range(from, to),
        (r) => String(r.id),
      ),
      // Two-sided superset fetch; the COALESCE(reviewed_at, created_at)
      // re-window below is the authoritative filter (pay-engine parity).
      // sale_cancelled_at rides along un-filtered: cancelled sales must
      // reach the client-side split so the Cancels tally can count them.
      pageAll(
        (from, to) =>
          supabaseAdmin
            .from("leads")
            .select(
              "id, canvasser_id, sale_amount, created_at, reviewed_at, monday_item_id, team_id, sale_cancelled_at",
            )
            .eq("status", "confirmed")
            .or(
              `and(created_at.gte.${data.vol_start},created_at.lt.${data.vol_end}),and(reviewed_at.gte.${data.vol_start},reviewed_at.lt.${data.vol_end})`,
            )
            .order("id", { ascending: true })
            .range(from, to),
        (r) => String(r.id),
      ),
    ]);

    const points: Record<string, number> = {};
    // Per-day base points per canvasser — a key EXISTS for every day the
    // person worked (any daily_logs activity), even at 0 pts, so the Week
    // board can tell "worked, scored nothing" from "didn't work" (owner ask
    // 2026-12-07: don't yell at the guy who only worked two days).
    const dayPoints: Record<string, Record<string, number>> = {};
    const results: Record<string, DispatchResults> = {};
    // Days with door work in the window (distinct log_date with doors > 0)
    // — the denominator for the coaching flag's doors/day (Phase 2 §4).
    const activeDaySets: Record<string, Set<string>> = {};
    // Van-at-the-time attribution for people no longer on a roster: the
    // latest daily_logs.team_id snapshot in the log window per canvasser
    // (leads snapshot fills in below for confirm-only weeks). The board
    // buckets removed/archived reps' history by this, never by the live
    // profiles.team_id that removal already nulled.
    const snapshotTeam: Record<string, string> = {};
    const snapshotDate: Record<string, string> = {};
    // Office-sliced mirrors of the same aggregates, for the cross-office
    // Confirmation van (owner, 2026-08-10): each office tab shows only that
    // office's share. daily_logs rows carry the office they were counted
    // for, so the slice is exact, never inferred.
    const officePoints: Record<string, Record<string, number>> = {};
    const officeResults: Record<string, Record<string, DispatchResults>> = {};
    const emptyResults = (): DispatchResults => ({
      lds: 0,
      sit: 0,
      rs: 0,
      bo: 0,
      ctc: 0,
      nc: 0,
      ol: 0,
      sal: 0,
      drs: 0,
      tlk: 0,
      nh: 0,
      ld: 0,
      ni: 0,
      rnt: 0,
    });
    for (const l of logRows) {
      if (!l.canvasser_id) continue;
      if (
        l.team_id &&
        l.log_date &&
        (!(l.canvasser_id in snapshotTeam) || l.log_date > snapshotDate[l.canvasser_id])
      ) {
        snapshotTeam[l.canvasser_id] = l.team_id;
        snapshotDate[l.canvasser_id] = l.log_date;
      }
      const office = l.office_location ?? DEFAULT_OFFICE;
      if ((l.doors_knocked ?? 0) > 0 && l.log_date) {
        (activeDaySets[l.canvasser_id] ??= new Set()).add(l.log_date);
      }
      const pts = weeklyPoints(l.demos_sits ?? 0, l.sales ?? 0);
      // "Worked that day" = the log row carries ANY field activity — door
      // work, leads, or lead results — mirroring hasProduction on the board.
      const dayActivity =
        pts +
        (l.doors_knocked ?? 0) +
        (l.people_talked_to ?? 0) +
        (l.not_home ?? 0) +
        (l.not_interested ?? 0) +
        (l.renters ?? 0) +
        (l.leads_called_in ?? 0) +
        (l.demos_sits ?? 0) +
        (l.no_demo ?? 0) +
        (l.future_leads ?? 0) +
        (l.ctc ?? 0) +
        (l.non_core ?? 0) +
        (l.one_legs ?? 0) +
        (l.unmarked ?? 0);
      if (l.log_date && dayActivity > 0) {
        const dp = (dayPoints[l.canvasser_id] ??= {});
        dp[l.log_date] = (dp[l.log_date] ?? 0) + pts;
      }
      if (pts > 0) {
        points[l.canvasser_id] = (points[l.canvasser_id] ?? 0) + pts;
        const po = (officePoints[office] ??= {});
        po[l.canvasser_id] = (po[l.canvasser_id] ?? 0) + pts;
      }
      const r = (results[l.canvasser_id] ??= emptyResults());
      const ro = ((officeResults[office] ??= {})[l.canvasser_id] ??= emptyResults());
      for (const t of [r, ro]) {
        t.lds +=
          (l.demos_sits ?? 0) +
          (l.no_demo ?? 0) +
          (l.ctc ?? 0) +
          (l.future_leads ?? 0) +
          (l.unmarked ?? 0);
        // demos_sits includes sold sits; the board splits them (Weekly Results parity).
        t.sit += Math.max(0, (l.demos_sits ?? 0) - (l.sales ?? 0));
        t.sal += l.sales ?? 0;
        t.rs += l.future_leads ?? 0;
        t.bo += l.no_demo ?? 0;
        t.ctc += l.ctc ?? 0;
        t.nc += l.non_core ?? 0;
        t.ol += l.one_legs ?? 0;
        t.drs += l.doors_knocked ?? 0;
        t.tlk += l.people_talked_to ?? 0;
        t.nh += l.not_home ?? 0;
        // Single ledger since 20260914260000: Monday-card credits only.
        t.ld += l.leads_called_in ?? 0;
        t.ni += l.not_interested ?? 0;
        t.rnt += l.renters ?? 0;
      }
    }

    // Live bounties (Phase 1 §4, 2026-10-15): a bounty multiplies ARCADE
    // points per confirmed lead SET inside its window — the only sub-day
    // timestamp we trust (daily_logs counters have none). Returned as a
    // separate bountyPts map: the arcade ladder adds it to pts, while the
    // Fleet board, the HUD tier hint and the pay engine stay on base points
    // (a bounty hypes the game, never pay).
    type BountyRow = { multiplier: number | null; starts_at: string; ends_at: string };
    let bountyWindows: BountyWindow[] = [];
    try {
      const { data: bRows } = await (
        supabaseAdmin as unknown as import("@supabase/supabase-js").SupabaseClient
      )
        .from("bounties")
        .select("multiplier, starts_at, ends_at")
        .lt("starts_at", data.vol_end)
        .gt("ends_at", data.vol_start);
      bountyWindows = ((bRows ?? []) as BountyRow[])
        .map((b) => ({
          startMs: Date.parse(b.starts_at),
          endMs: Date.parse(b.ends_at),
          mult: Math.max(1, Number(b.multiplier ?? 1)),
        }))
        .filter((b) => !Number.isNaN(b.startMs) && !Number.isNaN(b.endMs));
    } catch {
      /* bounties are a bonus layer — their absence must never break the board */
    }
    const bountyPts: Record<string, number> = {};

    const volStartMs = Date.parse(data.vol_start);
    const volEndMs = Date.parse(data.vol_end);
    const volume: Record<string, number> = {};
    // WCC-cancelled sales, tallied on the SALE's attribution day (calc-v7 /
    // PayrollLedger axis): the dollars leave `volume`, the count lands in
    // `cancels`. The count requires amt > 0 — the copy-family trigger can
    // stamp a same-customer desk lead that never carried money, and that
    // must not show two cancels for one dead sale.
    const cancels: Record<string, number> = {};
    const cancelledVol: Record<string, number> = {};
    type CountedLead = { cid: string; amt: number; mid: string | null; cancelled: boolean };
    const counted: CountedLead[] = [];
    const leadSnapAt: Record<string, number> = {};
    for (const l of leadRows) {
      if (!l.canvasser_id) continue;
      const at = Date.parse(l.reviewed_at ?? l.created_at ?? "");
      if (Number.isNaN(at) || at < volStartMs || at >= volEndMs) continue;
      // Fallback snapshot for confirm-only weeks: a lead's team_id only
      // places someone whose window has no daily_logs snapshot at all.
      if (
        l.team_id &&
        !(l.canvasser_id in snapshotDate) &&
        at >= (leadSnapAt[l.canvasser_id] ?? 0)
      ) {
        snapshotTeam[l.canvasser_id] = l.team_id;
        leadSnapAt[l.canvasser_id] = at;
      }
      const amt = Number(l.sale_amount ?? 0);
      const cancelled = l.sale_cancelled_at != null;
      // Bounty bonus rides the lead's SET time (created_at), not the
      // confirm/review axis the volume window uses. Overlapping bounties
      // don't stack — bestBountyMultiplier takes the single best one.
      const setMs = Date.parse(l.created_at ?? "");
      if (!cancelled && !Number.isNaN(setMs)) {
        const best = bestBountyMultiplier(setMs, bountyWindows);
        if (best > 1) {
          bountyPts[l.canvasser_id] = (bountyPts[l.canvasser_id] ?? 0) + (best - 1);
        }
      }
      if (!cancelled) {
        volume[l.canvasser_id] = (volume[l.canvasser_id] ?? 0) + amt;
      } else if (amt > 0) {
        cancels[l.canvasser_id] = (cancels[l.canvasser_id] ?? 0) + 1;
        cancelledVol[l.canvasser_id] = (cancelledVol[l.canvasser_id] ?? 0) + amt;
      }
      counted.push({
        cid: l.canvasser_id,
        amt,
        mid: l.monday_item_id ? String(l.monday_item_id) : null,
        cancelled,
      });
    }

    // Volume office resolution for the office slices: block_cards knows
    // current-week cards; rotated-away pulses fall back to their
    // Card_Outcome_Recorded marker; manual leads bucket under the default
    // office. Only the Confirmation van reads the slices, so a fallback miss
    // can never move numbers on a regular van.
    const officeByMid = new Map<string, string>();
    // Closer-outcome funnel per lead (owner 2026-10-05 "show both"): a lead
    // SAT if its block card shows PM / PM w/ RS, or a Sold/Upsell/Reload sale.
    // Keyed by monday_item_id so a setter's confirmed leads can be scored by
    // what the CLOSER did with them. has(mid) ⇔ the card is visible, so the
    // sit-rate denominator stays over the same board-lead population (a lead
    // whose card has rotated out of view scores neither side).
    const sitByMid = new Map<string, boolean>();
    const SOLD = new Set(["sold", "reload", "upsell", "sale"]);
    const mids = [...new Set(counted.map((c) => c.mid).filter((m): m is string => !!m))];
    if (mids.length > 0) {
      const cardsR = await supabaseAdmin
        .from("block_cards")
        .select("monday_item_id, office_location, pm, sale")
        .in("monday_item_id", mids);
      for (const c of cardsR.data ?? []) {
        if (c.office_location) officeByMid.set(String(c.monday_item_id), c.office_location);
        const pm = (c.pm ?? "").toLowerCase();
        const sale = (c.sale ?? "").toLowerCase();
        sitByMid.set(String(c.monday_item_id), pm.includes("pm") || SOLD.has(sale));
      }
      const missing = mids.filter((m) => !officeByMid.has(m));
      if (missing.length > 0) {
        const markersR = await supabaseAdmin
          .from("webhook_logs")
          .select("data, created_at")
          .eq("step", "Card_Outcome_Recorded")
          .in("data->>pulseId", missing)
          .order("created_at", { ascending: true });
        for (const m of markersR.data ?? []) {
          const d = m.data as { pulseId?: string; office_location?: string | null } | null;
          if (d?.pulseId && d.office_location)
            officeByMid.set(String(d.pulseId), d.office_location);
        }
      }
    }
    const officeVolume: Record<string, Record<string, number>> = {};
    const officeCancels: Record<string, Record<string, number>> = {};
    const officeCancelledVol: Record<string, Record<string, number>> = {};
    // Funnel sit-rate numerator/denominator per setter (board leads only).
    const funnelSits: Record<string, number> = {};
    const funnelLeads: Record<string, number> = {};
    for (const c of counted) {
      const office = (c.mid && officeByMid.get(c.mid)) || DEFAULT_OFFICE;
      // Score the lead's funnel outcome regardless of cancellation — a later
      // WCC cancel doesn't un-sit the appointment that already happened.
      if (c.mid && sitByMid.has(c.mid)) {
        funnelLeads[c.cid] = (funnelLeads[c.cid] ?? 0) + 1;
        if (sitByMid.get(c.mid)) funnelSits[c.cid] = (funnelSits[c.cid] ?? 0) + 1;
      }
      if (!c.cancelled) {
        const vo = (officeVolume[office] ??= {});
        vo[c.cid] = (vo[c.cid] ?? 0) + c.amt;
      } else if (c.amt > 0) {
        const co = (officeCancels[office] ??= {});
        co[c.cid] = (co[c.cid] ?? 0) + 1;
        const cv = (officeCancelledVol[office] ??= {});
        cv[c.cid] = (cv[c.cid] ?? 0) + c.amt;
      }
    }

    // Dojo points (Phase 2 §3): approved drills stamped with points by
    // review_objection_attempt (1/drill, 3/week cap enforced at review time)
    // — the arcade ladder adds them to pts; pay never sees them. FAIL-SOFT:
    // before the Dojo v2 migration lands, the column doesn't exist and the
    // board must not care.
    const dojoPts: Record<string, number> = {};
    try {
      const attemptRows = await pageAll<{
        id: string;
        canvasser_id: string | null;
        points_awarded: number | null;
      }>(
        (from, to) =>
          supabaseAdmin
            .from("objection_attempts" as never)
            .select("id, canvasser_id, points_awarded")
            .eq("status", "approved")
            .gt("points_awarded", 0)
            .gte("reviewed_at", data.vol_start)
            .lt("reviewed_at", data.vol_end)
            .order("id", { ascending: true })
            .range(from, to) as never,
        (r) => String(r.id),
      );
      for (const a of attemptRows) {
        if (!a.canvasser_id) continue;
        dojoPts[a.canvasser_id] = (dojoPts[a.canvasser_id] ?? 0) + Number(a.points_awarded ?? 0);
      }
    } catch {
      /* the Dojo bonus layer must never break the board */
    }

    // Mystery-drop points (Phase 4 §4): rolled server-side by the field_pins
    // trigger, summed here for the arcade ladder only — pay never sees them.
    // FAIL-SOFT before the migration lands.
    const dropPts: Record<string, number> = {};
    try {
      const dropRows = await pageAll<{
        id: string;
        canvasser_id: string | null;
        points: number | null;
      }>(
        (from, to) =>
          supabaseAdmin
            .from("arcade_drops" as never)
            .select("id, canvasser_id, points")
            .gte("created_at", data.vol_start)
            .lt("created_at", data.vol_end)
            .order("id", { ascending: true })
            .range(from, to) as never,
        (r) => String(r.id),
      );
      for (const d of dropRows) {
        if (!d.canvasser_id) continue;
        dropPts[d.canvasser_id] = (dropPts[d.canvasser_id] ?? 0) + Number(d.points ?? 0);
      }
    } catch {
      /* the prize layer must never break the board */
    }

    const activeDays: Record<string, number> = {};
    for (const [cid, days] of Object.entries(activeDaySets)) activeDays[cid] = days.size;

    // Arcade Score v2 (engagement audit 2026-11-03): when arcade_flags.score_v2
    // is on, the server-granted canvasser_arcade_ledger IS the game-point axis
    // (it already folds bounties and crits in at write time), replacing the
    // legacy bounty+mystery sums client-side. FAIL-SOFT before the migration
    // lands: flag reads false, the ladder keeps its legacy sums.
    let scoreV2 = false;
    const arcadePts: Record<string, number> = {};
    try {
      const flagR = await supabaseAdmin
        .from("arcade_flags" as never)
        .select("score_v2")
        .eq("id", 1)
        .maybeSingle();
      scoreV2 = !!(flagR.data as { score_v2?: boolean } | null)?.score_v2;
      if (scoreV2) {
        const ledgerRows = await pageAll<{
          id: string;
          canvasser_id: string | null;
          points: number | null;
        }>(
          (from, to) =>
            supabaseAdmin
              .from("canvasser_arcade_ledger" as never)
              .select("id, canvasser_id, points")
              .gte("day", data.log_start)
              .lte("day", data.log_end)
              .order("id", { ascending: true })
              .range(from, to) as never,
          (r) => String(r.id),
        );
        for (const l of ledgerRows) {
          if (!l.canvasser_id) continue;
          arcadePts[l.canvasser_id] = (arcadePts[l.canvasser_id] ?? 0) + Number(l.points ?? 0);
        }
      }
    } catch {
      scoreV2 = false; /* the score layer must never break the board */
    }

    return {
      points,
      dayPoints,
      volume,
      results,
      cancels,
      cancelledVol,
      officePoints,
      officeVolume,
      officeResults,
      officeCancels,
      officeCancelledVol,
      snapshotTeam,
      funnelSits,
      funnelLeads,
      bountyPts,
      dojoPts,
      dropPts,
      scoreV2,
      arcadePts,
      activeDays,
    };
  }
}

/**
 * Clock-in presence for a set of LA work days — which user_ids hold a
 * non-voided time_entries row on each log_date (log_date is the Pacific day
 * of the punch-in; the payroll triggers maintain it). Powers the owner's
 * 2026-09-11 rule: the daily dispatch roster and every donut/suspension
 * list count only people who clocked in for the day.
 *
 * Runs on the service client because plain canvassers can only SELECT their
 * own time_entries while the leaderboard and Daily Wrap are all-viewer
 * surfaces. Ships presence ONLY — never punch times, hours, or pay.
 */
export const getClockPresence = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const obj = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    const day = /^\d{4}-\d{2}-\d{2}$/;
    const raw = Array.isArray(obj.dates) ? obj.dates : [];
    if (raw.length === 0 || raw.length > 31) throw new Error("Invalid dates");
    const dates = [
      ...new Set(
        raw.map((d) => {
          if (typeof d !== "string" || !day.test(d)) throw new Error("Invalid dates");
          return d;
        }),
      ),
    ];
    return { dates };
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const byDate: Record<string, string[]> = {};
    const seen = new Set<string>();
    // Paged: lunch splits mean several entries per person per day, and the
    // suspension window's 15 days × roster can pass PostgREST's 1,000-row
    // cap — a truncated fetch would silently hide clocked-in reps.
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data: rows, error } = await supabaseAdmin
        .from("time_entries")
        .select("user_id, log_date")
        .in("log_date", data.dates)
        .is("voided_at", null)
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of rows ?? []) {
        const key = `${r.log_date}|${r.user_id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        (byDate[r.log_date] ??= []).push(r.user_id);
      }
      if ((rows ?? []).length < PAGE) break;
    }
    // Who is ON the clock right now — open (un-clocked-out) shifts. Small
    // set (≤ headcount), one page is plenty; used for the per-row live dot.
    const { data: openRows, error: openErr } = await supabaseAdmin
      .from("time_entries")
      .select("user_id")
      .is("clock_out", null)
      .is("voided_at", null)
      .limit(1000);
    if (openErr) throw openErr;
    const openNow = [...new Set((openRows ?? []).map((r) => r.user_id as string))];
    // Approved absences on the requested days, so dispatch/suspension can
    // say "excused" instead of letting a day off read as a no-show. Soft:
    // the table ships with migration 20261002180000 — any error means no
    // labels, never a failed presence fetch. Presence-only contract kept:
    // the kind ('sick'/'day_off'/…) is a label, not punch data.
    const excusedByDate: Record<string, Array<{ user_id: string; kind: string }>> = {};
    try {
      const { data: absRows } = await supabaseAdmin
        .from("day_off_requests")
        .select("user_id, absence_date, kind")
        .in("absence_date", data.dates)
        .eq("status", "approved")
        .limit(2000);
      for (const r of absRows ?? []) {
        (excusedByDate[r.absence_date] ??= []).push({ user_id: r.user_id, kind: r.kind });
      }
    } catch {
      /* table not deployed yet — no labels */
    }
    return { byDate, openNow, excusedByDate };
  });

/**
 * Per-rep "Confirmed Next Days" for one LA report day — the sum of
 * daily_logs.next_days (the Log form's "Next Days · confirmed to run
 * tomorrow" counter) across every office row a rep logged that day.
 * Powers the Daily Wrap's headline board (owner ask 2026-12-17: the wrap
 * should tell us how many confirmed next-days each CD rep got).
 *
 * Service client because daily_logs reads are RLS-scoped to self + staff
 * while the wrap is an all-viewer surface (getClockPresence precedent).
 * Ships one aggregate count per rep — never notes, doors, or raw rows.
 */
export const getNextDayCounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const obj = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    if (typeof obj.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(obj.date)) {
      throw new Error("Invalid date");
    }
    return { date: obj.date };
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const byUser: Record<string, number> = {};
    // Paged like getClockPresence: two-office days mean several rows per rep,
    // and a truncated page would silently under-count someone's day.
    const PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      const { data: rows, error } = await supabaseAdmin
        .from("daily_logs")
        .select("canvasser_id, next_days")
        .eq("log_date", data.date)
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (error) throw error;
      for (const r of rows ?? []) {
        byUser[r.canvasser_id] = (byUser[r.canvasser_id] ?? 0) + (r.next_days ?? 0);
      }
      if ((rows ?? []).length < PAGE) break;
    }
    return { byUser };
  });

/**
 * Company-wide funnel baseline for the canvasser page's shared rate engine
 * (owner decision, 2026-07-29: new reps see honest company averages, not
 * hardcoded starter rates and not their own RLS-scoped rows mislabeled as
 * "company"). Same transparency contract as getDispatchProduction: any
 * authenticated user, aggregates only — never raw rows.
 *
 * companyAvgCommission is the 60-day average confirmed sale price × the base
 * 1% commission rate (conservative; the 2% tier is deliberately ignored).
 */
export const getFunnelBaseline = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const obj = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    // "phone" scopes the baseline to confirmer-role accounts: dial→lead rates
    // are a different animal from door→lead rates, and a door baseline would
    // misprice a dial. Default stays the company-wide door baseline.
    const channel = obj.channel === "phone" ? ("phone" as const) : ("door" as const);
    return { channel };
  })
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const since = addDaysISO(laTodayISO(), -60);

    // Phone channel: restrict every aggregate to people holding the confirmer
    // role, so the baseline describes the phone room's own funnel. Thin data
    // → unusable rates → rates: null downstream (the honest empty state).
    let confirmerIds: Set<string> | null = null;
    if (data.channel === "phone") {
      const { data: confRoles, error } = await supabaseAdmin
        .from("user_roles")
        .select("user_id")
        .eq("role", "confirmer");
      if (error) throw error;
      confirmerIds = new Set((confRoles ?? []).map((r) => r.user_id as string));
    }

    // Sits + sales live in daily_logs; confirms live in daily_metrics (the
    // office pipeline — daily_logs.confirmed_leads has never been written);
    // the door pair is pin-era only. See SplitFunnelInputs in lib/funnel.
    const [logRows, metricRows, saleRows] = await Promise.all([
      pageAll<{
        canvasser_id: string;
        log_date: string;
        doors_knocked: number | null;
        demos_sits: number | null;
        sales: number | null;
      }>((from, to) =>
        supabaseAdmin
          .from("daily_logs")
          .select("canvasser_id, log_date, doors_knocked, demos_sits, sales")
          .gte("log_date", since)
          .order("id", { ascending: true })
          .range(from, to),
      ),
      pageAll<{ canvasser_id: string; metric_date: string; leads_confirmed: number | null }>(
        (from, to) =>
          supabaseAdmin
            .from("daily_metrics")
            .select("canvasser_id, metric_date, leads_confirmed")
            .gte("metric_date", since)
            .order("id", { ascending: true })
            .range(from, to),
      ),
      // WCC-cancelled sales pay nothing (calc v7 / useCanvasserStats parity)
      // — they must not prop up the projected average commission either.
      pageAll<{ canvasser_id: string | null; sale_amount: number | null }>((from, to) =>
        supabaseAdmin
          .from("leads")
          .select("canvasser_id, sale_amount")
          .eq("status", "confirmed")
          .eq("is_sale", true)
          .is("sale_cancelled_at", null)
          .gte("created_at", laMidnightUtcISO(since))
          .order("id", { ascending: true })
          .range(from, to),
      ),
    ]);

    // The era pair is PAIR-MATCHED: confirms count only on (rep, day)
    // combinations that actually logged doors. Pin adoption is partial, so
    // dividing everyone's confirms by only the pin-users' doors would
    // inflate lead-per-door ~10x — matched pairs keep both sides of the
    // fraction describing the same people on the same days.
    const split: SplitFunnelInputs = { ...EMPTY_SPLIT };
    const doorDays = new Set<string>();
    for (const r of logRows) {
      if (confirmerIds && !confirmerIds.has(r.canvasser_id)) continue;
      split.sits += r.demos_sits ?? 0;
      split.sales += r.sales ?? 0;
      if (r.log_date >= DOORS_TRACKED_SINCE && (r.doors_knocked ?? 0) > 0) {
        split.eraDoors += r.doors_knocked ?? 0;
        doorDays.add(`${r.canvasser_id}:${r.log_date}`);
      }
    }
    for (const m of metricRows) {
      if (confirmerIds && !confirmerIds.has(m.canvasser_id)) continue;
      split.confirmed += m.leads_confirmed ?? 0;
      if (
        m.metric_date >= DOORS_TRACKED_SINCE &&
        doorDays.has(`${m.canvasser_id}:${m.metric_date}`)
      ) {
        split.eraConfirmed += m.leads_confirmed ?? 0;
      }
    }

    // The avg commission stays COMPANY-WIDE on both channels: a confirmed
    // sale is worth the same dollars whoever sourced the lead, and the phone
    // room's own sale sample is too thin to price honestly.
    const revenue = saleRows.reduce((a, r) => a + Number(r.sale_amount ?? 0), 0);
    const avgSale = saleRows.length > 0 ? revenue / saleRows.length : 0;

    return { split, companyAvgCommission: avgSale * COMMISSION_BASE };
  });
