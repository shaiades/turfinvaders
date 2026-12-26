import { createFileRoute } from "@tanstack/react-router";
import { CanvasserLeaderboard } from "@/components/CanvasserLeaderboard";
import { requireRoleBeforeLoad, MANAGER_ROLES } from "@/lib/roles";
import { Trophy } from "lucide-react";

export const Route = createFileRoute("/_authenticated/leaderboard")({
  head: () => ({ meta: [{ title: "Leaderboard — Turf Invaders" }] }),
  // Field + managers only (fence audit 2026-12-26).
  beforeLoad: requireRoleBeforeLoad([...MANAGER_ROLES, "canvasser"]),
  component: LeaderboardPage,
});

function LeaderboardPage() {
  // ONE board for everyone (dedupe 2026-12-26): the ranked ladder — the
  // race. The Admin tier used to get a third read-only Fleet Dispatch mount
  // here; their ops board lives on Command → Fleet Dispatch, so this page
  // is the race for them too.
  return (
    <div className="mx-auto max-w-6xl w-full px-3 py-4 space-y-4">
      <div className="flex items-center gap-2">
        <Trophy className="w-4 h-4 text-neon" />
        <h1 className="font-display text-sm text-neon uppercase tracking-widest">Leaderboard</h1>
      </div>
      <div data-tour="leaders-board">
        <CanvasserLeaderboard />
      </div>
    </div>
  );
}
