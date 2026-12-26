// Remedy labels: the step a note asks of its reader, worded for whoever reads it.

import type { Permission, StepGate } from "../permissions";

/** Each permission as an admin grants it on RBAC Groups. */
export const PERMISSION_LABELS: Record<Permission, string> = {
  scenario: "Plan",
  portfolio: "Portfolio",
  performance: "Performance",
  budget: "Budget",
  savings: "Savings",
  brokerage: "Brokerage",
  version: "Version",
  contributionProfile: "Contribution Profile",
  sync: "Sync",
};

/** What each permission lets a viewer do, as Access Control lists it. Each line follows
 *  the procedures gated by that permission (`server/trpc.ts` `withPermission`). */
export const PERMISSION_SCOPES: Record<Permission, string> = {
  scenario:
    "Save, edit and delete Plans, and change glide paths, Simulation returns and Simulation assumptions. Applying a Plan needs only the permission for each profile it changes, and an admin for a Retirement Profile.",
  portfolio:
    "Add and delete portfolio snapshots, add and edit an account's sub-accounts, and edit holdings and fund facts. Without it, Benchmarks, holding history, SimpleFIN detail and suggestions, and the Roth IRA card don't show.",
  performance:
    "Add, edit, close and delete accounts, edit yearly Performance entries, finalize a year, and set cost basis, Roth basis and separation dates.",
  budget:
    "Edit budget items, amounts, columns and Budget profiles. Link items to contributions, the mortgage or the budget app, and push or pull amounts with it.",
  savings:
    "Edit savings goals, the emergency fund, allocations, transfers, planned transactions and extra-paycheck routing, and link goals or push contributions to the budget app.",
  brokerage:
    "Edit brokerage goals and the Brokerage page's planned events, and the Retirement page's contribution and withdrawal Changes by year. Salary and Retirement budget changes need an admin.",
  version:
    "Create, view, restore and delete versions, set their schedule and retention, and import or export backups.",
  contributionProfile:
    "Create, edit, delete and make active Salary and Contribution Profiles, and add or edit paycheck deductions and earnings. Deleting a deduction or earning needs an admin.",
  sync: "Run a sync now with the budget app, SimpleFIN or SEC fund facts, and re-push a portfolio snapshot to the budget app.",
};

/** A note's step and the gate on the procedure that takes it. `how` is the
 *  instruction for a reader past the gate; `what` (lowercase) names the step for anyone else. */
export type Remedy = { gate: StepGate; how: string; what: string };

/** Whether the reader passes a gate (`canTakeStep` in the user context). */
export type CanTake = (gate: StepGate) => boolean;

/** The remedy as its reader reads it: the step when they can take it, else who can. */
export function remedyText(remedy: Remedy, canTake: CanTake): string {
  if (canTake(remedy.gate)) return remedy.how;
  const who =
    remedy.gate === "admin"
      ? "An admin"
      : `Someone with the ${PERMISSION_LABELS[remedy.gate]} permission`;
  return `${who} can ${remedy.what}.`;
}
