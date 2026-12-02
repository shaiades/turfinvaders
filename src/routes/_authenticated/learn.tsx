import { createFileRoute, Link } from "@tanstack/react-router";
import { IdCard, ChevronRight } from "lucide-react";
import { LearnPanel } from "@/components/LearnPanel";

// The training library + Objection Dojo. First-class for every role since
// 2026-09-08 (owner decision): canvassers get it as their own bottom-bar tab
// now — the old redirect into Mission's Learn tab is gone along with that tab.
export const Route = createFileRoute("/_authenticated/learn")({
  head: () => ({ meta: [{ title: "Learn — Turf Invaders" }] }),
  // ?drill=<objection label> deep-links the Dojo card for that objection —
  // the Active Run rebuttal card's "Drill this" (Phase 2 §2).
  validateSearch: (s: Record<string, unknown>): { drill?: string } =>
    typeof s.drill === "string" && s.drill ? { drill: s.drill } : {},
  component: LearnPage,
});

function LearnPage() {
  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
          Training
        </div>
        <h1 className="font-display text-2xl text-neon mt-1">LEARN</h1>
        <p className="text-xs text-muted-foreground mt-2">
          Training videos, scripts, and the Objection Dojo.
        </p>
      </div>

      {/* Role Cards — the canvasser's door into the career ladder (their
          bottom bar is full, so the ladder lives one tap inside Learn). */}
      <Link
        to="/role-cards"
        className="flex items-center gap-3 rounded-lg border border-turf-pink/40 bg-neon/5 px-4 py-3 min-h-11 hover:border-turf-pink/70 hover:shadow-neon-pink transition-all"
      >
        <IdCard className="w-5 h-5 shrink-0 text-neon" />
        <span className="flex-1 min-w-0">
          <span className="block text-xs font-display uppercase tracking-widest text-neon">
            Role Cards
          </span>
          <span className="block text-[11px] text-muted-foreground mt-0.5">
            Your card, your pay, your path — and the seat above yours
          </span>
        </span>
        <ChevronRight className="w-4 h-4 shrink-0 text-muted-foreground" />
      </Link>

      <LearnPanel />
    </div>
  );
}
