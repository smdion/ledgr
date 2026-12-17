/** The milestone checklist (ticked by an admin), apart from config/milestones.ts so pages
 *  that read only the milestone thresholds don't load its labels. */

export const MILESTONE_CHECKLIST_ITEMS = {
  deductibles: "Cash covers our insurance deductibles",
  prepaid: "We're saving ahead for big known costs (college, cars, weddings)",
  will: "Wills are written",
  noDependants: "No one depends on our income",
  termLife: "Term life insurance is in place",
  healthDirective: "Health-care directives are signed",
} as const;

export type MilestoneChecklistItem = keyof typeof MILESTONE_CHECKLIST_ITEMS;
/** A checklist item that is a task: every item but the answer about dependants. */
type ChecklistTask = Exclude<MilestoneChecklistItem, "noDependants">;

/** Money Guy's 40s "protect and plan" list. */
export const PROTECTION_CHECKLIST_AGE = 40;

/** The tasks as a to-do, for a milestone's next step. */
export const MILESTONE_CHECKLIST_TODOS: Record<ChecklistTask, string> = {
  deductibles: "keep enough cash to cover your insurance deductibles",
  prepaid: "save ahead for big known costs",
  will: "write wills",
  termLife: "put term life insurance in place",
  healthDirective: "sign health-care directives",
};
