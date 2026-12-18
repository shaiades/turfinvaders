// Role Cards — the Tidal career ladder, in-app (owner ask 2026-12-02: "add
// role cards to turf invaders, in the style of the app"). Two tracks, two
// factions: Customer Development fights in Turf Invaders pink/cyan, Sales in
// Close Kombat red/gold. Content comes from src/data/role-cards.ts (display
// copy transcribed from the owner's decks); the pay ENGINE stays in
// src/lib/pay.ts + SQL — nothing here computes money.
//
// UX: pick a track, scrub the ladder rail, read the card. The viewer's own
// seat is pre-selected ("YOUR CARD") so a canvasser lands on CD Rep, a
// captain on CD Mentor, a closer on Sales Rep. Every level is always
// readable — the whole point is seeing the seat above yours.

import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  BadgeDollarSign,
  ChevronsUp,
  Flame,
  Gauge,
  ShieldAlert,
  Swords,
  Target,
  Users,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/useAuth";
import { privilegeRole } from "@/lib/role-policy";
import { ArcadeCard } from "@/components/arcade";
import {
  CD_CARDS,
  ROLE_CARDS,
  ROLE_CARDS_MOTTO,
  SALES_CARDS,
  type RoleCardDef,
  type RoleTrack,
} from "@/data/role-cards";

/** The viewer's own seat on the ladder (null = no single seat, e.g. owner). */
function myCardId(role: string | null | undefined): string | null {
  switch (privilegeRole(role ?? null)) {
    case "canvasser":
      return "cd-rep";
    case "captain":
      return "cd-mentor";
    case "sales_rep":
      return "sales-rep";
    default:
      return null;
  }
}

/** Track theming: CD rides the Turf pink/cyan, Sales the Kombat red/gold. */
const TRACK_THEME = {
  cd: {
    faction: "turf" as const,
    heading: "text-neon",
    accent: "text-neon [text-shadow:none]",
    soft: "text-turf-cyan",
    chipActive: "border-turf-pink/70 bg-turf-pink/10 shadow-neon-pink text-foreground",
    number: "text-turf-pink",
    bannerBorder: "border-turf-pink/40",
    railLabel: "TURF OPS · CUSTOMER DEVELOPMENT",
    railIcon: Zap,
  },
  sales: {
    faction: "kombat" as const,
    heading: "text-kombat-gold",
    accent: "text-kombat-gold",
    soft: "text-kombat-red",
    chipActive: "border-kombat-gold/70 bg-kombat-gold/10 shadow-neon-gold text-foreground",
    number: "text-kombat-gold",
    bannerBorder: "border-kombat-gold/40",
    railLabel: "CLOSE KOMBAT · SALES",
    railIcon: Swords,
  },
} as const;

function SectionLabel({
  icon: Icon,
  children,
  className,
}: {
  icon: typeof Zap;
  children: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center gap-2 text-[10px] font-display uppercase tracking-[0.18em] text-muted-foreground",
        className,
      )}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden />
      {children}
    </div>
  );
}

export function RoleCards({ initialCard }: { initialCard?: string }) {
  const { role } = useAuth();
  const mine = myCardId(role);

  // Deep link (?card=) wins; otherwise land on the viewer's own seat; a
  // manager/owner starts at the top of the CD ladder's working level.
  const startId =
    (initialCard && ROLE_CARDS.some((c) => c.id === initialCard) && initialCard) ||
    mine ||
    "cd-rep";
  const startTrack = ROLE_CARDS.find((c) => c.id === startId)?.track ?? "cd";

  const [track, setTrack] = useState<RoleTrack>(startTrack);
  const [selectedId, setSelectedId] = useState<string>(startId);

  const cards = track === "cd" ? CD_CARDS : SALES_CARDS;
  const card = useMemo(
    () => cards.find((c) => c.id === selectedId) ?? cards[0],
    [cards, selectedId],
  );
  const theme = TRACK_THEME[track];

  // Swapping tracks keeps you at the same altitude when possible: your own
  // card on your track, else the track's level-1 seat.
  function pickTrack(next: RoleTrack) {
    if (next === track) return;
    setTrack(next);
    const home = mine && ROLE_CARDS.find((c) => c.id === mine)?.track === next ? mine : null;
    setSelectedId(home ?? (next === "cd" ? "cd-rep" : "sales-rep"));
  }

  // Re-run the entrance animation when the card changes.
  const detailRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = detailRef.current;
    if (!el) return;
    el.classList.remove("wrap-in");
    // Force a reflow so the animation restarts.
    void el.offsetWidth;
    el.classList.add("wrap-in");
  }, [card.id]);

  return (
    <div className="space-y-4">
      {/* Track switcher — two factions, one war. */}
      <div className="grid grid-cols-2 gap-2">
        {(["cd", "sales"] as const).map((t) => {
          const th = TRACK_THEME[t];
          const Icon = th.railIcon;
          const active = track === t;
          return (
            <button
              key={t}
              type="button"
              onClick={() => pickTrack(t)}
              aria-pressed={active}
              className={cn(
                "min-h-11 rounded-lg border px-3 py-2.5 text-left transition-all duration-200",
                t === "sales" && "bg-kombat-black",
                active
                  ? th.chipActive
                  : "border-border text-muted-foreground hover:border-neon/40 hover:text-foreground",
              )}
            >
              <span className="flex items-center gap-2">
                <Icon className={cn("w-4 h-4 shrink-0", active ? th.heading : undefined)} />
                <span className="min-w-0">
                  <span
                    className={cn(
                      "block text-[10px] font-display uppercase tracking-widest truncate",
                      active && th.heading,
                    )}
                  >
                    {t === "cd" ? "Turf Ops" : "Close Kombat"}
                  </span>
                  <span className="block text-[10px] text-muted-foreground truncate">
                    {t === "cd" ? "Customer Development" : "Sales"}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Ladder rail — the level-select strip. Nav strip: scrollbar-hide ok. */}
      <div className="flex gap-2 overflow-x-auto scrollbar-hide snap-x -mx-1 px-1 py-1 md:flex-wrap md:overflow-visible">
        {cards.map((c) => {
          const active = c.id === card.id;
          const yours = c.id === mine;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedId(c.id)}
              aria-pressed={active}
              className={cn(
                "relative shrink-0 snap-start min-h-11 rounded-md border px-3 py-1.5 text-left transition-all duration-200",
                track === "sales" && "bg-kombat-black",
                active
                  ? theme.chipActive
                  : "border-border text-muted-foreground hover:text-foreground hover:border-neon/40",
              )}
            >
              <span
                className={cn(
                  "block text-[9px] font-display uppercase tracking-widest",
                  active ? theme.heading : undefined,
                )}
              >
                {c.level === 0 ? "START" : `LV ${c.level}`}
              </span>
              <span className="block text-[11px] font-medium whitespace-nowrap">
                {c.shortTitle}
              </span>
              {yours && (
                <span
                  className={cn(
                    "absolute -top-1.5 -right-1.5 rounded-full border px-1.5 py-px text-[8px] font-display uppercase tracking-widest",
                    "bg-background",
                    theme.heading,
                    track === "cd" ? "border-turf-pink/60" : "border-kombat-gold/60",
                  )}
                >
                  You
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* The card. */}
      <div ref={detailRef} key={card.id} className="space-y-3 wrap-in">
        <CardHero card={card} yours={card.id === mine} />
        <CardKpis card={card} />
        <CardEnergy card={card} />
        <CardResponsibilities card={card} />
        <CardPay card={card} />
        <CardGovernor card={card} />
        {card.nextLevel && <CardNextLevel card={card} onJump={setSelectedId} />}
        <div className="pt-1 pb-2 text-center text-[10px] font-display uppercase tracking-[0.22em] text-muted-foreground">
          {ROLE_CARDS_MOTTO}
        </div>
      </div>
    </div>
  );
}

function CardHero({ card, yours }: { card: RoleCardDef; yours: boolean }) {
  const theme = TRACK_THEME[card.track];
  return (
    <ArcadeCard faction={theme.faction} glow className="p-4 md:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={cn(
            "rounded border px-2 py-0.5 text-[9px] font-display uppercase tracking-widest",
            theme.heading,
            card.track === "cd" ? "border-turf-pink/50" : "border-kombat-gold/50",
          )}
        >
          {card.levelLabel}
        </span>
        <span className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
          {theme.railLabel}
        </span>
        {yours && (
          <span
            className={cn(
              "ml-auto rounded border px-2 py-0.5 text-[9px] font-display uppercase tracking-widest",
              theme.heading,
              card.track === "cd" ? "border-turf-pink/50" : "border-kombat-gold/50",
            )}
          >
            Your card
          </span>
        )}
      </div>
      <h2 className={cn("mt-3 font-display text-base md:text-xl", theme.heading)}>{card.title}</h2>
      <p className="mt-2 text-sm text-foreground/90">{card.tagline}</p>
      <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1 text-xs text-muted-foreground">
        <div>
          <span className="font-display uppercase tracking-widest text-[9px]">Reports to </span>
          {card.reportsTo}
        </div>
        {card.leads && (
          <div>
            <span className="font-display uppercase tracking-widest text-[9px]">Leads </span>
            {card.leads}
          </div>
        )}
      </div>
      <div
        className={cn(
          "mt-4 rounded-md border px-3 py-2.5",
          theme.bannerBorder,
          card.track === "sales" ? "bg-kombat-red/10" : "bg-neon/5",
        )}
      >
        <div className="text-[9px] font-display uppercase tracking-[0.2em] text-muted-foreground">
          The expectation
        </div>
        <div className={cn("mt-1 font-display text-sm md:text-base", theme.accent)}>
          {card.expectation}
        </div>
      </div>
    </ArcadeCard>
  );
}

function CardKpis({ card }: { card: RoleCardDef }) {
  const theme = TRACK_THEME[card.track];
  return (
    <div>
      <SectionLabel icon={Gauge} className="mb-2">
        The numbers · KPIs
      </SectionLabel>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {card.kpis.map((k) => (
          <ArcadeCard key={k.label} faction={theme.faction} className="p-3">
            <div className={cn("font-display text-lg md:text-xl tabular-nums", theme.accent)}>
              {k.value}
            </div>
            <div className="mt-1 text-[10px] font-display uppercase tracking-widest text-foreground/80">
              {k.label}
            </div>
            {k.sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{k.sub}</div>}
          </ArcadeCard>
        ))}
      </div>
    </div>
  );
}

function CardEnergy({ card }: { card: RoleCardDef }) {
  const theme = TRACK_THEME[card.track];
  return (
    <ArcadeCard faction={theme.faction} className="p-3 md:p-4">
      <div className="flex items-start gap-3">
        <Flame className={cn("w-4 h-4 shrink-0 mt-0.5", theme.heading)} aria-hidden />
        <div className="min-w-0">
          <div className="text-[10px] font-display uppercase tracking-[0.18em] text-muted-foreground">
            Energy is the job
          </div>
          <p className="mt-1 text-sm text-foreground/90">{card.energy}</p>
        </div>
      </div>
    </ArcadeCard>
  );
}

function CardResponsibilities({ card }: { card: RoleCardDef }) {
  const theme = TRACK_THEME[card.track];
  return (
    <ArcadeCard faction={theme.faction} className="p-4 md:p-5">
      <SectionLabel icon={Target}>What you own</SectionLabel>
      <ol className="mt-3 space-y-3">
        {card.responsibilities.map((r, i) => (
          <li key={r.title} className="flex items-start gap-3">
            <span
              className={cn(
                "shrink-0 w-6 text-right font-display text-sm tabular-nums",
                theme.number,
                "[text-shadow:none]",
              )}
            >
              {i + 1}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-medium text-foreground">{r.title}</div>
              {r.detail && <div className="mt-0.5 text-xs text-muted-foreground">{r.detail}</div>}
            </div>
          </li>
        ))}
      </ol>
    </ArcadeCard>
  );
}

function CardPay({ card }: { card: RoleCardDef }) {
  const theme = TRACK_THEME[card.track];
  return (
    <ArcadeCard faction={theme.faction} className="p-4 md:p-5">
      <SectionLabel icon={BadgeDollarSign}>How you get paid</SectionLabel>
      <p className="mt-2 text-sm text-foreground/90">{card.pay.headline}</p>
      <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2">
        {card.pay.tiers.map((t, i) => (
          <div
            key={`${t.value}-${i}`}
            className={cn(
              "rounded-md border px-3 py-2.5",
              card.track === "sales"
                ? "border-kombat-gold/30 bg-kombat-gold/5"
                : "border-turf-pink/30 bg-neon/5",
            )}
          >
            <div className={cn("font-display text-base md:text-lg tabular-nums", theme.accent)}>
              {t.value}
            </div>
            <div className="mt-0.5 text-[10px] font-display uppercase tracking-widest text-foreground/80">
              {t.label}
            </div>
            {t.sub && <div className="mt-0.5 text-[11px] text-muted-foreground">{t.sub}</div>}
          </div>
        ))}
      </div>
      {card.pay.math && (
        <ul className="mt-3 space-y-1.5">
          {card.pay.math.map((m) => (
            <li key={m} className="flex items-start gap-2 text-xs text-foreground/85">
              <span className={cn("shrink-0 select-none", theme.soft)}>▸</span>
              <span className="font-mono">{m}</span>
            </li>
          ))}
        </ul>
      )}
      {card.pay.fine && (
        <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">{card.pay.fine}</p>
      )}
    </ArcadeCard>
  );
}

function CardGovernor({ card }: { card: RoleCardDef }) {
  // Escalation ladder colors: coach → comeback → decision.
  const STEP_TONE = [
    "border-warning/60 text-warning",
    "border-destructive/50 text-destructive",
    "border-destructive text-destructive",
  ];
  return (
    <ArcadeCard faction={TRACK_THEME[card.track].faction} className="p-4 md:p-5">
      <SectionLabel icon={ShieldAlert}>The governor · how you keep the seat</SectionLabel>
      {card.governor.intro && (
        <p className="mt-2 text-xs text-muted-foreground">{card.governor.intro}</p>
      )}
      <ol className="mt-3 space-y-2">
        {card.governor.steps.map((s, i) => (
          <li
            key={s}
            className={cn(
              "rounded-md border-l-2 bg-surface-elevated/50 px-3 py-2 text-sm text-foreground/90",
              STEP_TONE[Math.min(i, STEP_TONE.length - 1)].split(" ")[0],
            )}
          >
            <span
              className={cn(
                "mr-2 font-display text-[10px] uppercase tracking-widest",
                STEP_TONE[Math.min(i, STEP_TONE.length - 1)].split(" ")[1],
              )}
            >
              {i + 1}
            </span>
            {s}
          </li>
        ))}
      </ol>
    </ArcadeCard>
  );
}

function CardNextLevel({ card, onJump }: { card: RoleCardDef; onJump: (id: string) => void }) {
  const theme = TRACK_THEME[card.track];
  const next = card.nextLevel!;
  // The seat above this one, when it's on the same ladder — makes the whole
  // ladder walkable card to card.
  const nextCard = ROLE_CARDS.find((c) => c.track === card.track && c.level === card.level + 1);
  return (
    <ArcadeCard faction={theme.faction} glow className="p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <SectionLabel icon={ChevronsUp}>Level up · your next seat</SectionLabel>
        {nextCard && (
          <button
            type="button"
            onClick={() => onJump(nextCard.id)}
            className={cn(
              "flex items-center gap-1 min-h-11 md:min-h-0 rounded-full border px-3 py-1.5 text-[10px] font-display uppercase tracking-widest transition-colors",
              card.track === "cd"
                ? "border-turf-pink/50 text-neon hover:bg-neon/10"
                : "border-kombat-gold/50 text-kombat-gold hover:bg-kombat-gold/10",
            )}
          >
            View card <ArrowUpRight className="w-3.5 h-3.5" aria-hidden />
          </button>
        )}
      </div>
      <div className={cn("mt-3 font-display text-sm md:text-base", theme.heading)}>
        {next.title}
      </div>
      <div className="mt-1 text-xs text-muted-foreground">
        Pays: <span className="text-foreground/90">{next.pays}</span>
        {" · "}Typical time: <span className="text-foreground/90">{next.typicalTime}</span>
        {" · "}Sign-off: <span className="text-foreground/90">{next.signOff}</span>
      </div>
      <ul className="mt-3 space-y-1.5">
        {next.requirements.map((r) => (
          <li key={r} className="flex items-start gap-2 text-sm text-foreground/90">
            <span
              className={cn(
                "mt-0.5 h-3.5 w-3.5 shrink-0 rounded-sm border",
                card.track === "cd" ? "border-turf-pink/60" : "border-kombat-gold/60",
              )}
              aria-hidden
            />
            {r}
          </li>
        ))}
      </ul>
      {next.note && (
        <p className="mt-3 flex items-start gap-2 text-xs text-muted-foreground">
          <Users className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden />
          {next.note}
        </p>
      )}
    </ArcadeCard>
  );
}
