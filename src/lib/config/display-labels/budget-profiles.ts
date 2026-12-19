// Budget profile labels: notes the budget page's profile list shows.

import { remedyText, type CanTake, type Remedy } from "./remedy";

/** Said on the budget page with no profile to show: none stored yet
 *  (`budget.createProfile`), or none active (`budget.setActiveProfile`). */
export function noActiveBudgetProfileNote(
  profileCount: number,
  canTake: CanTake,
): string {
  const none = profileCount === 0;
  const remedy: Remedy = {
    gate: "budget",
    how: none ? "Add one below." : "Activate one below.",
    what: none ? "add one" : "activate one",
  };
  return `${none ? "No budget profile yet." : "No active budget profile."} ${remedyText(remedy, canTake)}`;
}

/** Making one budget profile active (`budget.setActiveProfile`, the budget permission). */
const MAKE_ONE_PROFILE_ACTIVE: Remedy = {
  gate: "budget",
  how: "Make one profile active to clear this.",
  what: "make one profile active to clear this",
};

/** Said on the budget page while more than one budget profile is stored as
 *  active: names them all and the one Ledgr reads. */
export function budgetProfilesMarkedActiveNote(
  readName: string,
  otherNames: readonly string[],
  canTake: CanTake,
): string {
  const names = [readName, ...otherNames].map((name) => `"${name}"`);
  const listed = `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `Budget profiles ${listed} are each marked active. Ledgr reads "${readName}", the one listed first. ${remedyText(MAKE_ONE_PROFILE_ACTIVE, canTake)}`;
}
