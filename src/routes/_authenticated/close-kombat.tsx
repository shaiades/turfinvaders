import { createFileRoute } from "@tanstack/react-router";
import { CLOSE_KOMBAT_ROLES, requireRoleBeforeLoad } from "@/lib/roles";
import {
  CloseKombat,
  isCloseKombatPageTab,
  type CloseKombatPageTab,
} from "@/components/CloseKombat";

export const Route = createFileRoute("/_authenticated/close-kombat")({
  head: () => ({ meta: [{ title: "Close Kombat — Turf Invaders" }] }),
  // Owners, office staff, and the sales reps themselves — captains excluded
  // (owner decision 2026-07-29). block_cards RLS enforces the same list.
  beforeLoad: requireRoleBeforeLoad(CLOSE_KOMBAT_ROLES),
  // No default here: absent/foreign values pass through as undefined so the
  // component can pick the role's home tab (reps land on Leads, their daily
  // driver; everyone else on Stats — owner ask 2026-12-18).
  validateSearch: (s: Record<string, unknown>): { tab?: CloseKombatPageTab } => ({
    ...(isCloseKombatPageTab(s.tab) ? { tab: s.tab } : {}),
  }),
  component: CloseKombatPage,
});

function CloseKombatPage() {
  const { tab: rawTab } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <CloseKombat rawTab={rawTab} setTab={(t) => navigate({ search: { tab: t }, replace: true })} />
  );
}
