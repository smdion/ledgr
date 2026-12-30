// Remedy labels: the step a note asks of its reader, worded for whoever reads it.

/** A note's step, which only an admin can take. `how` is the instruction for an admin;
 *  `what` (lowercase) names the step for anyone else. */
export type Remedy = { how: string; what: string };

/** The remedy as its reader reads it: the step when they can take it, else who can. */
export function remedyText(remedy: Remedy, canTake: boolean): string {
  return canTake ? remedy.how : `An admin can ${remedy.what}.`;
}
