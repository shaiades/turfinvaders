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
// Mentor morning text (owner ask 2026-12-07): "text each mentor their area
// every day with an exact list of each rep and what address to drop them off
// at, in exact order. Tell them approx how many doors are in a given area —
// 75–150 doors depending how far from the office (closer = bigger area)."
const DOORS_NEAR = 150; // per-canvasser door target at/inside DOOR_NEAR_KM
const DOORS_FAR = 75; // per-canvasser door target at/beyond DOOR_FAR_KM
const DOOR_NEAR_KM = 16; // ~10 miles from the office
const DOOR_FAR_KM = 48; // ~30 miles
const MAX_TURFS_PER_MEMBER = 4; // small turfs stack toward the door target, capped
const OSM_BUDGET_PER_RUN = 20; // Overpass building counts per run; cached on the turf forever
const M2_PER_DOOR = 1300; // area fallback: SoCal suburbia, streets included

// Geocoded from the owner-provided office addresses (2026-12-07).
const OFFICES: Record<string, { pt: LatLng; label: string }> = {
  "San Diego": {
    pt: { lat: 33.12924, lng: -117.32739 },
    label: "5375 Avenida Encinas, Carlsbad",
  },
  "Orange County": {
    pt: { lat: 33.63403, lng: -117.73345 },
    label: "9631 Irvine Center Dr, Irvine",
  },
};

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

/** Per-canvasser door target: 150 close to the office, fading linearly to 75
 *  at DOOR_FAR_KM — the farther the van drives, the less knocking time left. */
function doorTarget(officeKm: number): number {
  if (officeKm <= DOOR_NEAR_KM) return DOORS_NEAR;
  if (officeKm >= DOOR_FAR_KM) return DOORS_FAR;
  const f = (officeKm - DOOR_NEAR_KM) / (DOOR_FAR_KM - DOOR_NEAR_KM);
  return Math.round(DOORS_NEAR - f * (DOORS_NEAR - DOORS_FAR));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Shoelace area on an equirectangular projection around the centroid —
 *  plenty accurate for turf-sized polygons. */
function polygonAreaM2(poly: LatLng[]): number {
  const c = centroid(poly);
  const mLat = 111320;
  const mLng = 111320 * Math.cos((c.lat * Math.PI) / 180);
  let area = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = (poly[i].lng - c.lng) * mLng;
    const yi = (poly[i].lat - c.lat) * mLat;
    const xj = (poly[j].lng - c.lng) * mLng;
    const yj = (poly[j].lat - c.lat) * mLat;
    area += xj * yi - xi * yj;
  }
  return Math.abs(area / 2);
}

/** Residential building count inside the turf from OpenStreetMap (Overpass).
 *  null on any failure — callers fall back to the area estimate. */
async function osmDoorCount(poly: LatLng[]): Promise<number | null> {
  try {
    await sleep(300); // Overpass politeness between queries
    const polyStr = poly.map((p) => `${p.lat.toFixed(6)} ${p.lng.toFixed(6)}`).join(" ");
    const homes =
      "house|detached|semidetached_house|residential|apartments|terrace|bungalow|static_caravan|yes";
    const q =
      `[out:json][timeout:10];(` +
      `way["building"~"^(${homes})$"](poly:"${polyStr}");` +
      `relation["building"~"^(${homes})$"](poly:"${polyStr}");` +
      `);out count;`;
    const res = await fetch("https://overpass-api.de/api/interpreter", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "data=" + encodeURIComponent(q),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      elements?: Array<{ type?: string; tags?: Record<string, string> }>;
    };
    const el = (data.elements ?? []).find((e) => e.type === "count");
    const n = Number(el?.tags?.total ?? NaN);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

/** Nearest street address for a drop-off point. ArcGIS first: Nominatim and
 *  Photon both 403 Supabase egress IPs (seen in function logs 2026-12-08),
 *  while Esri's keyless reverseGeocode allows light non-stored use anywhere.
 *  null → the text falls back to the turf name + maps link. */
async function reverseGeocode(p: LatLng): Promise<string | null> {
  return (await arcgisReverse(p)) ?? (await nominatimReverse(p)) ?? (await photonReverse(p));
}

async function arcgisReverse(p: LatLng): Promise<string | null> {
  try {
    await sleep(250);
    const res = await fetch(
      `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/reverseGeocode?f=json&location=${p.lng},${p.lat}&featureTypes=PointAddress,StreetAddress`,
      {
        headers: { "User-Agent": "turf-dispatch/1.0" },
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!res.ok) {
      console.warn(`arcgis reverse ${res.status}`);
      return null;
    }
    const d = (await res.json()) as {
      address?: { Address?: string; City?: string };
      error?: unknown;
    };
    const road = d.address?.Address || null;
    if (!road) return null;
    return [road, d.address?.City || null].filter(Boolean).join(", ");
  } catch (e) {
    console.warn(`arcgis reverse failed: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

async function nominatimReverse(p: LatLng): Promise<string | null> {
  try {
    await sleep(1100);
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&lat=${p.lat}&lon=${p.lng}`,
      {
        headers: { "User-Agent": "turf-dispatch/1.0" },
        signal: AbortSignal.timeout(8_000),
      },
    );
    if (!res.ok) {
      console.warn(`nominatim reverse ${res.status}`);
      return null;
    }
    const d = (await res.json()) as { address?: Record<string, string> };
    const a = d.address ?? {};
    const road = a.road ?? a.pedestrian ?? a.residential ?? null;
    if (!road) return null;
    const city = a.city ?? a.town ?? a.village ?? a.suburb ?? null;
    const num = a.house_number ?? null;
    return [num ? `${num} ${road}` : road, city].filter(Boolean).join(", ");
  } catch (e) {
    console.warn(`nominatim reverse failed: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

/** Last-resort fallback: Photon (OSM-based, komoot). */
async function photonReverse(p: LatLng): Promise<string | null> {
  try {
    const res = await fetch(`https://photon.komoot.io/reverse?lat=${p.lat}&lon=${p.lng}`, {
      headers: { "User-Agent": "turf-dispatch/1.0" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      console.warn(`photon reverse ${res.status}`);
      return null;
    }
    const d = (await res.json()) as {
      features?: Array<{ properties?: Record<string, string> }>;
    };
    const a = d.features?.[0]?.properties ?? {};
    const road = a.street ?? (a.type === "house" || a.type === "street" ? a.name : null) ?? null;
    if (!road) return null;
    const city = a.city ?? a.district ?? null;
    const num = a.housenumber ?? null;
    return [num ? `${num} ${road}` : road, city].filter(Boolean).join(", ");
  } catch (e) {
    console.warn(`photon reverse failed: ${e instanceof Error ? e.message : e}`);
    return null;
  }
}

/** 13 → "1p" — compact best-knock-window chips for the SMS. */
function hourLabelSms(h: number): string {
  const ap = h >= 12 ? "p" : "a";
  const base = h % 12 === 0 ? 12 : h % 12;
  return `${base}${ap}`;
}

/** Fold the body onto the GSM-7 alphabet. Characters like — and · push
 *  Twilio into UCS-2 encoding, which halves per-segment capacity (67 chars
 *  instead of 153): Van Logan's 8-stop route became 16 segments and carriers
 *  dropped it with error 30019 (content exceeded carrier limit). */
function gsmSanitize(s: string): string {
  return s
    .replace(/[\u2014\u2013\u2012\u2212]/g, "-") // em/en dashes
    .replace(/[\u00b7\u2022]/g, "-") // middle dot, bullet
    .replace(/[\u2018\u2019\u201a\u201b]/g, "'")
    .replace(/[\u201c\u201d\u201e]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u00a0/g, " ")
    .replace(/[^\n\r\x20-\x7e]/g, "?");
}

/** Carriers cap concatenated SMS around 10 segments. Keep each message
 *  under ~8.5 (1300 GSM-7 chars), splitting at line boundaries; a maps URL
 *  always stays with the stop line above it. */
function smsChunks(body: string): string[] {
  const MAX = 1300;
  if (body.length <= MAX) return [body];
  const parts: string[] = [];
  let cur = "";
  for (const line of body.split("\n")) {
    if (cur && !line.startsWith("https://") && cur.length + 1 + line.length > MAX) {
      parts.push(cur);
      cur = line;
    } else {
      cur = cur ? `${cur}\n${line}` : line;
    }
  }
  if (cur) parts.push(cur);
  return parts.map((p, i) => `(${i + 1}/${parts.length}) ${p}`);
}

/** One mentor text via Twilio, as one or more SMS that each fit under the
 *  carrier segment cap. Secrets: TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN /
 *  TWILIO_FROM (the sending number, E.164). */
async function sendSms(to: string, body: string): Promise<{ ok: boolean; error?: string }> {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID");
  const token = Deno.env.get("TWILIO_AUTH_TOKEN");
  const from = Deno.env.get("TWILIO_FROM");
  if (!sid || !token || !from) return { ok: false, error: "TWILIO secrets not set" };
  for (const part of smsChunks(gsmSanitize(body))) {
    try {
      const res = await fetch(
        `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
        {
          method: "POST",
          headers: {
            Authorization: "Basic " + btoa(`${sid}:${token}`),
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({ To: to, From: from, Body: part }),
          signal: AbortSignal.timeout(15_000),
        },
      );
      if (!res.ok) {
        const t = await res.text();
        return { ok: false, error: `twilio ${res.status}: ${t.slice(0, 200)}` };
      }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
  return { ok: true };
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
  doors_est: number | null;
  doors_src: string | null;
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
      "daily_assignment_enabled, daily_assignment_rest_days, daily_assignment_excluded_teams, mentor_text_enabled",
    )
    .limit(1)
    .maybeSingle();
  const enabled = settings?.daily_assignment_enabled === true;
  const restDays = Number(settings?.daily_assignment_rest_days ?? 14);
  const mentorTextEnabled = settings?.mentor_text_enabled === true;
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
  const { data: teams } = await admin
    .from("teams")
    .select("id, name, office_location, captain_id");
  // Mentor cells (manager-only table, seeded from the Monday Current
  // Employees board). No row → the van is dealt turf but gets no text.
  const { data: mcRows } = await admin.from("mentor_contacts").select("user_id, phone");
  const mentorPhone = new Map<string, string>(
    (mcRows ?? []).map((r) => [String(r.user_id), String(r.phone)]),
  );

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
    captainId: string | null;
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
      captainId: t.captain_id ? String(t.captain_id) : null,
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
  const scoredByZip = new Map<string, ZipScore>();
  for (const s of scored) scoredByZip.set(s.zip, s);
  // A scrub zip can outlive its zip_performance row; the van still finishes it.
  const syntheticZs = (zip: string): ZipScore => ({
    zip,
    score: 0,
    reasons: { note: "no zip_performance row" },
    perf: {
      zip,
      office: null,
      top_city: null,
      leads_30d: 0,
      leads_90d: 0,
      last_lead_at: null,
      appts: 0,
      issued: 0,
      sits: 0,
      sold: 0,
      revenue: 0,
      peak_hours: [],
    },
  });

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

  // ── Scrub mode: one zip per van, every area dealt twice, then the next ────
  // Owner mandate 2026-12-17: "hit every door inside a zip code twice before
  // moving to the next zip code... we move like a team... don't bounce."
  const ZIP_RESCRUB_DAYS = 60;
  type ScrubState = { zip: string; pass: 1 | 2; zipStartedAt: string; passStartedAt: string };
  const scrubState = new Map<string, ScrubState>(); // team_id → position
  {
    const { data } = await admin
      .from("van_scrub_state")
      .select("team_id, zip, pass, zip_started_at, pass_started_at");
    for (const r of data ?? []) {
      scrubState.set(String(r.team_id), {
        zip: String(r.zip),
        pass: Number(r.pass) === 2 ? 2 : 1,
        zipStartedAt: String(r.zip_started_at),
        passStartedAt: String(r.pass_started_at),
      });
    }
  }
  const recentlyScrubbed = new Set<string>();
  {
    const since = new Date(now.getTime() - ZIP_RESCRUB_DAYS * 86400000).toISOString();
    const { data } = await admin.from("zip_scrub_log").select("zip").gte("completed_at", since);
    for (const r of data ?? []) recentlyScrubbed.add(String(r.zip));
  }
  const activeScrubZips = new Map<string, string>(); // team_id → zip in progress
  for (const [tid, s] of scrubState) activeScrubZips.set(tid, s.zip);

  // How many times each area in a scrub zip has been dealt since the van
  // started that zip (team-agnostic: the door doesn't care which van knocked).
  const dealCounts = new Map<string, Map<string, number>>(); // zip → turf_id → deals
  const engineDealtTurfIds = new Set<string>();
  if (scrubState.size > 0) {
    const zipStart = new Map<string, string>(); // zip → earliest start date (ISO day)
    for (const s of scrubState.values()) {
      const d = s.zipStartedAt.slice(0, 10);
      const cur = zipStart.get(s.zip);
      if (!cur || d < cur) zipStart.set(s.zip, d);
    }
    const minDate = [...zipStart.values()].sort()[0];
    const { data: runs } = await admin
      .from("assignment_runs")
      .select("id, run_date")
      .gte("run_date", minDate);
    const runDate = new Map((runs ?? []).map((r) => [String(r.id), String(r.run_date)]));
    const runIds = [...runDate.keys()];
    for (let i = 0; i < runIds.length; i += 100) {
      const { data: items } = await admin
        .from("assignment_run_items")
        .select("run_id, zip, turf_id")
        .in("run_id", runIds.slice(i, i + 100))
        .in("zip", [...zipStart.keys()]);
      for (const it of items ?? []) {
        if (!it.turf_id || !it.zip) continue;
        const start = zipStart.get(String(it.zip));
        const rd = runDate.get(String(it.run_id)) ?? "";
        if (!start || rd < start) continue;
        const m = dealCounts.get(String(it.zip)) ?? new Map<string, number>();
        m.set(String(it.turf_id), (m.get(String(it.turf_id)) ?? 0) + 1);
        dealCounts.set(String(it.zip), m);
        engineDealtTurfIds.add(String(it.turf_id));
      }
    }
  }

  // Release the engine's own earlier deals in the scrub zips: a daily deal is
  // done by sundown, and pass 2 needs the ground back. Only turfs the engine
  // itself dealt qualify — they appear in assignment_run_items AND carry
  // assigned_by NULL (the stamp trigger marks every manager assignment with
  // the manager's uid, while the service role has no auth.uid()). Dry runs
  // skip the release, so their preview can undercount the pool slightly.
  if (!opts.dryRun && engineDealtTurfIds.size > 0) {
    const ids = [...engineDealtTurfIds];
    const todayStart = `${today}T00:00:00-08:00`;
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await admin
        .from("turfs")
        .update({ assigned_user_id: null })
        .in("id", ids.slice(i, i + 200))
        .is("assigned_by", null)
        .not("assigned_user_id", "is", null)
        .lt("assigned_at", todayStart);
      if (error) throw error;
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
      .select(
        "id, name, zip, assigned_at, assigned_user_id, polygon_coordinates, doors_est, doors_src",
      )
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
  for (const s of scrubState.values()) scanZips.push(s.zip);
  const boundaries = await fetchZctaBoundaries([...new Set(scanZips)]);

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
    doors: number;
    doorsSrc: string;
    doorsFresh: boolean; // computed this run → persist to turfs.doors_est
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
  const vanTexts: Array<{ van: string; phone: string | null; body: string | null }> = [];
  let osmBudget = OSM_BUDGET_PER_RUN;
  // First van dealt per office anchors the day's sector (north/east/south…);
  // later vans' ZIPs are score-scaled by distance from it.
  const sectorAnchor = new Map<string, LatLng>();

  // One deal: carve one zip's ground for one van — candidates, route chain,
  // per-rep chunks, plan rows, mentor text. Returns null when the zip holds
  // no usable inventory. In scrub mode the rest filter is bypassed (a scrub
  // hits EVERY door) and areas not yet dealt `pass` times go first.
  type DealResult = { chainLen: number; pool1Left: number; total: number; preComplete: boolean };
  const dealZipToVan = async (
    van: Van,
    zs: ZipScore,
    boundary: ZctaBoundary,
    distKm: number | null,
    scrub: { pass: 1 | 2; cnt: Map<string, number> } | null,
  ): Promise<DealResult | null> => {
    // Rough inventory goal while scanning ZIPs: ~2 turfs per member covers
    // most door targets; the chain below sizes the real cut by doors.
    const needed = van.members.length * 2;

    // Eligible existing turfs: centroid in ZIP (rested, outside scrub mode).
    const candidates: Candidate[] = [];
    for (const t of openTurfs) {
      if (t.zip && t.zip !== zs.zip) continue;
      if (!t.zip && !insideBoundary(t.center.lat, t.center.lng, boundary)) continue;
      if (!t.zip) t.zip = zs.zip; // cache for the write below
      const box = pointsBBox(t.polygon_coordinates);
      const restPins = countPinsInside(t.polygon_coordinates, box, pins);
      if (!scrub && restPins >= REST_PIN_MAX) continue;
      candidates.push({ ...t, restPins });
    }

    // History rings fill the gap: inside ZIP, not duplicating any live turf
    // (assigned or not).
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
        if (!scrub && restPins >= REST_PIN_MAX) continue;
        ringCands.push({ ...rc, restPins });
        if (candidates.length + ringCands.length >= needed * 2) break; // enough slack
      }
    }

    const available = candidates.length + ringCands.length;
    if (available === 0) {
      shortfallZips.push({ zip: zs.zip, missing: needed });
      return null; // nothing to walk here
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
        doors_est: null,
        doors_src: null,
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

    // Scrub pools: areas still owed a knock this pass go first; already-done
    // areas are overflow (least-knocked first) so a thin tail day stays full.
    let pool1 = [...merged];
    let pool2: Candidate[] = [];
    if (scrub) {
      pool1 = merged.filter((t) => (scrub.cnt.get(t.id) ?? 0) < scrub.pass);
      pool2 = merged
        .filter((t) => (scrub.cnt.get(t.id) ?? 0) >= scrub.pass)
        .sort((a, b) => (scrub.cnt.get(a.id) ?? 0) - (scrub.cnt.get(b.id) ?? 0));
      if (pool1.length === 0) {
        return { chainLen: 0, pool1Left: 0, total: merged.length, preComplete: true };
      }
    }

    // ── Size the cut by doors, not turf count (owner ask 2026-12-07) ──────
    // Per-canvasser door target scales with drive distance from the office;
    // the route chain starts at the turf nearest the office and grows until
    // the van's door budget is met. Door counts come from the per-turf
    // cache, Overpass (within budget), or the area fallback.
    const office = OFFICES[van.office] ?? OFFICES["San Diego"];
    const officeKm = haversineM(office.pt, boundaryCenter(boundary)) / 1000;
    const perTarget = doorTarget(officeKm);

    type ChainTurf = Candidate & { doors: number; doorsSrc: string; doorsFresh: boolean };
    const chain: ChainTurf[] = [];
    let pool = pool1;
    const maxTurfs = van.members.length * MAX_TURFS_PER_MEMBER;
    let doorsTotal = 0;
    let walk = office.pt;
    // Floor: at least one turf per member, even when a few oversized turfs
    // blow past the door budget — otherwise the tail of the route (the
    // mentor included, who sorts last) gets nothing to knock.
    while (
      chain.length < maxTurfs &&
      (doorsTotal < perTarget * van.members.length || chain.length < van.members.length)
    ) {
      if (pool.length === 0) {
        if (pool === pool1 && pool2.length > 0) pool = pool2;
        else break;
      }
      let bestIdx = 0;
      let bestD = Infinity;
      for (let i = 0; i < pool.length; i++) {
        const d = haversineM(walk, pool[i].center);
        if (d < bestD) {
          bestD = d;
          bestIdx = i;
        }
      }
      const t = pool.splice(bestIdx, 1)[0];
      let doors: number | null = t.doors_est;
      let src = t.doors_src ?? "cache";
      let fresh = false;
      if (doors === null) {
        fresh = true;
        if (osmBudget > 0) {
          osmBudget--;
          doors = await osmDoorCount(t.polygon_coordinates);
          src = "osm";
        }
        if (doors === null) {
          doors = Math.max(10, Math.round(polygonAreaM2(t.polygon_coordinates) / M2_PER_DOOR));
          src = "area";
        }
      }
      chain.push({ ...t, doors, doorsSrc: src, doorsFresh: fresh });
      doorsTotal += doors;
      walk = t.center;
    }
    const pool1Left = pool1.length; // areas still owed a knock after today
    if (merged.length < van.members.length) {
      shortfallZips.push({ zip: zs.zip, missing: van.members.length - merged.length });
    }

      // Mentor rides last (owner ask): every rep is on the ground before the
      // mentor parks at the final area and knocks too.
      const order = [...van.members].sort(
        (a, b) => Number(a.id === van.captainId) - Number(b.id === van.captainId),
      );

      // Deal consecutive chain chunks until each canvasser hits the door
      // target — neighbors stay neighbors, and chunk order IS the drop-off
      // route from the office.
      let ci = 0;
      let ringSeq = 1;
      const memberLines: Array<Record<string, unknown>> = [];
      const stops: Array<{
        name: string;
        isMentor: boolean;
        doors: number;
        turfs: number;
        drop: LatLng;
        label: string;
      }> = [];
      let prevStop = office.pt;
      for (let m = 0; m < order.length; m++) {
        const member = order[m];
        const membersAfter = order.length - m - 1;
        const mine: ChainTurf[] = [];
        let doorsMine = 0;
        while (ci < chain.length) {
          const left = chain.length - ci;
          if (
            mine.length > 0 &&
            (doorsMine >= perTarget || mine.length >= MAX_TURFS_PER_MEMBER || left <= membersAfter)
          ) {
            break;
          }
          const t = chain[ci++];
          mine.push(t);
          doorsMine += t.doors;
        }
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
              doors_est: turf.doors,
              doors_src: turf.doorsSrc,
              promoted_from_history: isRing ? turf.id.slice(5) : undefined,
              sector_distance_km: distKm === null ? undefined : Math.round(distKm * 10) / 10,
            },
            doors: turf.doors,
            doorsSrc: turf.doorsSrc,
            doorsFresh: turf.doorsFresh || isRing,
            write: isRing
              ? { kind: "insert", ringId: turf.id.slice(5), polygon: turf.polygon_coordinates }
              : { kind: "update", turfId: turf.id },
          });
        }
        if (mine.length > 0) {
          // Drop-off = the corner of this member's first area nearest the
          // previous stop, so the van never overshoots anyone's ground.
          let drop = mine[0].center;
          let bestD = Infinity;
          for (const v of mine[0].polygon_coordinates) {
            const d = haversineM(prevStop, v);
            if (d < bestD) {
              bestD = d;
              drop = v;
            }
          }
          prevStop = drop;
          stops.push({
            name: member.name,
            isMentor: member.id === van.captainId,
            doors: doorsMine,
            turfs: mine.length,
            drop,
            label: mine[0].id.startsWith("ring:") ? `${zs.zip} area` : mine[0].name,
          });
        }
        memberLines.push({
          canvasser: member.name,
          doors: doorsMine,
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

      // ── Compose the mentor text (sent after the writes land) ──────────────
      const phone = van.captainId ? (mentorPhone.get(van.captainId) ?? null) : null;
      let textBody: string | null = null;
      if (phone && (mentorTextEnabled || opts.dryRun)) {
        const mmdd = `${today.slice(5, 7)}/${today.slice(8, 10)}`;
        const peaks = (zs.perf.peak_hours ?? []).slice(0, 2).map(hourLabelSms).join(" & ");
        const lines: string[] = [
          `Turf Invaders ${mmdd} — Van ${van.name}`,
          `ZIP ${zs.zip}${zs.perf.top_city ? ` (${zs.perf.top_city})` : ""} · ~${doorsTotal} doors` +
            (peaks ? ` · best knock ${peaks}` : ""),
          ...(scrub
            ? [
                `Scrub pass ${scrub.pass}/2 — ${merged.length - pool1Left} of ${merged.length} areas after today`,
              ]
            : []),
          `Drop-offs in order from the ${office.label} office:`,
        ];
        let n = 1;
        for (const s of stops) {
          const addr = await reverseGeocode(s.drop);
          const who = s.isMentor ? `${s.name} (you — last stop)` : s.name;
          const area = s.turfs > 1 ? `${s.turfs} areas` : s.label || "area";
          lines.push(`${n++}) ${who} — ${addr ?? area}, ~${s.doors} doors`);
          lines.push(
            `https://maps.google.com/?q=${s.drop.lat.toFixed(6)},${s.drop.lng.toFixed(6)}`,
          );
        }
        textBody = lines.join("\n");
      }
      vanTexts.push({ van: van.name, phone, body: textBody });

      vanPlans.push({
        van: van.name,
        office: van.office,
        zip: zs.zip,
        city: zs.perf.top_city,
        zip_score: zs.score,
        peak_hours: zs.perf.peak_hours,
        sector_distance_km: distKm === null ? undefined : Math.round(distKm * 10) / 10,
        office_km: Math.round(officeKm),
        door_target: perTarget,
        doors_total: doorsTotal,
        canvassers: memberLines,
        turfs_dealt: chain.length,
        turfs_needed: van.members.length,
        text_to: phone ? `…${phone.slice(-4)}` : null,
        ...(scrub
          ? {
              zip_pass: scrub.pass,
              areas_done: merged.length - pool1Left,
              areas_total: merged.length,
            }
          : {}),
      });
      return { chainLen: chain.length, pool1Left, total: merged.length, preComplete: false };
  };

  // Nearest eligible neighbor zip — "when we move, we move to the NEXT zip".
  const pickNextZip = (office: string, from: LatLng, exclude: Set<string>): string | null => {
    let best: string | null = null;
    let bestD = Infinity;
    for (const s of byOffice.get(office) ?? []) {
      if (exclude.has(s.zip)) continue;
      const b = boundaries.get(s.zip);
      if (!b) continue;
      const d = haversineM(from, boundaryCenter(b));
      if (d < bestD) {
        bestD = d;
        best = s.zip;
      }
    }
    return best;
  };

  const scrubWrites: Array<{
    team_id: string;
    zip: string;
    pass: number;
    zip_started_at: string;
    pass_started_at: string;
  }> = [];
  const scrubCompleted: Array<{ team_id: string; zip: string }> = [];
  const nowIso = now.toISOString();

  for (const van of rotated) {
    let dealt = false;
    const state = scrubState.get(van.id) ?? null;

    if (state) {
      // Scrub mode: stay on the current zip; advance pass → zip as each
      // completes. Up to 4 hops a morning absorbs empty or finished zips.
      let zip = state.zip;
      let pass: 1 | 2 = state.pass;
      let zipStartedAt = state.zipStartedAt;
      let passStartedAt = state.passStartedAt;

      const advance = (completed: boolean, from: LatLng): boolean => {
        if (completed) {
          if (!recentlyScrubbed.has(zip)) scrubCompleted.push({ team_id: van.id, zip });
          recentlyScrubbed.add(zip);
        }
        const ex = new Set<string>([...takenZips, ...recentlyScrubbed, zip]);
        for (const [tid, z] of activeScrubZips) if (tid !== van.id) ex.add(z);
        const next = pickNextZip(van.office, from, ex);
        if (!next) return false;
        zip = next;
        pass = 1;
        zipStartedAt = nowIso;
        passStartedAt = nowIso;
        activeScrubZips.set(van.id, zip);
        return true;
      };

      for (let hop = 0; hop < 4 && !dealt; hop++) {
        const boundary = boundaries.get(zip) ?? null;
        if (!boundary) {
          // No geometry for this zip — can't carve it; move along.
          const from = (OFFICES[van.office] ?? OFFICES["San Diego"]).pt;
          if (!advance(false, from)) break;
          continue;
        }
        const zs = scoredByZip.get(zip) ?? syntheticZs(zip);
        const cnt = dealCounts.get(zip) ?? new Map<string, number>();
        const res = await dealZipToVan(van, zs, boundary, null, { pass, cnt });
        if (res === null) {
          // Zip holds no inventory at all — move on without a trophy.
          if (!advance(false, boundaryCenter(boundary))) break;
          continue;
        }
        if (res.preComplete) {
          // Everything already knocked `pass` times before today.
          if (pass === 1) {
            pass = 2;
            passStartedAt = nowIso;
            continue;
          }
          if (!advance(true, boundaryCenter(boundary))) break;
          continue;
        }
        dealt = true;
        if (res.pool1Left === 0) {
          // Today's deal closes the pass — set tomorrow's position now.
          if (pass === 1) {
            pass = 2;
            passStartedAt = nowIso;
          } else {
            advance(true, boundaryCenter(boundary));
          }
        }
      }

      scrubWrites.push({
        team_id: van.id,
        zip,
        pass,
        zip_started_at: zipStartedAt,
        pass_started_at: passStartedAt,
      });
      if (!dealt) {
        vanPlans.push({
          van: van.name,
          office: van.office,
          zip,
          note: "scrub: no reachable inventory — draw turfs or widen the zip list",
        });
      }
      continue;
    }

    // No scrub position yet (new van): the score-ranked pick chooses its
    // first zip — sector cohesion keeps it near the fleet — then it camps.
    const anchor = sectorAnchor.get(van.office) ?? null;
    const otherZips = new Set<string>(recentlyScrubbed);
    for (const [tid, z] of activeScrubZips) if (tid !== van.id) otherZips.add(z);
    const ranked = (byOffice.get(van.office) ?? [])
      .filter((s) => !takenZips.has(s.zip) && !otherZips.has(s.zip))
      .map((s) => {
        const boundary = boundaries.get(s.zip);
        if (!anchor || !boundary) return { zs: s, eff: s.score, distKm: null as number | null };
        const distKm = haversineM(anchor, boundaryCenter(boundary)) / 1000;
        return { zs: s, eff: s.score * sectorFactor(distKm), distKm };
      })
      .sort((a, b) => b.eff - a.eff);

    for (const { zs, distKm } of ranked.slice(0, ZIP_SCAN_LIMIT)) {
      const boundary = boundaries.get(zs.zip);
      if (!boundary) continue;
      const res = await dealZipToVan(van, zs, boundary, distKm, null);
      if (res === null) continue; // nothing to walk here — next ZIP
      dealt = true;
      activeScrubZips.set(van.id, zs.zip);
      scrubWrites.push({
        team_id: van.id,
        zip: zs.zip,
        pass: 1,
        zip_started_at: nowIso,
        pass_started_at: nowIso,
      });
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
            ...(item.doorsFresh ? { doors_est: item.doors, doors_src: item.doorsSrc } : {}),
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
            doors_est: item.doors,
            doors_src: item.doorsSrc,
          })
          .select("id");
        if (error) throw error;
        item.turf_id = inserted?.[0]?.id ?? null;
        // Promote-and-retire, same as the ZIP sweep: the ring is now a live turf.
        await admin.from("repcard_territory_history").delete().eq("id", item.write.ringId);
      }
      wrote++;
    }

    // Tomorrow's scrub positions + the trophy wall.
    for (const w of scrubWrites) {
      const { error } = await admin.from("van_scrub_state").upsert({
        team_id: w.team_id,
        zip: w.zip,
        pass: w.pass,
        zip_started_at: w.zip_started_at,
        pass_started_at: w.pass_started_at,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
    }
    for (const c of scrubCompleted) {
      const { error } = await admin
        .from("zip_scrub_log")
        .insert({ team_id: c.team_id, zip: c.zip });
      if (error) throw error;
    }
  }

  // ── Mentor texts (after the writes, so the plan the mentor reads is real) ──
  const textResults: Array<Record<string, unknown>> = [];
  for (const t of vanTexts) {
    if (opts.dryRun) {
      textResults.push({
        van: t.van,
        would_send_to: t.phone ? `…${t.phone.slice(-4)}` : null,
        preview: t.body,
      });
    } else if (!mentorTextEnabled) {
      textResults.push({ van: t.van, sent: false, reason: "mentor_text_enabled is off" });
    } else if (!t.phone) {
      textResults.push({ van: t.van, sent: false, reason: "no mentor phone on file" });
    } else if (!t.body) {
      textResults.push({ van: t.van, sent: false, reason: "no plan to send" });
    } else {
      const r = await sendSms(t.phone, t.body);
      textResults.push({ van: t.van, sent: r.ok, ...(r.error ? { error: r.error } : {}) });
    }
  }

  // ── Record the run ─────────────────────────────────────────────────────────
  const summary = {
    vans: vanPlans,
    shortfall_zips: shortfallZips,
    rest_days: restDays,
    pins_in_rest_window: pins.length,
    skipped_races: skippedRaces,
    day_offs_excluded: offIds.size,
    mentor_text_enabled: mentorTextEnabled,
    mentor_texts: textResults,
    zips_completed: scrubCompleted.map((c) => c.zip),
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
