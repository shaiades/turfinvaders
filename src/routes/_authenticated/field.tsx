import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/useAuth";
import { isAdminRole, requireRoleBeforeLoad, MANAGER_ROLES } from "@/lib/roles";
import { ActiveRun } from "@/components/ActiveRun";

export const Route = createFileRoute("/_authenticated/field")({
  head: () => ({ meta: [{ title: "Active Run — Turf Invaders" }] }),
  // Field + managers only (fence audit 2026-12-26): HR/bookkeeper could open
  // this and a stray tally tap would write field_pins under their uid.
  beforeLoad: requireRoleBeforeLoad([...MANAGER_ROLES, "canvasser"]),
  component: FieldPage,
});

// Role fan-out (dashboard.tsx pattern). Reads the effective role so View As
// previews the real thing.
function FieldPage() {
  const { role, experienceRole, loading } = useAuth();
  const navigate = useNavigate();
  if (loading) return <div className="text-sm text-muted-foreground">Loading…</div>;
  // Admin tier never canvasses from here — a stray tally tap would insert a
  // field_pins row under their uid and bump their daily_logs via trigger.
  if (isAdminRole(role)) return <Navigate to="/my-territory" replace />;
  // Confirmers work phones, not doors: old bookmarks and post-login landings
  // on /field roll to Dial Run (owner mandate 2026-10-19).
  if (experienceRole === "confirmer") return <Navigate to="/phones" replace />;
  // Captains normally live on their Territory tab (which adds Turf Tools),
  // but a hand-typed /field still gives them the canvass screen — Crew Map
  // button included (it was missing here pre-2026-09-14).
  return (
    <ActiveRun
      variant={role === "captain" ? "captain" : "canvasser"}
      onOpenCrewMap={role === "captain" ? () => navigate({ to: "/crew-map" }) : undefined}
    />
  );
}
