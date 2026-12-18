import { createFileRoute } from "@tanstack/react-router";
import { RoleCards } from "@/components/RoleCards";
import { ROLE_CARDS_MOTTO } from "@/data/role-cards";

// The Tidal career ladder (owner ask 2026-12-02). Open to every signed-in
// role — the whole point is that a rookie can read the director's card.
// ?card=<id> deep-links a specific card (Learn page + Close Kombat link in).
export const Route = createFileRoute("/_authenticated/role-cards")({
  head: () => ({ meta: [{ title: "Role Cards — Turf Invaders" }] }),
  validateSearch: (s: Record<string, unknown>): { card?: string } =>
    typeof s.card === "string" && s.card ? { card: s.card } : {},
  component: RoleCardsPage,
});

function RoleCardsPage() {
  const { card } = Route.useSearch();
  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <div className="text-[10px] font-display uppercase tracking-widest text-muted-foreground">
          The Tidal career ladder
        </div>
        <h1 className="font-display text-xl md:text-2xl text-neon mt-1">ROLE CARDS</h1>
        <p className="text-xs text-muted-foreground mt-2">
          Every seat, its numbers, its pay and its path. {ROLE_CARDS_MOTTO}
        </p>
      </div>
      <RoleCards initialCard={card} />
    </div>
  );
}
