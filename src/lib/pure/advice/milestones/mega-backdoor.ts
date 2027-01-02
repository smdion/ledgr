/** The mega backdoor: after-tax room in each workplace plan, in words. */
import { formatCurrency } from "@/lib/utils/format";
import { sumBy } from "@/lib/utils/math";
import { result } from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  MegaBackdoorRow,
  MilestoneInput,
  MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones.types";

/** One plan's room, and the after-tax money it is less, when entered. */
function planRoom(plan: MegaBackdoorRow): string {
  const at = plan.employer ? `${plan.owner} at ${plan.employer}` : plan.owner;
  if (plan.room === null) return `${at}: pay or IRS limit not known`;
  const limit = `the ${formatCurrency(plan.limit)} limit`;
  const left =
    plan.over > 0
      ? `${formatCurrency(plan.over)} over ${limit}`
      : `${formatCurrency(plan.room)} of ${limit} left`;
  return plan.afterTax === null
    ? `${at}: ${left}`
    : `${at}: ${left}, with ${formatCurrency(plan.afterTax)} of after-tax money already in`;
}

export function megaBackdoor(input: MilestoneInput): MilestoneResult {
  const plans = input.megaBackdoor ?? [];
  const known = plans.filter((p) => p.room !== null);
  if (known.length === 0) {
    return result("megaBackdoor", {
      status: "unknown",
      headline: plans.length
        ? "Pay or IRS limit not known"
        : "No workplace plan set up",
    });
  }
  const room = sumBy(known, (p) => p.room);
  const notEntered = known.some((p) => p.afterTax === null);
  return result("megaBackdoor", {
    // Ledgr can't see whether a plan takes after-tax money: information, not a grade.
    status: "unknown",
    value: { kind: "currency", amount: room },
    headline: `Up to ${formatCurrency(room, 0)} of after-tax room left this year`,
    short: `${formatCurrency(room, 0)} left this year`,
    note: `If your plan allows after-tax contributions · before any profit-sharing${notEntered ? " · doesn't count after-tax money already in: enter it on Contributions" : ""}`,
    nextStep: plans.map(planRoom).join(" · "),
  });
}
