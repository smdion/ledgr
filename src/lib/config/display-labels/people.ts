// People labels: what Settings → People says about the household's people.

import { remedyText, type CanTake, type Remedy } from "./remedy";

/** Picking the primary person: a person save (`people.update`, admin only). */
const PICK_PRIMARY_PERSON: Remedy = {
  gate: "admin",
  how: "To use someone else, edit them and save with Primary User checked: that clears it on everyone else.",
  what: "pick another",
};

/** A stored household with more than one person marked primary: the one Ledgr
 *  reads (`readName`, listed first), and how a save keeps one. */
export function manyPrimaryPeopleNote(
  readName: string,
  otherNames: readonly string[],
  canTake: CanTake,
): string {
  const names = [readName, ...otherNames];
  const listed = `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return `${listed} are ${names.length === 2 ? "both" : "all"} marked Primary User. Ledgr uses ${readName}, the one listed first, as the primary person. ${remedyText(PICK_PRIMARY_PERSON, canTake)}`;
}

/** The choice of who files a Single, Head of household or Qualifying surviving spouse return. */
export const RETURN_FILER_LABEL = "Files the return";
export const RETURN_FILER_TITLE =
  "Whose 65+ deduction amounts and Medicare surcharges this year's taxes and the projection count; unset: the primary person";

/** Settings → People's Tax return section: its title, and its body when it has nothing to show. */
export const RETURN_SETUP_TITLE = "Tax return";
export const RETURN_SETUP_NOTHING_TO_SET =
  "Nothing to set: neither this year's return nor the Retirement Profile's is a one-person return, and no spouses need choosing.";

/** Choosing a joint return's spouses: the Spouse column's picker (`people.setSpouse`, admin only). */
const CHOOSE_SPOUSES: Remedy = {
  gate: "admin",
  how: "Choose each spouse in the Spouse column.",
  what: "choose them",
};

/** A joint return of three or more people with no spouse pair chosen: what it leaves out. */
export function chooseSpousesHint(canTake: CanTake): string {
  return `The spouses on your joint return aren't chosen. Until they are, Ledgr counts no spousal IRA room, no spousal Social Security, no RMD spouse table and no one's 65+ deduction amounts. ${remedyText(CHOOSE_SPOUSES, canTake)}`;
}

/** Beside Primary User in the form of a person stored as primary whom Ledgr doesn't use
 *  (the box starts unchecked). */
export function unusedPrimaryMarkHint(readName: string): string {
  return `Also marked Primary User, but Ledgr uses ${readName}. Check Primary User to use this person instead. Saving with it unchecked clears the extra mark.`;
}
