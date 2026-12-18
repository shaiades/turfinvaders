import { createServerFn } from "@tanstack/react-start";
import { DEFAULT_OFFICE } from "@/lib/offices";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Admin-tier profile deletion (Owner + Manager since 2026-09-16; Managers
 * may not touch Owner/Manager accounts). Removes the auth user (cascades to
 * profile, user_roles, daily_logs FK, etc.) so ghost CSV-imported profiles
 * can be cleared; anyone with history is archived instead.
 */
export const deleteProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const obj = (data && typeof data === "object") ? data as Record<string, unknown> : {};
    const id = typeof obj.id === "string" ? obj.id : "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid profile id");
    return { id };
  })
  .handler(async ({ data, context }) => {
    const { data: roles, error: rolesErr } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (rolesErr) throw rolesErr;
    const callerRoles = (roles ?? []).map((r) => r.role as string);
    const isOwner = callerRoles.includes("owner");
    // HR deletes/archives with Manager powers (owner decision 2026-12-18).
    if (!isOwner && !callerRoles.includes("office_staff") && !callerRoles.includes("hr")) {
      throw new Error("Only Owners, Managers, and HR can delete profiles");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Managers may not delete/archive privileged accounts — mirrors
    // canManageTarget and the archive_agent target rule.
    if (!isOwner) {
      const { data: targetRoles, error: tErr } = await supabaseAdmin
        .from("user_roles")
        .select("role")
        .eq("user_id", data.id);
      if (tErr) throw new Error(tErr.message);
      const privileged = (targetRoles ?? []).some(
        (r) => r.role === "owner" || r.role === "office_staff",
      );
      if (privileged) throw new Error("Only Owners can delete Owner or Manager accounts");
    }

    // Anyone with production history is ARCHIVED, never hard-deleted —
    // deleting them would orphan payroll/lead rows behind FK constraints
    // (the old bare delete simply failed on those, so the trash can looked
    // broken). Archiving removes them from every roster surface.
    const [logsR, metricsR, leadsR] = await Promise.all([
      supabaseAdmin
        .from("daily_logs")
        .select("id", { count: "exact", head: true })
        .eq("canvasser_id", data.id),
      supabaseAdmin
        .from("daily_metrics")
        .select("id", { count: "exact", head: true })
        .eq("canvasser_id", data.id),
      supabaseAdmin
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("canvasser_id", data.id),
    ]);
    const hasData = (logsR.count ?? 0) + (metricsR.count ?? 0) + (leadsR.count ?? 0) > 0;

    const archive = async () => {
      const { error } = await supabaseAdmin
        .from("profiles")
        .update({ is_active: false, team_id: null, suspension_tracked: false })
        .eq("id", data.id);
      if (error) throw error;
      return { ok: true, archived: true };
    };
    if (hasData) return archive();

    // True ghost: clear role rows first (they FK the profile), then the auth
    // user (cascades to the profile) — placeholder profiles have no auth
    // user, so fall back to deleting the bare row; any stray FK left means
    // it wasn't a ghost after all, so archive rather than fail.
    // prepare_profile_deletion removes the role rows under the same advisory
    // lock as set_user_role and refuses to delete the last Owner.
    const { error: prepErr } = await supabaseAdmin.rpc("prepare_profile_deletion", {
      _target: data.id,
    });
    if (prepErr) throw new Error(prepErr.message);
    const { error: authErr } = await supabaseAdmin.auth.admin.deleteUser(data.id);
    if (authErr) {
      const { error } = await supabaseAdmin.from("profiles").delete().eq("id", data.id);
      if (error) return archive();
    }
    return { ok: true, archived: false };
  });

/**
 * Owner-only Van (team) deletion, allowed only for vans with no production
 * history. profiles.team_id FKs SET NULL so members survive as Unassigned —
 * but the daily_logs/leads team_id snapshots are the ONLY record of which
 * van historical production belonged to, so a van with rows must be renamed
 * or emptied, never deleted (owner, 2026-08-27; migration 20260827010000
 * adds the ON DELETE RESTRICT backstop in the DB).
 */
export const deleteVan = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const obj = (data && typeof data === "object") ? data as Record<string, unknown> : {};
    const id = typeof obj.id === "string" ? obj.id : "";
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid van id");
    return { id };
  })
  .handler(async ({ data, context }) => {
    const { data: roles, error: rolesErr } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (rolesErr) throw rolesErr;
    // Admin tier (owner decision 2026-09-16) — matches the "Admins manage
    // teams" RLS that now governs van create/edit.
    const canDelete = (roles ?? []).some((r) => r.role === "owner" || r.role === "office_staff");
    if (!canDelete) throw new Error("Only Owners and Managers can delete vans");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const [logsN, leadsN, metricsN] = await Promise.all([
      supabaseAdmin
        .from("daily_logs")
        .select("id", { count: "exact", head: true })
        .eq("team_id", data.id),
      supabaseAdmin
        .from("leads")
        .select("id", { count: "exact", head: true })
        .eq("team_id", data.id),
      supabaseAdmin
        .from("daily_metrics")
        .select("id", { count: "exact", head: true })
        .eq("team_id", data.id),
    ]);
    if (logsN.error) throw logsN.error;
    if (leadsN.error) throw leadsN.error;
    // daily_metrics.team_id ships in migration 20260827010000 — before it's
    // applied the column is missing (42703) and counts as zero history.
    if (metricsN.error && metricsN.error.code !== "42703") throw metricsN.error;
    const historyRows =
      (logsN.count ?? 0) + (leadsN.count ?? 0) + (metricsN.error ? 0 : (metricsN.count ?? 0));
    const friendly = (n: number | null) =>
      `This van ${n ? `has ${n} production row${n === 1 ? "" : "s"}` : "still has production history"} attributed to it — deleting it would erase that history's van. Rename the van or move its people instead.`;
    if (historyRows > 0) throw new Error(friendly(historyRows));
    const { error } = await supabaseAdmin.from("teams").delete().eq("id", data.id);
    // 23503 = the ON DELETE RESTRICT backstop caught rows the pre-check
    // missed; surface the same explanation, not a raw FK violation.
    if (error?.code === "23503") throw new Error(friendly(null));
    if (error) throw error;
    return { ok: true };
  });

/**
 * Owner-only manual weekly entry. Writes a single daily_logs row on the
 * selected week's Monday using admin client to bypass canvasser-self RLS.
 * Maps: sales -> sales, demos_sits = sits - sales, no_demo = leads - sits.
 */
export const upsertManualWeekly = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const o = (data && typeof data === "object") ? data as Record<string, unknown> : {};
    const canvasser_id = typeof o.canvasser_id === "string" ? o.canvasser_id : "";
    const week_start = typeof o.week_start === "string" ? o.week_start : "";
    const raw_leads = Math.max(0, Number(o.total_leads ?? 0) | 0);
    const raw_sits = Math.max(0, Number(o.total_sits ?? 0) | 0);
    const raw_sales = Math.max(0, Number(o.total_sales ?? 0) | 0);
    if (!/^[0-9a-f-]{36}$/i.test(canvasser_id)) throw new Error("Invalid canvasser");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week_start)) throw new Error("Invalid week");
    // Auto-clamp instead of throwing so a typo doesn't blank the app.
    const total_sales = raw_sales;
    const total_sits = Math.max(raw_sits, total_sales);
    const total_leads = Math.max(raw_leads, total_sits);
    return { canvasser_id, week_start, total_leads, total_sits, total_sales };

  })
  .handler(async ({ data, context }) => {
    const { data: roles } = await context.supabase
      .from("user_roles").select("role").eq("user_id", context.userId);
    if (!(roles ?? []).some((r) => r.role === "owner")) throw new Error("Only owners");

    const demos_sits = data.total_sits - data.total_sales;
    const no_demo = data.total_leads - data.total_sits;

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: prof } = await supabaseAdmin
      .from("profiles").select("team_id, office_location").eq("id", data.canvasser_id).maybeSingle();

    const { error } = await supabaseAdmin.from("daily_logs").upsert({
      canvasser_id: data.canvasser_id,
      team_id: prof?.team_id ?? null,
      log_date: data.week_start,
      office_location: prof?.office_location ?? DEFAULT_OFFICE,
      demos_sits,
      sales: data.total_sales,
      no_demo,
    }, { onConflict: "canvasser_id,log_date,office_location" });
    if (error) throw error;

    // Rank + pay-lock evaluation runs from write paths (the per-row
    // daily_logs trigger was dropped for bulk-import cost). Best effort.
    await supabaseAdmin
      .rpc("refresh_canvasser_rank", { _canvasser_id: data.canvasser_id })
      .then(null, () => undefined);
    return { ok: true };
  });

/**
 * Compute a canvasser's weekly paycheck. The underlying SECURITY DEFINER
 * function is no longer executable by authenticated users directly — callers
 * must go through this server fn, which enforces role checks and invokes the
 * RPC via the service-role client.
 */
export const getWeeklyPaycheck = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const o = (data && typeof data === "object") ? data as Record<string, unknown> : {};
    const canvasser_id = typeof o.canvasser_id === "string" ? o.canvasser_id : "";
    const week_start = typeof o.week_start === "string" ? o.week_start : "";
    if (!/^[0-9a-f-]{36}$/i.test(canvasser_id)) throw new Error("Invalid canvasser");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week_start)) throw new Error("Invalid week");
    return { canvasser_id, week_start };
  })
  .handler(async ({ data, context }) => {
    // Caller must be the canvasser themselves, Admin-tier (owner/Manager —
    // Managers were omitted by oversight; every sibling payroll read admits
    // them), or a captain of their team.
    const [rolesR, meProfR, targetProfR] = await Promise.all([
      context.supabase.from("user_roles").select("role").eq("user_id", context.userId),
      context.supabase.from("profiles").select("team_id").eq("id", context.userId).maybeSingle(),
      context.supabase.from("profiles").select("team_id").eq("id", data.canvasser_id).maybeSingle(),
    ]);
    const roles = (rolesR.data ?? []).map((r) => r.role);
    const isAdmin =
      roles.includes("owner") ||
      roles.includes("office_staff") ||
      roles.includes("bookkeeper") ||
      roles.includes("hr");
    const isCaptain = roles.includes("captain");
    const isSelf = context.userId === data.canvasser_id;
    const sameTeam = !!meProfR.data?.team_id && meProfR.data.team_id === targetProfR.data?.team_id;
    if (!isSelf && !isAdmin && !(isCaptain && sameTeam)) {
      throw new Error("Not authorized");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rows, error } = await supabaseAdmin.rpc("calc_weekly_paycheck", {
      _canvasser_id: data.canvasser_id,
      _week_start: data.week_start,
    });
    if (error) throw error;
    return rows?.[0] ?? null;
  });

/** Row shape returned by the calc_weekly_paycheck RPC. */
export type PaycheckRow = {
  week_start: string;
  week_end: string;
  sits: number;
  points: number;
  sales: number;
  sale_price_total: number;
  hours: number;
  reg_hours: number;
  ot_hours: number;
  dt_hours: number;
  hourly_rate: number;
  regular_rate: number;
  base_pay: number;
  ot_premium_pay: number;
  meal_premium_count: number;
  meal_premium_pay: number;
  rest_premium_count: number;
  rest_premium_pay: number;
  sick_hours: number;
  sick_pay: number;
  commission_rate: number;
  commission: number;
  sit_bonus: number;
  monster_bonus: number;
  total_pay: number;
  rank: string;
  exceptions: Record<string, unknown> | null;
};

export type PaycheckResult = {
  canvasser_id: string;
  paycheck: PaycheckRow | null;
  error: string | null;
};

/**
 * Batched weekly paychecks for the Payroll Ledger and Last Week's Results —
 * same engine as getWeeklyPaycheck (calc_weekly_paycheck via service role),
 * one server round-trip for many canvassers. Authorization mirrors the
 * Payroll tab audience: owners and office staff may fetch any canvasser,
 * captains only their own team, everyone else only themselves. Unauthorized
 * ids are silently dropped from the result rather than failing the batch.
 */
export const getWeeklyPaychecks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const o = (data && typeof data === "object") ? data as Record<string, unknown> : {};
    const week_start = typeof o.week_start === "string" ? o.week_start : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(week_start)) throw new Error("Invalid week");
    const raw = Array.isArray(o.canvasser_ids) ? o.canvasser_ids : [];
    if (raw.length > 300) throw new Error("Too many CD Reps");
    const canvasser_ids = raw.map((id) => {
      if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid CD Rep id");
      return id;
    });
    return { week_start, canvasser_ids };
  })
  .handler(async ({ data, context }) => {
    const { data: roles, error: rolesErr } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (rolesErr) throw rolesErr;
    const roleSet = new Set((roles ?? []).map((r) => r.role));

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let allowedIds = data.canvasser_ids;
    if (
      roleSet.has("owner") ||
      roleSet.has("office_staff") ||
      roleSet.has("bookkeeper") ||
      roleSet.has("hr")
    ) {
      // Full access — the Payroll tab audience (+ the read-only bookkeeper).
    } else if (roleSet.has("captain")) {
      const { data: meProf } = await supabaseAdmin
        .from("profiles").select("team_id").eq("id", context.userId).maybeSingle();
      const myTeam = meProf?.team_id ?? null;
      const { data: teamProfiles } = myTeam
        ? await supabaseAdmin
            .from("profiles").select("id").in("id", data.canvasser_ids).eq("team_id", myTeam)
        : { data: [] as { id: string }[] };
      const permitted = new Set((teamProfiles ?? []).map((p) => p.id));
      permitted.add(context.userId);
      allowedIds = data.canvasser_ids.filter((id) => permitted.has(id));
    } else {
      allowedIds = data.canvasser_ids.filter((id) => id === context.userId);
    }

    const results: PaycheckResult[] = new Array(allowedIds.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < allowedIds.length) {
        const idx = cursor++;
        const id = allowedIds[idx];
        try {
          const { data: rows, error } = await supabaseAdmin.rpc("calc_weekly_paycheck", {
            _canvasser_id: id,
            _week_start: data.week_start,
          });
          if (error) throw error;
          results[idx] = { canvasser_id: id, paycheck: (rows?.[0] as PaycheckRow | undefined) ?? null, error: null };
        } catch (e) {
          results[idx] = { canvasser_id: id, paycheck: null, error: e instanceof Error ? e.message : String(e) };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(8, Math.max(allowedIds.length, 1)) }, () => worker()));
    return { week_start: data.week_start, results };
  });

/** Row shape returned by the calc_monthly_paycheck RPC. */
export type MonthlyPaycheckRow = {
  month_start: string;
  month_end: string;
  total_sits: number;
  total_points: number;
  total_sales: number;
  sale_price_total: number;
  weekly_pay_total: number;
  volume_bonus: number;
  volume_bonus_ot_true_up: number;
  total_pay: number;
};

export type MonthlyPaycheckResult = {
  canvasser_id: string;
  paycheck: MonthlyPaycheckRow | null;
  error: string | null;
};

/**
 * Batched monthly paychecks (calc_monthly_paycheck: weekly pay totals plus the
 * $1,500-per-$100k Volume Bonus). Same authorization as getWeeklyPaychecks.
 * Lower concurrency — each monthly RPC internally walks ~5 weekly calcs.
 */
export const getMonthlyPaychecks = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => {
    const o = (data && typeof data === "object") ? data as Record<string, unknown> : {};
    const month_start = typeof o.month_start === "string" ? o.month_start : "";
    if (!/^\d{4}-\d{2}-01$/.test(month_start)) throw new Error("Invalid month");
    const raw = Array.isArray(o.canvasser_ids) ? o.canvasser_ids : [];
    if (raw.length > 300) throw new Error("Too many CD Reps");
    const canvasser_ids = raw.map((id) => {
      if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) throw new Error("Invalid CD Rep id");
      return id;
    });
    return { month_start, canvasser_ids };
  })
  .handler(async ({ data, context }) => {
    const { data: roles, error: rolesErr } = await context.supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", context.userId);
    if (rolesErr) throw rolesErr;
    const roleSet = new Set((roles ?? []).map((r) => r.role));

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    let allowedIds = data.canvasser_ids;
    if (
      roleSet.has("owner") ||
      roleSet.has("office_staff") ||
      roleSet.has("bookkeeper") ||
      roleSet.has("hr")
    ) {
      // Full access — the Payroll tab audience (+ the read-only bookkeeper).
    } else if (roleSet.has("captain")) {
      const { data: meProf } = await supabaseAdmin
        .from("profiles").select("team_id").eq("id", context.userId).maybeSingle();
      const myTeam = meProf?.team_id ?? null;
      const { data: teamProfiles } = myTeam
        ? await supabaseAdmin
            .from("profiles").select("id").in("id", data.canvasser_ids).eq("team_id", myTeam)
        : { data: [] as { id: string }[] };
      const permitted = new Set((teamProfiles ?? []).map((p) => p.id));
      permitted.add(context.userId);
      allowedIds = data.canvasser_ids.filter((id) => permitted.has(id));
    } else {
      allowedIds = data.canvasser_ids.filter((id) => id === context.userId);
    }

    const results: MonthlyPaycheckResult[] = new Array(allowedIds.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < allowedIds.length) {
        const idx = cursor++;
        const id = allowedIds[idx];
        try {
          const { data: rows, error } = await supabaseAdmin.rpc("calc_monthly_paycheck", {
            _canvasser_id: id,
            _month_start: data.month_start,
          });
          if (error) throw error;
          results[idx] = { canvasser_id: id, paycheck: (rows?.[0] as MonthlyPaycheckRow | undefined) ?? null, error: null };
        } catch (e) {
          results[idx] = { canvasser_id: id, paycheck: null, error: e instanceof Error ? e.message : String(e) };
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, Math.max(allowedIds.length, 1)) }, () => worker()));
    return { month_start: data.month_start, results };
  });
