import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { ArcadeCard, ArcadePanel } from "@/components/arcade";
import { GlossarySheet } from "@/components/GlossarySheet";
import { AlertTriangle, Info, Play, Trophy, Users } from "lucide-react";
import { WrapShow } from "@/components/WrapShow";
import { TeamWrapShow } from "@/components/TeamWrapShow";
import { ArcadeFxToggle } from "@/components/ArcadeFxToggle";
import type { WrapScope } from "@/hooks/useWrapData";
import { addDaysISO, laTodayISO, reportDates } from "@/lib/dates";
import { useClockPresence, useDailyWrapRows, type WrapRow } from "@/hooks/useDailyWrapRows";
import { useAuth } from "@/hooks/useAuth";
import { useArcadeFlags } from "@/hooks/useArcadeFlags";
import { isManagerRole } from "@/lib/roles";
import { sumLogCounters, useTodayLogs } from "@/hooks/useDailyLogs";

/** Untyped table access (ObjectionDojo's pattern) until generated types
 *  catch up with gratitude_entries / objection_attempts reads here. */
const rawTable = (name: string) =>
  (supabase as unknown as { from: (t: string) => ReturnType<typeof supabase.from> }).from(name);

export const Route = createFileRoute("/_authenticated/daily-wrap")({
  head: () => ({ meta: [{ title: "Daily Wrap-Up — Turf Invaders" }] }),
  component: DailyWrap,
});

/** Row building lives in useDailyWrapRows — shared with the end-of-day recap
 *  cutscene (EodRecapFx) so both surfaces agree on who counts and what a
 *  day's leads are. */
type Row = WrapRow;

/** One doughnut card for both zero lists — the freezer (2+ zeros, red) and
 *  the fresh doughnuts (1 zero, neutral) rendered the same markup twice.
 *  Labels name the two judged days: the lists only ever score FINISHED
 *  report days (owner, 2026-09-11: today can't count until the day is over),
 *  so pre-lock they read yesterday/day-before and post-lock today/yesterday. */
function DoughnutCard({
  r,
  frozen,
  lastLabel,
  prevLabel,
}: {
  r: Row;
  frozen?: boolean;
  lastLabel: string;
  prevLabel: string;
}) {
  return (
    <li
      className={
        frozen
          ? "flex items-center gap-4 p-3 rounded-md border border-[var(--destructive)]/60 bg-background/60"
          : "flex items-center gap-4 p-3 rounded-md border border-border bg-surface"
      }
    >
      <span
        className={
          frozen
            ? "frozen-doughnut text-5xl leading-none"
            : "bouncing-doughnut text-4xl leading-none"
        }
      >
        🍩
      </span>
      <div className="min-w-0">
        <div className={frozen ? "font-display text-sm truncate" : "font-medium truncate"}>
          {r.name}
        </div>
        <div
          className={`text-[10px] font-display uppercase tracking-widest ${
            frozen ? "text-[var(--destructive)]" : "text-muted-foreground"
          }`}
        >
          0 {lastLabel} · {frozen ? "0" : r.yday2Leads} {prevLabel}
        </div>
      </div>
    </li>
  );
}

/** The two weekly award tiers as data — same section shape, different shine.
 *  Style objects live here (not inline) so chips stop re-creating them per
 *  render; values are byte-identical to the originals. */
const AWARD_TIERS: Array<{
  key: "bosses" | "club";
  title: string;
  titleClass: string;
  empty: string;
  emoji: string;
  chipClass: string;
  chipStyle: React.CSSProperties;
}> = [
  {
    key: "bosses",
    // The clubs ARE the pay tiers (audit P2-5) — naming the raise turns the
    // award into money instead of trivia. Role-cards plan (2026-12-07):
    // $35/hr starts at 8 points, $28/hr at 4 — the old 3/7 "Boss" tiers died
    // with the rank ladder.
    title: "8+ Point Club · the $35/hr tier",
    titleClass: "text-[var(--neon-blue,#00f0ff)]",
    empty: "No one at the top tier yet this week.",
    emoji: "👑",
    chipClass: "inline-flex items-center gap-2 px-4 py-2 rounded-full font-display text-sm",
    chipStyle: {
      color: "var(--victory)",
      background: "color-mix(in oklab, var(--victory) 14%, transparent)",
      border: "2px solid var(--victory)",
      boxShadow: "0 0 20px color-mix(in oklab, var(--victory) 60%, transparent)",
      textShadow: "0 0 12px color-mix(in oklab, var(--victory) 80%, transparent)",
    },
  },
  {
    key: "club",
    title: "4+ Point Club · the $28/hr tier",
    titleClass: "text-muted-foreground",
    empty: "No one in the club yet.",
    emoji: "⭐",
    chipClass: "inline-flex items-center gap-2 px-3 py-1.5 rounded-full font-display text-xs",
    chipStyle: {
      color: "var(--neon-blue, #00f0ff)",
      background: "color-mix(in oklab, #00f0ff 12%, transparent)",
      border: "1.5px solid #00f0ff",
      boxShadow: "0 0 14px color-mix(in oklab, #00f0ff 55%, transparent)",
    },
  },
];

function AwardSection({ tier, rows }: { tier: (typeof AWARD_TIERS)[number]; rows: Row[] }) {
  return (
    <div>
      <h3 className={`font-display text-xs uppercase tracking-widest mb-2 ${tier.titleClass}`}>
        {tier.title}
      </h3>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tier.empty}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {rows.map((r) => (
            <li key={r.id} className={tier.chipClass} style={tier.chipStyle}>
              {tier.emoji} {r.name} · {r.weekPoints}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function DailyWrap() {
  const { today, yday, wkStart, locked } = reportDates();
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  // The cinematic wraps play over everything when a scope is chosen.
  const [playScope, setPlayScope] = useState<WrapScope | null>(null);
  const [teamScope, setTeamScope] = useState<WrapScope | null>(null);

  // YOUR DAY (audit P2-3): the wrap used to be entirely team-wide — the one
  // person guaranteed to read it never appeared. All self data rides caches
  // other pages already warm.
  const { user, realRole, previewCanvasserId } = useAuth();
  // §7 praise-public/coach-private: the zero lists (Doughnut Zone + Suspension)
  // render on captain/manager views only when the flag is on. Praise (winners)
  // stays public for everyone.
  const coachPrivate = useArcadeFlags().coachPrivate;
  const coachView = !coachPrivate || isManagerRole(realRole) || realRole === "captain";
  // View As canvasser pick: YOUR DAY, the winners highlight, and the
  // cinematic wrap (useWrapData honors the same pick) all follow the picked
  // player — reads only.
  const selfId = previewCanvasserId ?? user?.id;
  const myLogs = useTodayLogs(selfId);
  const my = sumLogCounters(myLogs.data);

  // Zero lists judge only FINISHED report days (owner, 2026-09-11: today
  // must not count toward suspension until the day is over). The two judged
  // days are `yday` and the day before it — pre-lock that's yesterday and
  // the day prior; after the 6 PM roll `yday` IS the just-finished day, so
  // today joins the lists exactly at the lock. Clock-in gate (owner,
  // 2026-09-11): nobody lands on a zero list for a day they never punched
  // in; both judged days are real PT calendar days, so presence is checked
  // on them directly. Presence rides the server fn because canvassers only
  // read their own time_entries. Until it loads (or if it fails — local dev
  // has no service key) the zero lists stay EMPTY: missing data must never
  // flag a person. Row building + presence both live in useDailyWrapRows,
  // shared with the EodRecapFx cutscene (keep the selectors below in
  // lockstep with its winner/donut predicates).
  const yday2 = addDaysISO(yday, -1);
  const clockDates = useMemo(() => [...new Set([yday, yday2])], [yday, yday2]);
  const { clockReady, clockedOn } = useClockPresence(clockDates);

  const { data: rows = [], isLoading } = useDailyWrapRows(today);

  const { suspension, doughnuts, winners, club3, bosses7 } = useMemo(() => {
    // `recent` keeps week-gone reps out of the freezer (see src/lib/suspension.ts);
    // `tracked` honors the same X-dismissals (suspension_tracked=false) as the
    // Fleet Dispatch banner; `active` drops archived/removed reps the moment
    // the archive lands; `graced` is the 1-week rookie grace (see Row.graced).
    // All four gate only the zero lists — awards a rep earned before removal
    // stay on the wrap. Both lists judge ONLY the two finished report days
    // (yday, yday2) — an in-progress day never counts (owner, 2026-09-11);
    // it joins at the 6 PM lock, when yday becomes the just-finished day.
    // Clock-in gates likewise touch only the zero lists: a zero day counts
    // only when it was actually punched.
    const suspension = rows.filter(
      (r) =>
        r.ydayLeads === 0 &&
        r.yday2Leads === 0 &&
        r.recent &&
        r.tracked &&
        r.active &&
        !r.graced &&
        clockReady &&
        clockedOn(r.id, yday) &&
        clockedOn(r.id, yday2),
    );
    const doughnuts = rows.filter(
      (r) =>
        r.ydayLeads === 0 &&
        r.yday2Leads > 0 &&
        r.active &&
        !r.graced &&
        clockReady &&
        clockedOn(r.id, yday),
    );
    const winners = rows
      .filter((r) => r.todayLeads >= 1)
      .sort((a, b) => b.todayLeads - a.todayLeads);
    // Role-cards tiers (2026-12-07): $28/hr at 4–7 points, $35/hr at 8+.
    const club3 = rows
      .filter((r) => r.weekPoints >= 4 && r.weekPoints < 8)
      .sort((a, b) => b.weekPoints - a.weekPoints);
    const bosses7 = rows
      .filter((r) => r.weekPoints >= 8)
      .sort((a, b) => b.weekPoints - a.weekPoints);
    return { suspension, doughnuts, winners, club3, bosses7 };
  }, [rows, clockReady, clockedOn, yday, yday2]);

  if (isLoading) return <div className="text-sm text-muted-foreground">Loading daily wrap…</div>;

  // Pre-lock the judged days are yesterday/day-before; the lock rolls them.
  const lastLabel = locked ? "today" : "yesterday";
  const prevLabel = locked ? "yesterday" : "day before";

  return (
    <div className="space-y-6">
      {playScope && selfId && <WrapShow scope={playScope} onClose={() => setPlayScope(null)} />}
      {teamScope && <TeamWrapShow scope={teamScope} onClose={() => setTeamScope(null)} />}
      {!locked && (
        <div
          className="rounded-md border-2 px-4 py-2 text-center font-display text-xs uppercase tracking-widest"
          style={{
            borderColor: "var(--warning)",
            color: "var(--warning)",
            background: "color-mix(in oklab, var(--warning) 10%, transparent)",
            animation: "suspend-pulse 1.8s ease-in-out infinite",
          }}
        >
          ⚡ Live Preview · Report finalizes at 6:00 PM Pacific
        </div>
      )}
      <div data-tour="wrap-header">
        <div className="flex items-center gap-1">
          <h1 className="font-display text-2xl text-neon">DAILY WRAP-UP</h1>
          <button
            onClick={() => setGlossaryOpen(true)}
            className="min-w-11 min-h-11 inline-flex items-center justify-center rounded-md hover:bg-surface-elevated text-muted-foreground hover:text-foreground"
            aria-label="What the shorthand means"
          >
            <Info className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-muted-foreground mt-1 font-display uppercase tracking-widest">
          End of Day Report · Locks at 6:00 PM Pacific
        </p>
        <p className="text-[10px] text-muted-foreground mt-0.5 font-display uppercase tracking-widest">
          Report date {today} (PT) · Prior {yday}
        </p>
        <p className="text-[10px] text-muted-foreground mt-0.5 font-display uppercase tracking-widest">
          Lead counts credit the day the lead was submitted · confirms recorded later update that
          day
        </p>
      </div>

      {/* Cinematic wrap launcher — the Spotify-Wrapped-style recap, replayable
          any time for Today / Week / Month. Auto-plays once after 9 PM PT. */}
      {selfId && (
        <ArcadeCard className="flex flex-col items-center gap-3 p-4 text-center sm:flex-row sm:justify-between sm:text-left">
          <div className="min-w-0">
            <div className="flex items-center justify-center gap-1 sm:justify-start">
              <p className="font-display text-sm uppercase tracking-widest text-neon">
                ▶ Play your Wrap
              </p>
              <ArcadeFxToggle />
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Your day as a highlight reel — sits, sales, your pay tier and a share card.
              Sound&apos;s off until you tap 🔊.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {(
              [
                ["day", "Today"],
                ["week", "Week"],
                ["month", "Month"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setPlayScope(k)}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-neon/40 bg-neon/10 px-3 font-display text-[10px] uppercase tracking-widest text-neon transition hover:bg-neon/20"
              >
                <Play className="h-3 w-3" /> {label}
              </button>
            ))}
          </div>
        </ArcadeCard>
      )}

      {/* Team wrap launcher — the whole crew's day: company sales, Day MVP, Van
          Wars champion and the top-3 podium. Aggregate only, no take-home pay. */}
      {selfId && (
        <ArcadeCard className="flex flex-col items-center gap-3 p-4 text-center sm:flex-row sm:justify-between sm:text-left">
          <div className="min-w-0">
            <p className="font-display text-sm uppercase tracking-widest text-[var(--kombat-gold)]">
              <Users className="mr-1 inline h-4 w-4" /> Team Wrap
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              The crew&apos;s day — company sales, the MVP, the Van Wars champion and the podium.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {(
              [
                ["day", "Today"],
                ["week", "Week"],
                ["month", "Month"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTeamScope(k)}
                className="inline-flex min-h-11 items-center gap-1 rounded-lg border border-[var(--kombat-gold)]/40 bg-[var(--kombat-gold)]/10 px-3 font-display text-[10px] uppercase tracking-widest text-[var(--kombat-gold)] transition hover:bg-[var(--kombat-gold)]/20"
              >
                <Play className="h-3 w-3" /> {label}
              </button>
            ))}
          </div>
        </ArcadeCard>
      )}

      {/* YOUR DAY — celebration starts with the person reading (P2-3). */}
      {selfId && (
        <YourDayCard
          doors={my.doors_knocked}
          talked={my.people_talked_to}
          leads={rows.find((r) => r.id === selfId)?.todayLeads ?? my.leads_called_in}
          weekPoints={rows.find((r) => r.id === selfId)?.weekPoints ?? 0}
        />
      )}

      {/* Winners BEFORE the zero lists — celebration first, then the heat. */}
      <WinnersPanel winners={winners} selfId={selfId} />

      {/* The weekly pay-tier clubs — who's earned the raise this week. */}
      <ArcadePanel
        title="Weekly Pay Tiers"
        action={
          <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
            <Trophy className="inline w-3 h-3 mr-1" />
            Week of {wkStart}
          </span>
        }
      >
        <div className="space-y-6">
          <AwardSection tier={AWARD_TIERS[0]} rows={bosses7} />
          <AwardSection tier={AWARD_TIERS[1]} rows={club3} />
          <DojoApprovedLine wkStart={wkStart} />
        </div>
      </ArcadePanel>

      {/* Doughnut Zone + Suspension — coach-private (owner flag): captain /
          manager views only; hidden from the public canvasser Wrap. */}
      {coachView && (
        <>
          {/* Suspension Zone */}
          <section
            className="relative overflow-hidden rounded-lg border-2 p-5"
            style={{
              borderColor: "var(--destructive)",
              background: "color-mix(in oklab, var(--destructive) 12%, transparent)",
              boxShadow: "0 0 32px -8px var(--destructive)",
            }}
          >
            <header className="flex items-center gap-2 mb-4">
              <AlertTriangle className="w-5 h-5 text-[var(--destructive)]" />
              <h2 className="font-display text-sm uppercase tracking-widest text-[var(--destructive)]">
                🚨 Suspension Warning · 2+ Zeros
              </h2>
            </header>
            {suspension.length === 0 ? (
              <p className="text-sm text-muted-foreground">No one is in the freezer today. 🔥</p>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {suspension.map((r) => (
                  <DoughnutCard
                    key={r.id}
                    r={r}
                    frozen
                    lastLabel={lastLabel}
                    prevLabel={prevLabel}
                  />
                ))}
              </ul>
            )}
            {!locked && (
              <p className="mt-3 text-[10px] font-display uppercase tracking-widest text-muted-foreground">
                Finished days only — today can't earn a zero until the 6 PM lock.
              </p>
            )}
          </section>

          {/* Doughnut List */}
          <ArcadePanel
            title={locked ? "Doughnuts Today · 1 Zero" : "Doughnuts · Yesterday · 1 Zero"}
          >
            {doughnuts.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No fresh doughnuts. Everyone got on the board.
              </p>
            ) : (
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {doughnuts.map((r) => (
                  <DoughnutCard key={r.id} r={r} lastLabel={lastLabel} prevLabel={prevLabel} />
                ))}
              </ul>
            )}
          </ArcadePanel>
        </>
      )}

      {/* The closer: the morning's gratitude, back at day's end. */}
      <GratitudeWall />

      <GlossarySheet open={glossaryOpen} onOpenChange={setGlossaryOpen} />
    </div>
  );
}

/** The reader's own day, in the day's own currencies: doors, leads, week
 *  points. Projected dollars live on the Active Run map pill and the cinematic
 *  Wrap now (consolidation 2026-10-05), not on this static recap. Every value
 *  rides caches other pages warm. */
function YourDayCard({
  doors,
  talked,
  leads,
  weekPoints,
}: {
  doors: number;
  talked: number;
  leads: number;
  weekPoints: number;
}) {
  const stats: Array<{ label: string; value: string; cls: string }> = [
    { label: "Doors", value: doors.toLocaleString(), cls: "text-neon" },
    { label: "Talked", value: talked.toLocaleString(), cls: "text-accent" },
    { label: "Leads", value: leads.toLocaleString(), cls: "text-victory" },
    { label: "Wk Pts", value: weekPoints.toLocaleString(), cls: "text-victory" },
  ];
  return (
    <ArcadeCard className="p-4">
      <div className="text-[10px] font-display uppercase tracking-widest text-neon mb-3">
        Your Day
      </div>
      <div className="grid grid-cols-4 gap-2">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-md border border-border/60 bg-black/30 px-2 py-2 text-center"
          >
            <div className={`font-display text-xl leading-none tabular-nums ${s.cls}`}>
              {s.value}
            </div>
            <div className="mt-1 text-[9px] font-display uppercase tracking-widest text-muted-foreground">
              {s.label}
            </div>
          </div>
        ))}
      </div>
    </ArcadeCard>
  );
}

/** This week's approved Objection Dojo clips — training tied to the loop. */
function DojoApprovedLine({ wkStart }: { wkStart: string }) {
  const { data } = useQuery({
    queryKey: ["daily_wrap", "dojo", wkStart],
    queryFn: async () => {
      // Typed read since the 2026-10-16 types regen — no more raw cast.
      const { data: attempts, error } = await supabase
        .from("objection_attempts")
        .select("canvasser_id, created_at")
        .eq("status", "approved")
        .gte("created_at", `${wkStart}T00:00:00Z`);
      if (error) throw error;
      const ids = [...new Set((attempts ?? []).map((a) => a.canvasser_id))];
      if (ids.length === 0) return [];
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", ids);
      return (profs ?? []).map((p) => p.display_name ?? "Unknown");
    },
  });
  if (!data || data.length === 0) return null;
  return (
    <div>
      <h3 className="font-display text-xs uppercase tracking-widest mb-2 text-muted-foreground">
        🥋 Dojo Approved This Week
      </h3>
      <ul className="flex flex-wrap gap-2">
        {data.map((name) => (
          <li
            key={name}
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1 font-display text-[10px] uppercase tracking-widest text-muted-foreground"
          >
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The morning check-ins, first names only — the ritual gets its audience. */
function GratitudeWall() {
  const day = laTodayISO();
  const { data } = useQuery({
    queryKey: ["daily_wrap", "gratitude", day],
    queryFn: async () => {
      // Typed read since the 2026-10-16 types regen — no more raw cast.
      const { data: entries, error } = await supabase
        .from("gratitude_entries")
        .select("user_id, text")
        .eq("entry_date", day)
        .order("created_at", { ascending: true })
        .limit(40);
      if (error) throw error;
      const rows = entries ?? [];
      if (rows.length === 0) return [];
      const ids = [...new Set(rows.map((r) => r.user_id))];
      const { data: profs } = await supabase
        .from("profiles")
        .select("id, display_name")
        .in("id", ids);
      const names = new Map((profs ?? []).map((p) => [p.id, p.display_name ?? ""]));
      return rows.map((r) => ({
        first: (names.get(r.user_id) ?? "").split(" ")[0] || "Someone",
        text: r.text,
      }));
    },
  });
  if (!data || data.length === 0) return null;
  return (
    <ArcadePanel title="Today's Gratitude 💚">
      <ul className="space-y-2">
        {data.map((g, i) => (
          <li key={i} className="text-sm text-muted-foreground">
            <span className="font-display text-[10px] uppercase tracking-widest text-victory">
              {g.first}
            </span>{" "}
            — “{g.text}”
          </li>
        ))}
      </ul>
    </ArcadePanel>
  );
}

function WinnersPanel({ winners, selfId }: { winners: Row[]; selfId?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!hostRef.current || winners.length === 0) return;
    const host = hostRef.current;
    const colors = ["#00ff88", "#00f0ff", "#ff8a00", "#ff2e88", "#ffd166"];
    // Fewer confetti nodes on phones — DOM animation cost, not aesthetics.
    const N = typeof window !== "undefined" && window.innerWidth < 640 ? 30 : 60;
    const nodes: HTMLDivElement[] = [];
    for (let i = 0; i < N; i++) {
      const el = document.createElement("div");
      el.className = "confetti-piece";
      el.style.left = `${Math.random() * 100}%`;
      el.style.background = colors[i % colors.length];
      el.style.setProperty("--dx", `${(Math.random() - 0.5) * 200}px`);
      el.style.animationDelay = `${Math.random() * 0.6}s`;
      el.style.animationDuration = `${2 + Math.random() * 1.6}s`;
      host.appendChild(el);
      nodes.push(el);
    }
    const t = setTimeout(() => nodes.forEach((n) => n.remove()), 4500);
    return () => {
      clearTimeout(t);
      nodes.forEach((n) => n.remove());
    };
  }, [winners.length]);

  return (
    <ArcadeCard asChild className="relative p-0 overflow-hidden">
      <section>
        <div
          ref={hostRef}
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden"
        />
        <header className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 className="font-display text-xs text-neon uppercase tracking-widest">
            Today's Winners 🎉
          </h2>
          <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
            {winners.length} on the board
          </span>
        </header>
        <div className="p-5 relative">
          {winners.length === 0 ? (
            <p className="text-sm text-muted-foreground">No leads yet today.</p>
          ) : (
            <ol className="divide-y divide-border">
              {winners.map((r, i) => (
                <li
                  key={r.id}
                  className={`flex items-center justify-between py-2.5 ${
                    r.id === selfId ? "bg-neon/10 -mx-2 px-2 rounded" : ""
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`font-display text-sm w-8 ${
                        i < 3 ? "text-victory" : "text-muted-foreground"
                      }`}
                    >
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="font-medium truncate">{r.name}</span>
                  </div>
                  <span className="font-display text-sm text-victory">
                    {r.todayLeads} lead{r.todayLeads === 1 ? "" : "s"}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </ArcadeCard>
  );
}
