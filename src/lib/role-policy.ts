/** Pure role/permission vocabulary — no supabase, no router imports, so both
 *  browser code and server functions share one source of truth. Route-guard
 *  helpers that need the supabase client live in roles.ts, which re-exports
 *  everything here. */

/** All app roles, in priority order (highest first). sales_rep (closers,
 *  added 2026-07-29 for Close Kombat) sits above canvasser: a rep sees only
 *  their stats section, never the canvassing suite. confirmer (office
 *  confirmation staff, added 2026-09-09 for Cynthia) sits just above
 *  canvasser so the title wins the label when both are held — but it is a
 *  TITLE, not a tier: privilegeRole() collapses it to canvasser everywhere
 *  permissions or experience are decided. office / production / receptionist
 *  (added 2026-11-23/24 for the Office Portal) are NOT office_staff
 *  ("Manager"): they are one worker tier — identical behavior, different
 *  titles (owner ask 2026-11-23) — whose whole app is /office: clock in/out,
 *  lunch, time off. Gate on OFFICE_WORKER_ROLES, never on === "office". */
export const APP_ROLES = [
  "owner",
  "office_staff",
  "captain",
  "hr",
  "bookkeeper",
  "sales_rep",
  "production_manager",
  "office",
  "production",
  "receptionist",
  "confirmer",
  "canvasser",
] as const;
export type AppRole = (typeof APP_ROLES)[number];

/** The office-worker tier: one behavior (Office Portal, 8 PM auto-close,
 *  named time-off approvers), four titles. production_manager (Austin —
 *  owner ask 2026-11-24) punches and requests time off like the rest of the
 *  tier, and ADDITIONALLY gets the portal's Production tab: read production
 *  staff's time cards, approve their time off, record their sick days. The
 *  role is owner-granted only (not in MANAGER_GRANTABLE_ROLES, like hr).
 *  Mirrors public.is_office_worker() in SQL and the notify-day-off audience
 *  branch — change them together. */
export const OFFICE_WORKER_ROLES: readonly AppRole[] = [
  "office",
  "production",
  "receptionist",
  "production_manager",
] as const;

export function isOfficeWorkerRole(role: AppRole | string | null | undefined): boolean {
  if (!role) return false;
  return (OFFICE_WORKER_ROLES as readonly string[]).includes(role);
}

export function isAppRole(v: unknown): v is AppRole {
  return (APP_ROLES as readonly unknown[]).includes(v);
}

/** The privilege tier a role behaves as. Confirmers get the exact canvasser
 *  experience and permissions (owner directive 2026-09-09) — only roster
 *  labels show the real role. Collapse through this before comparing a role
 *  to "canvasser"; never hand a raw role to a `=== "canvasser"` check. */
export function privilegeRole(role: AppRole | null): AppRole | null;
export function privilegeRole(role: AppRole | string | null | undefined): string | null | undefined;
export function privilegeRole(role: unknown) {
  return role === "confirmer" ? "canvasser" : role;
}

/** Manager tier: owner, captain, and office_staff (the "admin" role) all get full managerial access. */
export const MANAGER_ROLES: readonly AppRole[] = ["owner", "captain", "office_staff"] as const;

export function isManagerRole(role: AppRole | string | null | undefined): boolean {
  if (!role) return false;
  return (MANAGER_ROLES as readonly string[]).includes(role);
}

/** Time & attendance ADMIN tier (owner ask 2026-10-15, for Zuleyma — HR):
 *  everyone who runs the timesheet editor at full power — edit/approve
 *  punches, resolve meal/rest states, record absences of any kind on any
 *  date, grant passes. HR is deliberately absent from MANAGER_ROLES,
 *  ADMIN_ROLES, PAYROLL_READ_ROLES and MANAGER_GRANTABLE_ROLES: no fleet
 *  ops, no settings, no payroll dollars, and the role is owner-granted
 *  only (same doctrine as bookkeeper). Mirrors public.is_time_admin() in
 *  SQL — change the two together. */
export const TIME_ADMIN_ROLES: readonly AppRole[] = ["owner", "office_staff", "hr"] as const;

export function isTimeAdminRole(role: AppRole | string | null | undefined): boolean {
  if (!role) return false;
  return (TIME_ADMIN_ROLES as readonly string[]).includes(role);
}

/** Roles that never ride a van (owner clarification 2026-10-15: "HR, or
 *  Accounting or sales never go in the van — that does not apply to them").
 *  These people are OFFICE, not Bench: they never appear in The Bench /
 *  Needs-Van pens, and vanless they read "Office" instead of "The Bench".
 *  Confirmers are deliberately absent — they collapse to the canvasser
 *  experience (privilegeRole) and ride like one. Extends the older inline
 *  owner/sales_rep exemptions (owner decisions 2026-08-04, 2026-09-16). */
export const VAN_EXEMPT_ROLES: readonly AppRole[] = [
  "owner",
  "office_staff",
  "hr",
  "bookkeeper",
  "sales_rep",
  "office",
  "production",
  "receptionist",
  "production_manager",
] as const;

export function isVanExemptRole(role: AppRole | string | null | undefined): boolean {
  if (!role) return false;
  return (VAN_EXEMPT_ROLES as readonly string[]).includes(role);
}

/** The vanless label: an office role reads "Office", everyone else is on
 *  The Bench awaiting a van. */
export function vanlessLabel(role: AppRole | string | null | undefined): string {
  return isVanExemptRole(role) ? "Office" : "The Bench";
}

/** Payroll/time READ tier: the Admin pair, the bookkeeper (Mary — owner
 *  decision 2026-10-01), and HR (Zuleyma — owner decision 2026-10-15:
 *  "can Zuleyma also approve payroll runs?"). Bookkeeper reads and writes
 *  NOTHING; HR also runs the draft→approve workflow (PAYROLL_RUN_ROLES).
 *  Both are deliberately absent from MANAGER_ROLES, ADMIN_ROLES, and
 *  MANAGER_GRANTABLE_ROLES (owner grants them; Managers cannot). Gates the
 *  /reports payroll surfaces and the paycheck server fns' read-everyone
 *  branch. */
export const PAYROLL_READ_ROLES: readonly AppRole[] = [
  "owner",
  "office_staff",
  "hr",
  "bookkeeper",
] as const;

/** Who may CREATE and APPROVE payroll runs (the draft→freeze workflow).
 *  Reopening an approved run stays OWNER-only — it unlocks paid wage
 *  history. Mirrors create_payroll_run / approve_payroll_run in SQL. */
export const PAYROLL_RUN_ROLES: readonly AppRole[] = ["owner", "office_staff", "hr"] as const;

export function isPayrollRunRole(role: AppRole | string | null | undefined): boolean {
  if (!role) return false;
  return (PAYROLL_RUN_ROLES as readonly string[]).includes(role);
}

/** Admin tier: owner and office_staff ONLY — captains are deliberately
 *  excluded. Gates the owner dashboard, the confirmation desk, and
 *  admin-only editing. Never widen a check from this to MANAGER_ROLES
 *  without an owner decision — the one recorded widening is area
 *  assignment (ZIP command + historical-ring promote, owner decision
 *  2026-09-28, migration 20260928120000); the direct history-outline
 *  delete stays admin-only. */
export const ADMIN_ROLES: readonly AppRole[] = ["owner", "office_staff"] as const;

export function isAdminRole(role: AppRole | string | null | undefined): boolean {
  if (!role) return false;
  return (ADMIN_ROLES as readonly string[]).includes(role);
}

/** People-admin tier (owner decision 2026-12-18: "full HR console"): who runs
 *  the roster — /users, rep profiles, add/invite/role-change/offboard. HR
 *  joins the Admin pair here (and ONLY here + the time tiers above): still no
 *  fleet ops, no settings, no arcade admin. Mirrors the SQL arms of
 *  set_user_role v5, archive_agent v2, offboard_person and the invite server
 *  fns — change them together. */
export const PEOPLE_ADMIN_ROLES: readonly AppRole[] = ["owner", "office_staff", "hr"] as const;

export function isPeopleAdminRole(role: AppRole | string | null | undefined): boolean {
  if (!role) return false;
  return (PEOPLE_ADMIN_ROLES as readonly string[]).includes(role);
}

/** Close Kombat (sales-rep stats): owner, office_staff, and the reps
 *  themselves — captains deliberately excluded (owner decision 2026-07-29).
 *  Gates the /close-kombat route; block_cards RLS mirrors this list. */
export const CLOSE_KOMBAT_ROLES: readonly AppRole[] = [
  "owner",
  "office_staff",
  "sales_rep",
] as const;

/** Daily Gratitude Gate on My Territory: canvassers AND captains do the
 *  check-in — they work the field (owner decision 2026-08-19). Owners,
 *  Admins, and sales reps skip straight to the map. Not a manager/admin
 *  tier — don't swap this list for one of those. */
export const GRATITUDE_GATE_ROLES: readonly AppRole[] = ["canvasser", "captain"] as const;

export function requiresGratitudeGate(role: AppRole | string | null | undefined): boolean {
  if (!role) return false;
  return (GRATITUDE_GATE_ROLES as readonly string[]).includes(role);
}

/** Blocking profile-photo gate (owner directive 2026-10-06, narrowed the same
 *  day: "don't request photos from anyone other than canvassers"). Canvassers
 *  (confirmers collapse in via privilegeRole) PLUS the office-worker tier
 *  (owner decision 2026-11-24: "make sure all the office staff has their
 *  avatar on the clock to see"— their avatar shows on the Time Clock card).
 *  Nobody else is ever asked for a photo: sales reps already have theirs
 *  (Monday-sourced rep_photos the owner wants kept as-is — a selfie must
 *  never replace one), captains and office_staff "Managers" are not asked,
 *  the owner administers the gate, and the bookkeeper is pure back-office.
 *  Don't re-widen this without an owner decision. */
export const PROFILE_PHOTO_ROLES: readonly AppRole[] = [
  "canvasser",
  ...OFFICE_WORKER_ROLES,
] as const;

export function requiresProfilePhoto(role: AppRole | string | null | undefined): boolean {
  const r = privilegeRole(role);
  return !!r && (PROFILE_PHOTO_ROLES as readonly string[]).includes(r);
}

/** Highest-priority role held: owner > office_staff > captain > sales_rep >
 *  canvasser; null when none of the app roles are present. */
export function primaryRole(roles: ReadonlyArray<AppRole | string>): AppRole | null {
  for (const r of APP_ROLES) if (roles.includes(r)) return r;
  return null;
}

/** Starting roles a CAPTAIN may give a BRAND-NEW account. Mirrors the
 *  createCanvasser/addTeamMember server rule — keep them in lockstep. */
export const LIMITED_CREATABLE_ROLES: readonly AppRole[] = ["canvasser", "sales_rep"] as const;

/** Roles a MANAGER (office_staff) may grant — create or change — on
 *  non-privileged accounts (owner decision 2026-09-16: "managers can create
 *  captains as well"; Managers run the day-to-day). Minting Owners/Managers
 *  stays owner-only. Mirrors the set_user_role RPC's office_staff arm. */
export const MANAGER_GRANTABLE_ROLES: readonly AppRole[] = [
  "captain",
  "sales_rep",
  "office",
  "production",
  "receptionist",
  "confirmer",
  "canvasser",
] as const;

/** Roles this actor may offer when CHANGING an existing account's role.
 *  Owners: any role. Managers: field tiers only, and canManageTarget still
 *  blocks them from Owner/Manager accounts (owner decision 2026-09-16 —
 *  supersedes the owner-only rule of 2026-08-12). Captains: none — they
 *  must never render a role dropdown. Mirrors the set_user_role RPC. */
export function assignableRolesFor(actor: AppRole | string | null | undefined): readonly AppRole[] {
  if (actor === "owner") return APP_ROLES;
  if (actor === "office_staff" || actor === "hr") return MANAGER_GRANTABLE_ROLES;
  return [];
}

/** Roles this actor may pick when CREATING a brand-new account (Add Player).
 *  Owners: any role, including additional Owners. Managers: up to Captain.
 *  Captains: canvasser tier only. */
export function creatableRolesFor(actor: AppRole | string | null | undefined): readonly AppRole[] {
  if (actor === "owner") return APP_ROLES;
  if (actor === "office_staff" || actor === "hr") return MANAGER_GRANTABLE_ROLES;
  if (actor === "captain") return LIMITED_CREATABLE_ROLES;
  return [];
}

/** May `actor` modify/delete an account holding `targetRoles`? Owners:
 *  always. Captains/office_staff/hr: only non-privileged targets (no owner,
 *  no office_staff). Last-owner protection is a separate check. Gates team,
 *  suspension, move, archive, offboard, and (for Managers + HR) role
 *  controls. */
export function canManageTarget(
  actor: AppRole | string | null | undefined,
  targetRoles: ReadonlyArray<AppRole | string>,
): boolean {
  if (actor === "owner") return true;
  if (actor === "captain" || actor === "office_staff" || actor === "hr") {
    return !targetRoles.some((r) => isAdminRole(r));
  }
  return false;
}

/** View As is an owner-only tool (owner decision 2026-08-12: it must never
 *  appear on a captain's or Admin's screen). Applied both where the bar
 *  renders (AppShell) and where the stored override is resolved (useAuth), so
 *  a stale localStorage value can't re-skin anyone but an owner. */
export function canUseViewAs(role: AppRole | string | null | undefined): boolean {
  return role === "owner";
}

/** Display labels/badge tones — shared by every roster surface. */
// office_staff renders as "Manager" (owner decision 2026-08-14): the chain of
// command reads Owner → Manager → Mentor. The enum values stay office_staff /
// captain / canvasser — they're baked into user_roles rows and RLS policies;
// only the labels change. New vocabulary (owner ask 2026-12-14): captain
// renders as "Mentor" and canvasser as "CD Rep" (Customer Development Rep).
export const ROLE_LABEL: Record<AppRole, string> = {
  owner: "Owner",
  office_staff: "Manager",
  captain: "Mentor",
  hr: "HR",
  bookkeeper: "Bookkeeper",
  sales_rep: "Sales Rep",
  office: "Office",
  production_manager: "Production Manager",
  production: "Production",
  receptionist: "Receptionist",
  confirmer: "Confirmer",
  canvasser: "CD Rep",
};

export const ROLE_TONE: Record<AppRole, string> = {
  owner: "text-victory border-victory/40",
  office_staff: "text-accent border-accent/40",
  captain: "text-neon border-neon/40",
  hr: "text-turf-pink border-turf-pink/40",
  bookkeeper: "text-victory/70 border-victory/30",
  sales_rep: "text-warning border-warning/40",
  office: "text-turf-cyan/80 border-turf-cyan/30",
  production_manager: "text-turf-cyan border-turf-cyan/50",
  production: "text-turf-cyan/80 border-turf-cyan/30",
  receptionist: "text-turf-cyan/80 border-turf-cyan/30",
  confirmer: "text-turf-cyan border-turf-cyan/40",
  canvasser: "text-muted-foreground border-border",
};
