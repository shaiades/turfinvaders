// ONE "Fighter" card — the canvasser's identity + progression in a single home
// (consolidation 2026-10-05). The selfie→Street-Fighter cartoon, the weekly
// pay tier and the arcade level sit side by side, with the badges row
// underneath. Role-cards plan (2026-12-08): the old SCCE rank ladder, pay
// lock and Boss Slayer money badge are retired — progression is the role
// cards (/role-cards); this card keeps the money tier (real pay) and the
// cosmetic level/badges. XP never touches pay. The level is LIFETIME XP
// (useWrapData, never month-resets) and badges are PERSISTED trophies
// (useCanvasserBadges) that stay lit once earned and animate the first time.

import { useMemo, useRef } from "react";
import { Camera, IdCard } from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  HOURLY_MID,
  HOURLY_TOP,
  POINTS_TIER_MID,
  POINTS_TIER_TOP,
  payRateForPoints,
  weeklyPoints,
} from "@/lib/pay";
import { BADGES } from "@/lib/canvasserPay";
import { addDaysISO, laWeekStartISO } from "@/lib/dates";
import { sumLogCounters, useSixtyDayLogs } from "@/hooks/useDailyLogs";
import { ArcadePanel, ArcadeSkeleton } from "@/components/arcade";
import { BadgeUnlock } from "@/components/BadgeUnlock";
import { SpinningFighter } from "@/components/SpinningFighter";
import { useRepCartoons, cartoonFor } from "@/hooks/useRepCartoons";
import { useMyFighterUpload } from "@/hooks/useMyFighterUpload";
import { useWrapData } from "@/hooks/useWrapData";
import { useCanvasserBadges } from "@/hooks/useCanvasserBadges";
import { useLifetimeXp } from "@/hooks/useLifetimeXp";
import type { BadgeId } from "@/lib/canvasserPay";

export function FighterCard({
  userId,
  displayName,
  readOnly = false,
}: {
  userId: string;
  displayName: string | null;
  /** View As canvasser pick: show the PICKED fighter without the selfie
   *  uploader, and with badge persistence + unlock animations suppressed —
   *  a preview must never write badge rows or burn someone's once-ever
   *  unlock moment. */
  readOnly?: boolean;
}) {
  const wrap = useWrapData("month"); // the live-earned badge set
  const cartoons = useRepCartoons().data;
  // The weekly pay tier IS the level (Phase 4 §1) — Mon–Sun pay-axis points,
  // same math as the HUD's tier hint.
  const weekLogs = useSixtyDayLogs(userId);
  const tierPill = useMemo(() => {
    const wkStart = laWeekStartISO();
    const wkEnd = addDaysISO(wkStart, 6);
    const wk = sumLogCounters(
      (weekLogs.data ?? []).filter((r) => r.log_date >= wkStart && r.log_date <= wkEnd),
    );
    const pts = weeklyPoints(wk.demos_sits, wk.sales);
    const rate = payRateForPoints(pts);
    if (rate >= HOURLY_TOP) {
      return {
        label: `$${HOURLY_TOP}/hr`,
        hint: "Top tier this week",
        pct: 1,
        sub: `${pts} pts this week`,
      };
    }
    const nextAt = pts >= POINTS_TIER_MID ? POINTS_TIER_TOP : POINTS_TIER_MID;
    const nextRate = pts >= POINTS_TIER_MID ? HOURLY_TOP : HOURLY_MID;
    return {
      label: `$${rate}/hr`,
      hint: `${nextAt - pts} pts to $${nextRate}/hr`,
      pct: Math.min(1, pts / nextAt),
      sub: `${pts}/${nextAt} pts → $${nextRate}/hr`,
    };
  }, [weekLogs.data]);
  const fileRef = useRef<HTMLInputElement>(null);
  const { onPick, busy } = useMyFighterUpload();
  // Lifetime arcade LEVEL + title (identity axis; the pay tier above stays
  // the money axis). RPC is self-scoped, so previews skip it (useWrapData
  // precedent); celebration only for the player themself.
  const lifetime = useLifetimeXp(userId, { enabled: !readOnly, celebrate: !readOnly });

  // Live-earned set this month → persisted trophies (stay lit once earned) +
  // the one-time unlock animation for anything freshly earned.
  const liveEarned = useMemo(
    () => new Set<BadgeId>(wrap.badges.filter((b) => b.unlocked).map((b) => b.def.id)),
    [wrap.badges],
  );
  // liveReady=false in a preview keeps the reconcile effect from upserting
  // badge rows as the picked player; the earned set still renders saved ∪ live.
  const badges = useCanvasserBadges(userId, liveEarned, !wrap.loading && !readOnly);

  const name = displayName ?? "You";
  const mine = cartoonFor(cartoons, displayName);
  const hasFighter = !!mine?.portrait || !!mine?.full;
  const badgesLoading = wrap.loading || badges.loading;

  return (
    <>
      <ArcadePanel title="Your Fighter" faction="kombat">
        {/* Identity: avatar (tap to upload) · name · pay tier + arcade level side by side */}
        <div className="flex items-center gap-4">
          {readOnly ? (
            <SpinningFighter name={name} cartoon={mine} className="h-24 w-20 shrink-0" />
          ) : (
            <>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={busy}
                aria-label={hasFighter ? "Change my fighter photo" : "Upload my fighter photo"}
                className="relative shrink-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-neon disabled:opacity-60"
              >
                <SpinningFighter name={name} cartoon={mine} className="h-24 w-20" />
                <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface">
                  <Camera className="h-3.5 w-3.5 text-muted-foreground" />
                </span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  void onPick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </>
          )}

          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-sm uppercase tracking-widest text-foreground">
              {name}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {/* The weekly PAY TIER — the money axis. */}
              <span
                title={tierPill.hint}
                className="inline-flex items-center gap-1 rounded border border-[var(--kombat-gold)]/50 bg-[color-mix(in_oklab,var(--kombat-gold)_12%,transparent)] px-2 py-0.5 font-display text-[11px] uppercase tracking-widest text-[var(--kombat-gold)]"
              >
                {tierPill.label}
              </span>
            </div>
            <div className="mt-2">
              <div className="h-2.5 w-full overflow-hidden rounded-full border border-border bg-foreground/5">
                <div
                  className="h-full rounded-full bg-neon transition-[width] duration-700 ease-out"
                  style={{ width: `${tierPill.pct * 100}%`, boxShadow: "0 0 10px var(--neon)" }}
                />
              </div>
              <div className="mt-1 text-right font-display text-[9px] uppercase tracking-widest tabular-nums text-muted-foreground">
                {tierPill.sub}
              </div>
            </div>
          </div>
        </div>

        {/* Lifetime arcade LEVEL — the identity axis (un-retired, engagement
            audit §1.4): all-time XP, only ever climbs, never touches pay. */}
        {lifetime.level && (
          <div className="mt-4 border-t border-border/60 pt-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-[11px] uppercase tracking-widest text-neon">
                LV {lifetime.level.level} · {lifetime.level.title}
              </span>
              <span className="font-display text-[9px] uppercase tracking-widest tabular-nums text-muted-foreground">
                {lifetime.level.intoLevel.toLocaleString()}/
                {lifetime.level.levelSpan.toLocaleString()} XP
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full border border-border bg-foreground/5">
              <div
                className="h-full rounded-full transition-[width] duration-700 ease-out"
                style={{
                  width: `${Math.min(1, lifetime.level.pct) * 100}%`,
                  background: "var(--turf-cyan)",
                  boxShadow: "0 0 10px var(--turf-cyan)",
                }}
              />
            </div>
          </div>
        )}

        {/* Badge shelf — persisted trophies: once earned, lit forever
            (engagement audit §1.4 — the status shelf). */}
        <div className="mt-4">
          <p className="mb-1.5 font-display text-[9px] uppercase tracking-widest text-muted-foreground">
            Badges · {BADGES.filter((d) => badges.earned.has(d.id)).length}/{BADGES.length}
          </p>
          {badgesLoading ? (
            <ArcadeSkeleton className="h-8 w-full" />
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {BADGES.map((def) => {
                const unlocked = badges.earned.has(def.id);
                return (
                  <span
                    key={def.id}
                    title={`${def.label} — ${def.blurb}`}
                    className={`flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] ${
                      unlocked
                        ? "border-[var(--turf-cyan)]/60 text-foreground"
                        : "border-border text-muted-foreground/40"
                    }`}
                  >
                    <span aria-hidden className={unlocked ? "" : "opacity-40 grayscale"}>
                      {def.icon}
                    </span>
                    {def.label}
                  </span>
                );
              })}
            </div>
          )}
        </div>

        {/* Career path: the role cards replaced the old rank ladder — one tap
            to your card, its targets and what the next seat pays. */}
        <Link
          to="/role-cards"
          className="mt-4 flex min-h-11 items-center gap-2 rounded-md border border-neon/40 bg-neon/5 px-3 py-2 font-display text-[10px] uppercase tracking-widest text-neon transition-colors hover:bg-neon/15"
        >
          <IdCard className="h-4 w-4 shrink-0" />
          <span className="flex-1">Your role card — targets, pay &amp; next level</span>
          <span aria-hidden>→</span>
        </Link>

        {!readOnly && (
          <p className="mt-3 text-[11px] text-muted-foreground">
            {busy
              ? "Drawing your fighter… this takes a few seconds."
              : hasFighter
                ? "Tap your avatar to upload a new photo and redraw your fighter."
                : "Tap your avatar to upload a selfie — we'll draw you as a fighter and show it next to your name everywhere."}
          </p>
        )}
      </ArcadePanel>

      {/* First-time unlock animation — plays once, then markSeen persists it.
          Never in a preview: the moment (and its seen flag) belongs to the
          player, not to whoever is looking over their shoulder. ALL badges
          animate again now that the style five are back on the shelf. */}
      {!readOnly && badges.unseen.length > 0 && (
        <BadgeUnlock
          badges={badges.unseen}
          onDone={() => badges.markSeen(badges.unseen.map((b) => b.id))}
        />
      )}
    </>
  );
}
