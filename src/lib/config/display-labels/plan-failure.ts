/** How a failed plan reads in text, by failure reason. `when` names the year it fails. */
export const PLAN_FAILURE_TEXT = {
  depleted: (when: string) => `runs out in ${when}`,
  shortfall: (when: string) => `can't fully fund spending in ${when}`,
};
