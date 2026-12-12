/** Whether the protection checklist asks about term life insurance. */
import type {
  MilestoneInput,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";

/** Why term life insurance isn't needed, or null when it is: a household at its FI target is
 *  self-insured, and one that ticks that no one depends on its income needs none. An unticked
 *  answer, or none, still asks. */
export function termLifeNotNeeded(
  input: Pick<MilestoneInput, "checklist">,
  now: Pick<MilestoneYear, "fiProgress">,
): string | null {
  if (now.fiProgress !== null && now.fiProgress >= 1)
    return "investments have reached the FI target, so the household is self-insured";
  if (input.checklist.noDependants === true)
    return "no one depends on your income";
  return null;
}
