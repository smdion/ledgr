import type { OverrideType } from "./override-options";

/** The changes whose save is admin-only: the wizard offers them only to an admin. */
export const ADMIN_ONLY_OVERRIDES = new Set<OverrideType>([
  "salary_change",
  "budget_change",
]);
