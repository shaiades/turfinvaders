// /god-mode — folded into Command as the Pulse tab (cockpit overhaul
// 2026-12-26). This stub keeps every old bookmark and shared ?month link
// working. The owner guard stays: the redirect target coerces non-owners
// to Dispatch anyway, but this keeps the old front door's manners.

import { createFileRoute, Navigate } from "@tanstack/react-router";
import { requireRoleBeforeLoad } from "@/lib/roles";

const MONTH_RE = /^\d{4}-\d{2}-01$/;

export const Route = createFileRoute("/_authenticated/god-mode")({
  head: () => ({ meta: [{ title: "Pulse — Turf Invaders" }] }),
  beforeLoad: requireRoleBeforeLoad(["owner"]),
  validateSearch: (s: Record<string, unknown>): { month?: string } => ({
    month: typeof s.month === "string" && MONTH_RE.test(s.month) ? s.month : undefined,
  }),
  component: GodModeRedirect,
});

function GodModeRedirect() {
  const { month } = Route.useSearch();
  return (
    <Navigate to="/dashboard" search={{ tab: "pulse", ...(month ? { month } : {}) }} replace />
  );
}
