// A savings goal's status (`goalStatus` in lib/pure/savings), as the Savings page and the
// Dashboard's Savings Goals card word it.
import { formatCurrency, formatDate } from "@/lib/utils/format";

export type GoalStatus =
  /** The balance goes below $0 in this month. */
  | { kind: "overdrawn"; monthIndex: number }
  | { kind: "bucket" }
  | { kind: "efundFunded" }
  /** The emergency fund still needs `needed`, after repay. */
  | { kind: "efundBuilding"; needed: number }
  | { kind: "efundNotFunded"; needed: number }
  | { kind: "funded" }
  /** Under target with no target date, or the date has come. */
  | { kind: "behind" }
  /** First reaches the target in this month, and still holds it in the target month. */
  | { kind: "onTrack"; reachedMonthIndex: number }
  | { kind: "short"; amount: number; targetDate: string }
  /** The target month is past the projection's months, and the last one is short. */
  | { kind: "pastView"; targetDate: string }
  /** No fixed target: planned spending, and the balance never goes below $0. */
  | { kind: "spendingCovered" }
  | { kind: "accumulating" }
  | { kind: "notFunded" };

const LABEL: Record<
  Exclude<GoalStatus["kind"], "short" | "pastView">,
  string
> = {
  overdrawn: "Needs attention",
  bucket: "Bucket",
  efundFunded: "Funded",
  efundBuilding: "In progress",
  efundNotFunded: "Not funded",
  funded: "Funded",
  behind: "Behind",
  onTrack: "On track",
  spendingCovered: "On track",
  accumulating: "Accumulating",
  notFunded: "Not funded",
};

/** The text colour of each kind. A shortfall is a note, not a verdict. */
export const GOAL_STATUS_TONE: Record<GoalStatus["kind"], string> = {
  overdrawn: "text-red-600",
  bucket: "text-muted",
  efundFunded: "text-green-600",
  efundBuilding: "text-blue-600",
  efundNotFunded: "text-muted",
  funded: "text-green-600",
  behind: "text-red-600",
  onTrack: "text-blue-600",
  short: "text-muted",
  pastView: "text-muted",
  spendingCovered: "text-green-600",
  accumulating: "text-blue-600",
  notFunded: "text-faint",
};

export function goalStatusLabel(status: GoalStatus): string {
  if (status.kind === "short")
    return `${formatCurrency(status.amount)} short by ${formatDate(status.targetDate, "short")}`;
  if (status.kind === "pastView") return "Date past view";
  return LABEL[status.kind];
}
