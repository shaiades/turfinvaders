// Daily Area Assignment engine (owner ask 2026-12-02): every morning, hand
// each van a target ZIP picked from market intelligence, split that ZIP's
// rested ground among the van's canvassers, and leave an audit trail of WHY.
//
// "Chess not checkers":
//   · ZIP scoring blends the Monday.com dispo prior (sit rate, close rate,
//     revenue) with recency — ground led-in yesterday is rested, dormant
//     winners resurface, and never-explored ZIPs get a scout bonus.
//   · Door rest: a turf whose polygon holds >= REST_PIN_MAX field_pins inside
//     the rest window (system_settings.daily_assignment_rest_days, default
//     14) is skipped, so nobody knocks the same doors twice in a few days.
//   · Van cohesion: one ZIP per van per day; the van's turfs are picked as a
//     proximity cluster and dealt to canvassers in nearest-neighbor order.
//   · Manager supremacy: the engine only fills turfs that are UNASSIGNED and
//     never unassigns. A manual assignment on the map always wins; the
//     update is guarded with `.is("assigned_user_id", null)` so a manager
//     writing at the same moment wins the race too.
//
// Inventory: existing unassigned turfs in the ZIP first; when the ZIP runs
// short, unpromoted RepCard history rings inside it are promoted into turfs
// (same promote-and-retire semantics as the ZIP sweep in
// src/lib/zip-history-sweep.ts) and assigned. ZIPs with no inventory at all
// are flagged "needs turf cutting" in the run summary.
//
// Callers:
//   1) pg_cron via pg_net with x-notify-secret (run_daily_area_assignment()):
//      ?task=assign each morning at 7:00 AM PT, ?task=refresh weekly.
//   2) A signed-in manager (owner/captain/office_staff JWT) from the
//      My Territory panel: {task: "assign", force: true} for Run Now,
//      {dry_run: true} for a preview that writes nothing.
//
// Deployed with --no-verify-jwt (pg_net can't sign a user JWT); both paths
// enforce their own auth. Secrets: NOTIFY_SECRET (shared with the notify-*
// functions). The Monday token for ?task=refresh comes from
// system_settings.monday_api_token, same as monday-live-dispatch.

import { createClient } from "jsr:@supabase/supabase-js@2";

const admin = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
);

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-notify-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });

// ── Tunables ─────────────────────────────────────────────────────────────────
const REST_PIN_MAX = 10; // >= this many knocks in the rest window → turf is hot
const ZIP_SCAN_LIMIT = 15; // best-scored ZIPs per office considered for inventory
const RING_DEDUPE_M = 120; // history ring whose centroid sits this close to a turf = duplicate
const MAX_PIN_ROWS = 30000; // safety cap on the rest-window pin fetch
// Sector cohesion (owner ask 2026-12-02): "do not send vans too far apart —
// they should all go north, or east, or south". The first van dealt in an
// office anchors the day's sector; every other van's ZIP scores are scaled
// by distance from that anchor, so the office hunts one part of the county.
const SECTOR_FREE_KM = 8; // this close to the anchor costs nothing
const SECTOR_FLOOR = 0.35; // a ZIP across the county keeps at most 35% of its score
const SECTOR_FADE_KM = 35; // score fades from 1 → floor across these km past the free zone

// ── Time helpers (everything business-facing runs on LA time) ────────────────
const LA = "America/Los_Angeles";
function laToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: LA });
}
function laDowToken(): string {
  return new Date().toLocaleDateString("en-US", { timeZone: LA, weekday: "short" }).slice(0, 3).toLowerCase(); // mon/tue/...
}
function laWeekMonday(): string {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: LA }));
  const dow = (now.getDay() + 6) % 7; // Mon=0
  now.setDate(now.getDate() - dow);
  return now.toISOString().slice(0, 10);
}
function laHour(dateIso: string): number {
  return Number(
    new Date(dateIso).toLocaleString("en-US", { timeZone: LA, hour: "numeric", hour12: false }),
  ) % 24;
}

// ── Geometry (mirrors src/lib/zip-history-sweep.ts, server-side) ─────────────
type LatLng = { lat: number; lng: number };
type Ring = Array<[number, number]>; // [lat, lng]
type ZctaBoundary = Ring[][];

const ZCTA_QUERY_URL =
  "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/PUMA_TAD_TAZ_UGA_ZCTA/MapServer/1/query";

function toRings(coords: number[][][]): Ring[] {
  return coords.map((ring) => ring.map(([lng, lat]) => [lat, lng] as [number, number]));
}

async function fetchZctaBoundaries(zips: string[]): Promise<Map<string, ZctaBoundary>> {
  const out = new Map<string, ZctaBoundary>();
  const need = [...new Set(zips)].filter((z) => /^\d{5}$/.test(z));
  if (need.length === 0) return out;
  const params = new URLSearchParams({
    where: `ZCTA5 IN (${need.map((z) => `'${z}'`).join(",")})`,
    inSR: "4326",
    outSR: "4326",
    outFields: "ZCTA5",
    returnGeometry: "true",
    geometryPrecision: "5",
    maxAllowableOffset: "0.0002",
    f: "geojson",
  });
  const res = await fetch(`${ZCTA_QUERY_URL}?${params}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`ZCTA lookup failed (${res.status})`);
  const data = (await res.json()) as {
    features?: Array<{
      properties?: Record<string, unknown>;
      geometry?: { type?: string; coordinates?: unknown };
    }>;
  };
  for (const f of data.features ?? []) {
    const zip = String(f.properties?.ZCTA5 ?? f.properties?.GEOID ?? "");
    if (!/^\d{5}$/.test(zip)) continue;
    const g = f.geometry;
    if (g?.type === "Polygon") out.set(zip, [toRings(g.coordinates as number[][][])]);
    else if (g?.type === "MultiPolygon") {
      out.set(zip, (g.coordinates as number[][][][]).map(toRings));
    }
  }
  return out;
}

/** Even-odd ray cast across every ring (holes/multipart fall out of parity). */
function insideBoundary(lat: number, lng: number, polys: ZctaBoundary): boolean {
  let inside = false;
  for (const poly of polys) {
    for (const ring of poly) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [latI, lngI] = ring[i];
        const [latJ, lngJ] = ring[j];
        if (latI > lat !== latJ > lat && lng < ((lngJ - lngI) * (lat - latI)) / (latJ - latI) + lngI) {
          inside = !inside;
        }
      }
    }
  }
  return inside;
}

/** Rough ZCTA center: mean of the outer-ring vertices (plenty for sector
 *  distances measured in miles). */
function boundaryCenter(polys: ZctaBoundary): LatLng {
  let lat = 0,
    lng = 0,
    n = 0;
  for (const poly of polys) {
    for (const [la, ln] of poly[0] ?? []) {
      lat += la;
      lng += ln;
      n++;
    }
  }
  return n > 0 ? { lat: lat / n, lng: lng / n } : { lat: 0, lng: 0 };
}

/** 1 inside the free radius, fading linearly to SECTOR_FLOOR across
 *  SECTOR_FADE_KM — keeps the office's vans in one sector of the county. */
function sectorFactor(distKm: number): number {
  if (distKm <= SECTOR_FREE_KM) return 1;
  const fade = Math.min((distKm - SECTOR_FREE_KM) / SECTOR_FADE_KM, 1);
  return 1 - fade * (1 - SECTOR_FLOOR);
}

type BBox = { s: number; n: number; w: number; e: number };
function pointsBBox(pts: LatLng[]): BBox {
  const b: BBox = { s: 90, n: -90, w: 180, e: -180 };
  for (const p of pts) {
    if (p.lat < b.s) b.s = p.lat;
    if (p.lat > b.n) b.n = p.lat;
    if (p.lng < b.w) b.w = p.lng;
    if (p.lng > b.e) b.e = p.lng;
  }
  return b;
}
function centroid(pts: LatLng[]): LatLng {
  let lat = 0,
    lng = 0;
  for (const p of pts) {
    lat += p.lat;
    lng += p.lng;
  }
  return { lat: lat / pts.length, lng: lng / pts.length };
}
function haversineM(a: LatLng, b: LatLng): number {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}
/** Point-in-polygon for a turf's own ring. */
function insideRing(lat: number, lng: number, pts: LatLng[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i],
      b = pts[j];
    if (a.lat > lat !== b.lat > lat && lng < ((b.lng - a.lng) * (lat - a.lat)) / (b.lat - a.lat) + a.lng) {
      inside = !inside;
    }
  }
  return inside;
}

/** Same uuid→HSL hash as src/lib/assignee-colors.ts, so engine-assigned turfs
 *  carry the assignee's color in the stored column too (the per-canvasser
 *  field view renders the stored color). */
function assigneeColor(userId: string): string {
  let h = 0;
  for (let i = 0; i < userId.length; i++) h = (h * 31 + userId.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 85% 55%)`;
}

// ── ZIP scoring ──────────────────────────────────────────────────────────────
type ZipPerf = {
  zip: string;
  office: string | null;
  top_city: string | null;
  leads_30d: number;
  leads_90d: number;
  last_lead_at: string | null;
  appts: number;
  issued: number;
  sits: number;
  sold: number;
  revenue: number;
  peak_hours: number[];
};

type ZipScore = {
  zip: string;
  score: number;
  reasons: Record<string, unknown>;
  perf: ZipPerf;
};

/**
 * score = (quality + scout bonus) × rest × pressure
 *   quality   0–100 from the dispo prior: sit rate (45%), close rate (25%),
 *             total revenue (30%), each normalized against a good-zip bar.
 *   scout     +12 when we've issued < 8 appointments ever — unknown ground
 *             deserves probing (exploration), but never outranks a proven
 *             winner at full rest.
 *   rest      days since the last lead set there, scaled over 21 days and
 *             clamped to [0.25, 1.25] — yesterday's ground is cold, a
 *             3-week-rested winner gets a bonus.
 *   pressure  ×0.7 when 25+ leads came out of the ZIP inside 30 days —
 *             heavily farmed ground backs off even if rest looks OK.
 */
function scoreZip(p: ZipPerf, now: Date): ZipScore {
  const sitRate = (p.sits + 1) / (p.issued + 4);
  const closeRate = (p.sold + 0.5) / (p.issued + 8);
  const sitNorm = Math.min(sitRate / 0.45, 1);
  const closeNorm = Math.min(closeRate / 0.15, 1);
  const revNorm = Math.min(p.revenue / 120000, 1);
  const quality = 100 * (0.45 * sitNorm + 0.25 * closeNorm + 0.3 * revNorm);
  const scout = p.issued < 8 ? 12 : 0;
  const days = p.last_lead_at
    ? Math.max(0, (now.getTime() - new Date(p.last_lead_at).getTime()) / 86400000)
    : 999;
  const rest = Math.min(Math.max(days / 21, 0.25), 1.25);
  const pressure = p.leads_30d >= 25 ? 0.7 : 1;
  const score = (quality + scout) * rest * pressure;
  return {
    zip: p.zip,
    score: Math.round(score * 10) / 10,
    reasons: {
      quality: Math.round(quality),
      sit_rate: Math.round(sitRate * 100) / 100,
      close_rate: Math.round(closeRate * 100) / 100,
      revenue: p.revenue,
      scout_bonus: scout,
      rest_days: Math.min(Math.round(days), 999),
      rest_multiplier: Math.round(rest * 100) / 100,
      pressure_multiplier: pressure,
      peak_hours: p.peak_hours,
    },
    perf: p,
  };
}

// ── Auth ─────────────────────────────────────────────────────────────────────
const MANAGER_ROLES = new Set(["owner", "captain", "office_staff"]);

async function callerIsAuthorized(req: Request): Promise<{ ok: boolean; userId: string | null }> {
  const secret = Deno.env.get("NOTIFY_SECRET");
  if (secret && req.headers.get("x-notify-secret") === secret) return { ok: true, userId: null };
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return { ok: false, userId: null };
  const { data, error } = await admin.auth.getUser(jwt);
  if (error || !data?.user) return { ok: false, userId: null };
  const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", data.user.id);
  const isManager = (roles ?? []).some((r) => MANAGER_ROLES.has(String(r.role)));
  return { ok: isManager, userId: isManager ? data.user.id : null };
}

// ── Assignment task ──────────────────────────────────────────────────────────
type TurfRow = {
  id: string;
  name: string;
  zip: string | null;
  assigned_at: string | null;
  polygon_coordinates: LatLng[];
};
type Candidate = TurfRow & { center: LatLng; restPins: number };

async function fetchRecentPins(restDays: number, today: string): Promise<LatLng[]> {
  const since = new Date(new Date(`${today}T00:00:00`).getTime() - restDays * 86400000)
    .toISOString()
    .slice(0, 10);
  const pins: LatLng[] = [];
  for (let from = 0; from < MAX_PIN_ROWS; from += 1000) {
    const { data, error } = await admin
      .from("field_pins")
      .select("lat, lng")
      .gte("log_date", since)
      .range(from, from + 999);
    if (error) throw error;
    for (const p of data ?? []) {
      if (typeof p.lat === "number" && typeof p.lng === "number") {
        pins.push({ lat: p.lat, lng: p.lng });
      }
    }
    if ((data ?? []).length < 1000) break;
  }
  return pins;
}

function countPinsInside(poly: LatLng[], box: BBox, pins: LatLng[]): number {
  let n = 0;
  for (const p of pins) {
    if (p.lat < box.s || p.lat > box.n || p.lng < box.w || p.lng > box.e) continue;
    if (insideRing(p.lat, p.lng, poly)) n++;
    if (n >= REST_PIN_MAX) return n; // threshold hit — no need to keep counting
  }
  return n;
}

type HistoryRing = {
  id: string;
  rep_name: string | null;
  polygon_coordinates: LatLng[];
};

async function fetchHistoryRings(): Promise<HistoryRing[]> {
  const rows: HistoryRing[] = [];
  for (let from = 0; from < 20000; from += 500) {
    const { data, error } = await admin
      .from("repcard_territory_history")
      .select("id, rep_name, polygon_coordinates")
      .range(from, from + 499);
    if (error) throw error;
    rows.push(...((data ?? []) as unknown as HistoryRing[]));
    if ((data ?? []).length < 500) break;
  }
  return rows.filter((r) => (r.polygon_coordinates ?? []).length >= 3);
}

/** Nearest-neighbor chain from a seed: keeps a van's turfs walkably close and
 *  deals consecutive chunks to each canvasser — neighbors knock neighbors. */
function clusterChain(cands: Candidate[], seed: Candidate, count: number): Candidate[] {
  const picked = [seed];
  const rest = cands.filter((c) => c.id !== seed.id);
  while (picked.length < count && rest.length > 0) {
    const tail = picked[picked.length - 1];
    let bestIdx = 0;
    let bestD = Infinity;
    for (let i = 0; i < rest.length; i++) {
      const d = haversineM(tail.center, rest[i].center);
      if (d < bestD) {
        bestD = d;
        bestIdx = i;
      }
    }
    picked.push(rest.splice(bestIdx, 1)[0]);
  }
  return picked;
}

async function runAssign(opts: {
  force: boolean;
  dryRun: boolean;
  triggeredBy: string | null;
}): Promise<Response> {
  const today = laToday();
  const now = new Date();

  const { data: settings } = await admin
    .from("system_settings")
    .select(
      "daily_assignment_enabled, daily_assignment_rest_days, daily_assignment_turfs_per_canvasser, daily_assignment_excluded_teams",
    )
    .limit(1)
    .maybeSingle();
  const enabled = settings?.daily_assignment_enabled === true;
  const restDays = Number(settings?.daily_assignment_rest_days ?? 14);
  const turfsPer = Math.max(1, Number(settings?.daily_assignment_turfs_per_canvasser ?? 1));
  const excludedTeams = new Set<string>(
    (settings?.daily_assignment_excluded_teams as string[] | null) ?? ["Confirmation"],
  );

  if (!enabled && !opts.force) {
    return json({ ok: true, skipped: "daily_assignment_enabled is off" });
  }

  // Idempotence: the morning cron fires once, but belt-and-suspenders — a
  // successful auto run today means a second auto call is a no-op.
  if (!opts.force) {
    const { data: prior } = await admin
      .from("assignment_runs")
      .select("id")
      .eq("run_date", today)
      .eq("mode", "auto")
      .eq("status", "ok")
      .limit(1);
    if ((prior ?? []).length > 0) return json({ ok: true, skipped: "already ran today" });
  }

  // ── Roster: vans → working canvassers ──────────────────────────────────────
  const { data: roleRows } = await admin
    .from("user_roles")
    .select("user_id, role")
    .in("role", ["canvasser", "captain"]);
  const fieldIds = [...new Set((roleRows ?? []).map((r) => String(r.user_id)))];
  const { data: profs } = await admin
    .from("profiles")
    .select("id, display_name, team_id, is_placeholder")
    .in("id", fieldIds.length > 0 ? fieldIds : ["00000000-0000-0000-0000-000000000000"]);
  const { data: teams } = await admin.from("teams").select("id, name, office_location");

  // Full-day day-offs today: standing (respawn_recurring) + this week's
  // approved one-time requests. A half-day off still gets ground.
  const dow = laDowToken();
  const offIds = new Set<string>();
  const fullDay = (shifts: unknown): boolean => {
    const s = (shifts as string[] | null) ?? [];
    return s.includes(`${dow}_am`) && s.includes(`${dow}_pm`);
  };
  const { data: recurring } = await admin
    .from("respawn_recurring")
    .select("user_id, approved_shifts, status")
    .in("status", ["approved", "partial"]);
  for (const r of recurring ?? []) if (fullDay(r.approved_shifts)) offIds.add(String(r.user_id));
  const { data: requests } = await admin
    .from("respawn_requests")
    .select("user_id, shifts, status")
    .eq("week_start", laWeekMonday())
    .eq("status", "approved");
  for (const r of requests ?? []) if (fullDay(r.shifts)) offIds.add(String(r.user_id));

  type Van = {
    id: string;
    name: string;
    office: string;
    members: Array<{ id: string; name: string }>;
  };
  const vans: Van[] = [];
  for (const t of teams ?? []) {
    if (excludedTeams.has(String(t.name))) continue;
    const members = (profs ?? [])
      .filter(
        (p) =>
          p.team_id === t.id &&
          p.is_placeholder !== true &&
          !offIds.has(String(p.id)),
      )
      .map((p) => ({ id: String(p.id), name: String(p.display_name ?? "Canvasser") }));
    if (members.length === 0) continue;
    vans.push({
      id: String(t.id),
      name: String(t.name),
      office: String(t.office_location ?? "San Diego"),
      members,
    });
  }
  if (vans.length === 0) return json({ ok: false, error: "no vans with field members" }, 200);

  // ── Market scores ──────────────────────────────────────────────────────────
  const { data: perfRows } = await admin.from("zip_performance").select("*");
  const scored = ((perfRows ?? []) as ZipPerf[])
    .filter((p) => p.office)
    .map((p) => scoreZip(p, now));
  const byOffice = new Map<string, ZipScore[]>();
  for (const s of scored) {
    const list = byOffice.get(String(s.perf.office)) ?? [];
    list.push(s);
    byOffice.set(String(s.perf.office), list);
  }
  for (const list of byOffice.values()) list.sort((a, b) => b.score - a.score);

  // ZIPs already dealt today (an earlier manual run, or another van this run).
  const takenZips = new Set<string>();
  {
    const { data: todayRuns } = await admin
      .from("assignment_runs")
      .select("id")
      .eq("run_date", today)
      .in("mode", ["auto", "manual"]);
    const runIds = (todayRuns ?? []).map((r) => String(r.id));
    if (runIds.length > 0) {
      const { data: items } = await admin
        .from("assignment_run_items")
        .select("zip")
        .in("run_id", runIds);
      for (const i of items ?? []) if (i.zip) takenZips.add(String(i.zip));
    }
  }

  // ── Ground truth: pins, open turfs, history rings ──────────────────────────
  const pins = await fetchRecentPins(restDays, today);
  // ~1,900 turfs live in prod — page past PostgREST's 1000-row cap.
  const turfRows: TurfRow[] = [];
  const allAssignedCenters: LatLng[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await admin
      .from("turfs")
      .select("id, name, zip, assigned_at, assigned_user_id, polygon_coordinates")
      .range(from, from + 999);
    if (error) throw error;
    for (const t of (data ?? []) as Array<TurfRow & { assigned_user_id: string | null }>) {
      const pts = (t.polygon_coordinates ?? []) as LatLng[];
      if (pts.length < 3) continue;
      if (t.assigned_user_id === null) turfRows.push(t);
      else allAssignedCenters.push(centroid(pts));
    }
    if ((data ?? []).length < 1000) break;
  }
  const openTurfs: Array<TurfRow & { center: LatLng }> = turfRows.map((t) => ({
    ...t,
    center: centroid(t.polygon_coordinates),
  }));
  const rings = await fetchHistoryRings();
  const ringCenters = rings.map((r) => ({ ring: r, center: centroid(r.polygon_coordinates) }));

  // Boundaries for the ZIPs we might scan, one batched Census call per office.
  const scanZips: string[] = [];
  for (const [office, list] of byOffice) {
    if (!vans.some((v) => v.office === office)) continue;
    scanZips.push(...list.slice(0, ZIP_SCAN_LIMIT + vans.length * 2).map((s) => s.zip));
  }
  const boundaries = await fetchZctaBoundaries(scanZips);

  // ── Deal ground to vans ────────────────────────────────────────────────────
  // Rotate which van picks first by day-of-year so the same van doesn't own
  // the best ZIP forever.
  const dayOfYear = Math.floor(
    (new Date(`${today}T00:00:00`).getTime() - new Date(`${today.slice(0, 4)}-01-01T00:00:00`).getTime()) /
      86400000,
  );
  vans.sort((a, b) => a.name.localeCompare(b.name));
  const rotated = vans.map((_, i) => vans[(i + dayOfYear) % vans.length]);

  type PlanItem = {
    team_id: string;
    team_name: string;
    zip: string;
    turf_id: string | null;
    turf_name: string;
    assigned_user_id: string;
    assigned_user_name: string;
    score: number;
    reasons: Record<string, unknown>;
    // pending write:
    write: { kind: "update"; turfId: string } | {
      kind: "insert";
      ringId: string;
      polygon: LatLng[];
    };
  };
  const plan: PlanItem[] = [];
  const vanPlans: Array<Record<string, unknown>> = [];
  const shortfallZips: Array<{ zip: string; missing: number }> = [];
  // First van dealt per office anchors the day's sector (north/east/south…);
  // later vans' ZIPs are score-scaled by distance from it.
  const sectorAnchor = new Map<string, LatLng>();

  for (const van of rotated) {
    const anchor = sectorAnchor.get(van.office) ?? null;
    const ranked = (byOffice.get(van.office) ?? [])
      .filter((s) => !takenZips.has(s.zip))
      .map((s) => {
        const boundary = boundaries.get(s.zip);
        if (!anchor || !boundary) return { zs: s, eff: s.score, distKm: null as number | null };
        const distKm = haversineM(anchor, boundaryCenter(boundary)) / 1000;
        return { zs: s, eff: s.score * sectorFactor(distKm), distKm };
      })
      .sort((a, b) => b.eff - a.eff);
    const needed = van.members.length * turfsPer;
    let dealt = false;

    for (const { zs, distKm } of ranked.slice(0, ZIP_SCAN_LIMIT)) {
      const boundary = boundaries.get(zs.zip);
      if (!boundary) continue;

      // Eligible existing turfs: centroid in ZIP, rested.
      const candidates: Candidate[] = [];
      for (const t of openTurfs) {
        if (t.zip && t.zip !== zs.zip) continue;
        if (!t.zip && !insideBoundary(t.center.lat, t.center.lng, boundary)) continue;
        if (!t.zip) t.zip = zs.zip; // cache for the write below
        const box = pointsBBox(t.polygon_coordinates);
        const restPins = countPinsInside(t.polygon_coordinates, box, pins);
        if (restPins >= REST_PIN_MAX) continue;
        candidates.push({ ...t, restPins });
      }

      // History rings fill the gap: inside ZIP, rested, not duplicating any
      // live turf (assigned or not).
      const ringCands: Array<{ ring: HistoryRing; center: LatLng; restPins: number }> = [];
      if (candidates.length < needed) {
        const liveCenters = [
          ...openTurfs.map((t) => t.center),
          ...allAssignedCenters,
        ];
        for (const rc of ringCenters) {
          if (!insideBoundary(rc.center.lat, rc.center.lng, boundary)) continue;
          if (liveCenters.some((c) => haversineM(c, rc.center) < RING_DEDUPE_M)) continue;
          const box = pointsBBox(rc.ring.polygon_coordinates);
          const restPins = countPinsInside(rc.ring.polygon_coordinates, box, pins);
          if (restPins >= REST_PIN_MAX) continue;
          ringCands.push({ ...rc, restPins });
          if (candidates.length + ringCands.length >= needed * 2) break; // enough slack
        }
      }

      const available = candidates.length + ringCands.length;
      if (available === 0) {
        shortfallZips.push({ zip: zs.zip, missing: needed });
        continue; // nothing to walk here — next ZIP
      }

      // Merge rings in as candidates (sorted after real turfs by rest, then
      // promoted only if actually dealt).
      const merged: Candidate[] = [
        ...candidates,
        ...ringCands.map((rc) => ({
          id: `ring:${rc.ring.id}`,
          name: "",
          zip: zs.zip,
          assigned_at: null,
          polygon_coordinates: rc.ring.polygon_coordinates,
          center: rc.center,
          restPins: rc.restPins,
        })),
      ];
      // Most-rested first; ties → longest-idle first (null assigned_at = never).
      merged.sort((a, b) => {
        if (a.restPins !== b.restPins) return a.restPins - b.restPins;
        const at = a.assigned_at ? Date.parse(a.assigned_at) : 0;
        const bt = b.assigned_at ? Date.parse(b.assigned_at) : 0;
        return at - bt;
      });

      const take = Math.min(needed, merged.length);
      const cluster = clusterChain(merged, merged[0], take);
      if (merged.length < needed) {
        shortfallZips.push({ zip: zs.zip, missing: needed - merged.length });
      }

      // Deal consecutive chain chunks per canvasser — neighbors stay neighbors.
      let idx = 0;
      let ringSeq = 1;
      const memberLines: Array<Record<string, unknown>> = [];
      for (const member of van.members) {
        const mine = cluster.slice(idx, idx + turfsPer);
        idx += turfsPer;
        for (const turf of mine) {
          const isRing = turf.id.startsWith("ring:");
          const turfName = isRing ? `${zs.zip} · auto ${ringSeq++}` : turf.name;
          plan.push({
            team_id: van.id,
            team_name: van.name,
            zip: zs.zip,
            turf_id: isRing ? null : turf.id,
            turf_name: turfName,
            assigned_user_id: member.id,
            assigned_user_name: member.name,
            score: zs.score,
            reasons: {
              ...zs.reasons,
              rest_pins_in_turf: turf.restPins,
              promoted_from_history: isRing ? turf.id.slice(5) : undefined,
              sector_distance_km: distKm === null ? undefined : Math.round(distKm * 10) / 10,
            },
            write: isRing
              ? { kind: "insert", ringId: turf.id.slice(5), polygon: turf.polygon_coordinates }
              : { kind: "update", turfId: turf.id },
          });
        }
        memberLines.push({
          canvasser: member.name,
          turfs: mine.map((t) =>
            t.id.startsWith("ring:") ? `${zs.zip} · auto` : t.name,
          ),
        });
        // Mark dealt turfs as no longer open for later vans.
        for (const t of mine) {
          const i = openTurfs.findIndex((o) => o.id === t.id);
          if (i >= 0) openTurfs.splice(i, 1);
        }
      }

      takenZips.add(zs.zip);
      if (!sectorAnchor.has(van.office)) {
        sectorAnchor.set(van.office, boundaryCenter(boundary));
      }
      vanPlans.push({
        van: van.name,
        office: van.office,
        zip: zs.zip,
        city: zs.perf.top_city,
        zip_score: zs.score,
        peak_hours: zs.perf.peak_hours,
        sector_distance_km: distKm === null ? undefined : Math.round(distKm * 10) / 10,
        canvassers: memberLines,
        turfs_dealt: take,
        turfs_needed: needed,
      });
      dealt = true;
      break;
    }

    if (!dealt) {
      vanPlans.push({
        van: van.name,
        office: van.office,
        zip: null,
        note: "no rested inventory in the top ZIPs — cut new turfs or lower rest threshold",
      });
    }
  }

  // ── Write (unless dry run) ─────────────────────────────────────────────────
  let wrote = 0;
  const skippedRaces: string[] = [];
  if (!opts.dryRun) {
    for (const item of plan) {
      if (item.write.kind === "update") {
        // Guard: only fills what is STILL empty — a manager who assigned this
        // turf between our read and now wins.
        const { data: updated, error } = await admin
          .from("turfs")
          .update({
            assigned_user_id: item.assigned_user_id,
            assigned_by: null,
            color: assigneeColor(item.assigned_user_id),
            zip: item.zip,
          })
          .eq("id", item.write.turfId)
          .is("assigned_user_id", null)
          .select("id");
        if (error) throw error;
        if ((updated ?? []).length === 0) {
          skippedRaces.push(item.turf_name);
          continue;
        }
      } else {
        const { data: inserted, error } = await admin
          .from("turfs")
          .insert({
            name: item.turf_name,
            color: assigneeColor(item.assigned_user_id),
            polygon_coordinates: item.write.polygon,
            assigned_user_id: item.assigned_user_id,
            zip: item.zip,
            source: "history",
          })
          .select("id");
        if (error) throw error;
        item.turf_id = inserted?.[0]?.id ?? null;
        // Promote-and-retire, same as the ZIP sweep: the ring is now a live turf.
        await admin.from("repcard_territory_history").delete().eq("id", item.write.ringId);
      }
      wrote++;
    }
  }

  // ── Record the run ─────────────────────────────────────────────────────────
  const summary = {
    vans: vanPlans,
    shortfall_zips: shortfallZips,
    rest_days: restDays,
    turfs_per_canvasser: turfsPer,
    pins_in_rest_window: pins.length,
    skipped_races: skippedRaces,
    day_offs_excluded: offIds.size,
  };
  let runId: string | null = null;
  if (!opts.dryRun) {
    const { data: run, error } = await admin
      .from("assignment_runs")
      .insert({
        run_date: today,
        mode: opts.force ? "manual" : "auto",
        triggered_by: opts.triggeredBy,
        status: plan.length > 0 ? "ok" : "no_inventory",
        summary,
      })
      .select("id")
      .single();
    if (error) throw error;
    runId = run.id;
    if (plan.length > 0) {
      const { error: itemsErr } = await admin.from("assignment_run_items").insert(
        plan
          .filter((p) => !skippedRaces.includes(p.turf_name))
          .map((p) => ({
            run_id: runId,
            team_id: p.team_id,
            team_name: p.team_name,
            zip: p.zip,
            turf_id: p.turf_id,
            turf_name: p.turf_name,
            assigned_user_id: p.assigned_user_id,
            assigned_user_name: p.assigned_user_name,
            score: p.score,
            reasons: p.reasons,
          })),
      );
      if (itemsErr) throw itemsErr;
    }
  }

  return json({ ok: true, dry_run: opts.dryRun, run_id: runId, assigned: wrote, summary });
}

// ── Weekly stats refresh from Monday's Incoming Leads board ──────────────────
// Lead-side columns only (volume, recency, peak hours): the dispo prior from
// the backfill is slow-moving and stays put. Zip parsed from the address text,
// so no geometry is needed.
async function runRefresh(): Promise<Response> {
  const { data: settings } = await admin
    .from("system_settings")
    .select("monday_api_token, incoming_leads_board_id")
    .limit(1)
    .maybeSingle();
  const token = settings?.monday_api_token ? String(settings.monday_api_token) : null;
  const boardId = String(settings?.incoming_leads_board_id ?? "4155518549");
  if (!token) return json({ ok: false, error: "no monday_api_token in system_settings" }, 200);

  const ZIP_RE = /\b(9\d{4})\b/;
  type Agg = {
    leads_all: number;
    leads_30d: number;
    leads_90d: number;
    last: string | null;
    hours: number[];
    cities: Map<string, number>;
  };
  const agg = new Map<string, Agg>();
  const now = Date.now();

  let cursor: string | null = null;
  for (let page = 0; page < 40; page++) {
    const q = cursor
      ? `{ next_items_page(cursor:"${cursor}", limit:500) { cursor items { created_at column_values(ids:["location"]) { text } } } }`
      : `{ boards(ids:[${boardId}]) { items_page(limit:500) { cursor items { created_at column_values(ids:["location"]) { text } } } } }`;
    const res = await fetch("https://api.monday.com/v2", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: token },
      body: JSON.stringify({ query: q }),
    });
    type MondayPage = {
      cursor: string | null;
      items: Array<{ created_at?: string; column_values?: Array<{ text?: string }> }>;
    };
    const body = (await res.json()) as {
      errors?: unknown;
      data: { next_items_page?: MondayPage; boards?: Array<{ items_page?: MondayPage }> };
    };
    if (body.errors) throw new Error(JSON.stringify(body.errors));
    const pageData: MondayPage | undefined = cursor
      ? body.data.next_items_page
      : body.data.boards?.[0]?.items_page;
    if (!pageData) break;
    for (const it of pageData.items ?? []) {
      const addr: string = it.column_values?.[0]?.text ?? "";
      const m = ZIP_RE.exec(addr);
      if (!m) continue;
      const zip = m[1];
      const a = agg.get(zip) ?? {
        leads_all: 0,
        leads_30d: 0,
        leads_90d: 0,
        last: null,
        hours: new Array(24).fill(0),
        cities: new Map(),
      };
      a.leads_all++;
      const created = it.created_at ? String(it.created_at) : null;
      if (created) {
        const ageDays = (now - Date.parse(created)) / 86400000;
        if (ageDays <= 30) a.leads_30d++;
        if (ageDays <= 90) a.leads_90d++;
        if (!a.last || created > a.last) a.last = created;
        a.hours[laHour(created)]++;
      }
      const parts = addr.split(",").map((s) => s.trim());
      const city =
        parts.length >= 3 ? (parts[parts.length - 1].toUpperCase().startsWith("US") ? parts[parts.length - 3] : parts[parts.length - 2]) : "";
      if (city) a.cities.set(city, (a.cities.get(city) ?? 0) + 1);
      agg.set(zip, a);
    }
    cursor = pageData.cursor;
    if (!cursor) break;
  }

  const officeFor = (zip: string): string | null => {
    const p3 = zip.slice(0, 3);
    if (["919", "920", "921"].includes(p3)) return "San Diego";
    if (zip.startsWith("90") || ["925", "926", "927", "928"].includes(p3)) return "Orange County";
    return null;
  };

  const rows = [...agg.entries()].map(([zip, a]) => {
    const peak = a.hours
      .map((n, h) => [h, n] as const)
      .filter(([, n]) => n > 0)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 3)
      .map(([h]) => h);
    const topCity = [...a.cities.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? null;
    return {
      zip,
      office: officeFor(zip),
      top_city: topCity,
      leads_all: a.leads_all,
      leads_30d: a.leads_30d,
      leads_90d: a.leads_90d,
      last_lead_at: a.last,
      peak_hours: peak,
      source: "live",
      updated_at: new Date().toISOString(),
    };
  });

  // PostgREST upsert updates only the columns present in the payload — the
  // dispo prior (appts/issued/sits/sold/revenue) is untouched.
  for (let i = 0; i < rows.length; i += 200) {
    const { error } = await admin
      .from("zip_performance")
      .upsert(rows.slice(i, i + 200), { onConflict: "zip" });
    if (error) throw error;
  }
  return json({ ok: true, refreshed_zips: rows.length });
}

// ── HTTP entry ───────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") {
    return new Response("method not allowed", { status: 405, headers: CORS });
  }
  const auth = await callerIsAuthorized(req);
  if (!auth.ok) return json({ ok: false, error: "unauthorized" }, 401);

  const url = new URL(req.url);
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const task = String(body.task ?? url.searchParams.get("task") ?? "assign");

  try {
    if (task === "refresh") return await runRefresh();
    return await runAssign({
      force: body.force === true,
      dryRun: body.dry_run === true,
      triggeredBy: auth.userId,
    });
  } catch (e) {
    console.error("daily-area-assignment failed", e instanceof Error ? e.message : e);
    return json({ ok: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
