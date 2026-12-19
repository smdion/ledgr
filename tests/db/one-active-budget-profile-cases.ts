/**
 * Invented budget profiles for the one-active-budget-profile tag: three marked active before the
 * tag, of which the lowest id stays active after it; a budget item on each, which stays where it
 * is. Names and amounts are invented.
 */
export { ONE_ACTIVE_BUDGET_PROFILE_TAG as TAG } from "@/lib/db/migrate/v0113-one-active-budget-profile";

/** [id, name, active before the tag, active after it]. */
export const PROFILES: [number, string, boolean, boolean][] = [
  [1, "Invented Lean", false, false],
  [3, "Invented Usual", true, true],
  [4, "Invented Travel", true, false],
  [7, "Invented Holiday", true, false],
];

/** One budget item per profile: [item id, profile id, amount]. */
export const ITEMS: [number, number, number][] = [
  [11, 1, 100],
  [13, 3, 250],
  [14, 4, 400],
  [17, 7, 700],
];

/** Each profile's active flag after the tag, by id. */
export const ACTIVE_AFTER = Object.fromEntries(
  PROFILES.map(([id, , , after]) => [id, after]),
);
