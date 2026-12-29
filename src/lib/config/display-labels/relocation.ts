// Relocation tool labels: each reason a relocation query emits, worded as its note (why a
// scenario is read differently from what was typed, or a large purchase left out of a figure),
// the "Incomplete" tooltip and the tool's tips.
import { formatCurrency } from "@/lib/utils/format";
import { formatTrimmedPercent } from "@/lib/utils/percent";
import { NO_PAY_THIS_YEAR } from "@/lib/config/contribution-resolution-labels";
import type {
  LargePurchaseReadField,
  MoveProblem,
  RelocationReason,
  RelocationRefusal,
  RelocationSide,
  YearAdjustmentGap,
} from "@/lib/config/relocation-reasons";

/** The "Incomplete" badge's tooltip on a contribution profile's totals. */
export const INCOMPLETE_CONTRIBUTIONS_TIP = `Some contribution accounts have ${NO_PAY_THIS_YEAR} and are excluded from this total.`;

const years = (term: number) =>
  `${term} ${Math.abs(term) === 1 ? "year" : "years"}`;

const AMOUNT = { rule: "An amount is $0 or more", show: formatCurrency };
const RATE = { rule: "A rate is 0% to 100%", show: formatTrimmedPercent };
const TERM = {
  rule: "A term is a whole number of years from 0 to 50",
  show: years,
};

/** Each large purchase field a query reads leniently: its purchase form label, what a save
 *  takes, and how a value prints. */
const LARGE_PURCHASE_FIELD = {
  purchasePrice: { label: "Purchase Price", ...AMOUNT },
  downPaymentPercent: { label: "Down Payment", ...RATE },
  loanRate: { label: "Loan Rate", ...RATE },
  loanTermYears: { label: "Loan Term", ...TERM },
  ongoingMonthlyCost: { label: "Ongoing Monthly Cost", ...AMOUNT },
  saleProceeds: { label: "Sale Proceeds", ...AMOUNT },
} as const satisfies Record<LargePurchaseReadField, unknown>;

/** The note on a stored large purchase field read as `read` instead of `stored`. */
function largePurchaseReadNote({
  name,
  field,
  stored,
  read,
}: Extract<RelocationReason, { kind: "large-purchase-field-read" }>): string {
  const { label, rule, show } = LARGE_PURCHASE_FIELD[field];
  return `Large purchase "${name}", ${label}: ${show(stored)}. ${rule}, so it counts as ${show(read)}. To change it, remove the purchase and add it again.`;
}

/** The note on a purchase year whose net cash (below $0: paid out) the FI projection leaves out
 *  of its balances. */
function largePurchaseLeftOutNote({
  names,
  year,
  net,
}: Extract<RelocationReason, { kind: "large-purchase-left-out" }>): string {
  const cash = net < 0 ? "cash paid" : "net sale gain";
  return `Large purchase "${names.join(", ")}": its ${formatCurrency(Math.abs(net))} ${cash} in ${year} isn't in the FI projection's balances, because ${year} is past the projection's last year.`;
}

/** The note on a purchase a move skips, so the move's verdict doesn't look better than it is. */
function largePurchaseBeforeMoveNote({
  name,
  year,
  moveYear,
}: Extract<RelocationReason, { kind: "large-purchase-before-move" }>): string {
  return `${purchaseNamed(name, year)} is dated before a move in ${moveYear}, so that move doesn't count it. To include it, date it ${moveYear} or later.`;
}

const purchaseNamed = (name: string, year: number) =>
  name.trim()
    ? `Large purchase "${name}"`
    : `The ${year} large purchase with no name`;

/** Why Relocation doesn't take a scenario, naming the field to fix: the save's refusal, and what a
 *  saved scenario shows in place of a result. */
export function relocationRefusalText(refusal: RelocationRefusal): string {
  switch (refusal.kind) {
    case "move-after-retirement":
      return `Planned Move Year: ${refusal.moveYear} isn't before you retire in ${refusal.retirementYear}, and Relocation doesn't cover a move after retirement. Enter ${refusal.latestYear} or earlier, or clear it.`;
    case "purchase-before-move":
      return `Purchase Year: ${purchaseNamed(refusal.name, refusal.year)} is dated ${refusal.year}, before the Planned Move Year, ${refusal.moveYear}. Remove it and add it again dated ${refusal.moveYear} or later, or plan the move for ${refusal.year} or earlier.`;
    case "purchase-loan-no-term":
      return `${LARGE_PURCHASE_FIELD.loanTermYears.label}: ${purchaseNamed(refusal.name, refusal.year)} is financed with no term. Remove it and add it again with a term of 1 year or more.`;
  }
}

const RELOCATION_SIDE_LABEL: Record<RelocationSide, string> = {
  current: "Current Budget",
  relocation: "Relocation Budget",
};

function yearAdjustmentGapText(year: number, gap: YearAdjustmentGap): string {
  switch (gap) {
    case "profile-gone":
      return `The ${year} year adjustment names a Budget Profile that no longer exists, so ${year} spends the relocation budget. Pick a Budget Profile or type an amount for ${year}.`;
    case "no-column":
      return `The ${year} year adjustment names a Budget Profile but no column, so ${year} spends the relocation budget. Pick a column or type an amount for ${year}.`;
    case "negative-amount":
      return `The ${year} year adjustment's typed amount is below $0, so ${year} spends the relocation budget. Type $0 or more, or pick a Budget Profile for ${year}.`;
  }
}

/** A year adjustment chip's words for its gap: its typed amount, or its Budget Profile's name. */
export function yearAdjustmentGapLabel(
  gap: YearAdjustmentGap,
  chip: { typed: string; profileName: string },
): string {
  switch (gap) {
    case "negative-amount":
      return `${chip.typed}, below $0: spends the budget`;
    case "profile-gone":
      return "Budget Profile not found";
    case "no-column":
      return `${chip.profileName}, no column`;
  }
}

/** A relocation reason as the note the Tools page shows. */
export function relocationReasonText(reason: RelocationReason): string {
  switch (reason.kind) {
    case "typed-amount-below-zero":
      return `The ${RELOCATION_SIDE_LABEL[reason.side]}'s custom amount, ${formatCurrency(reason.monthly)} a month, is below $0, so it spends its Budget Profile. Enter $0 or more, or clear it.`;
    case "year-adjustment-gap":
      return yearAdjustmentGapText(reason.year, reason.gap);
    case "fi-not-reached-by-retirement":
      return reason.moveYear === null
        ? "Moving now, the portfolio doesn't reach the relocation FI target by retirement."
        : `Moving in ${reason.moveYear}, the portfolio doesn't reach the relocation FI target by retirement.`;
    case "large-purchase-left-out":
      return largePurchaseLeftOutNote(reason);
    case "large-purchase-before-move":
      return largePurchaseBeforeMoveNote(reason);
    case "large-purchase-field-read":
      return largePurchaseReadNote(reason);
  }
}

/** The move year banner's words for a move that doesn't work: what goes wrong on the relocation
 *  budget, and what would help when no later year works either. */
export const MOVE_PROBLEM_TEXT: Record<
  MoveProblem,
  { what: string; help: string }
> = {
  "plan-fails": {
    what: "your money runs out or a year's spending goes unmet.",
    help: "Spend less, save more, or retire later.",
  },
  "purchase-draws-locked-money": {
    what: "a large purchase takes locked retirement money, with an early-withdrawal penalty.",
    help: "Put less cash into the purchase, or save more outside locked accounts.",
  },
  "living-costs-draw-locked-money": {
    what: "living costs after the move take locked retirement money, with an early-withdrawal penalty.",
    help: "Spend less after the move, or save more outside locked accounts.",
  },
};

/** The relocation tool's budget and contribution picker tips. */
export const RELOCATION_PICKER_TIPS = {
  currentBudget:
    "Budget profile used for your current living expenses. When a profile has month assignments, the weighted average is used automatically.",
  relocationBudget:
    "Budget profile for projected expenses after relocating. Use the custom field to enter a monthly amount.",
  currentContributions:
    "The Contribution Profile for your current scenario. Pay on both sides is the active Salary Profile. Managed on the Profiles page.",
  relocationContributions:
    "The Contribution Profile for the relocation scenario. Pay is the active Salary Profile, as on the current side. Create profiles on the Profiles page.",
};

/** The relocation tool's large purchase tips. */
export const LARGE_PURCHASE_TIPS = {
  portfolioHit:
    "The one-time cash the move's large purchases take from retirement money before retirement, less any sale proceeds. A purchase the move skips isn't counted.",
  monthlyCost:
    "Steady-state monthly loan payments + ongoing costs. A purchase the move skips isn't counted.",
  annualCost:
    "Total annualized cost from loan payments + ongoing costs, added to relocation expenses",
  largePurchases:
    "One-time purchases tied to the relocation — home, car, furniture, etc. The cash part comes out of retirement money. Loan payments and upkeep add to spending. While you work, they add to the relocation budget. Once you retire, they come on top of your Retirement budget. If a budget already includes this purchase, it counts twice.",
};

/** Under the figure cards: what the move doesn't change in the plan. */
export const RETIREMENT_SPENDS_ITS_BUDGET =
  "After you retire, the plan spends your Retirement budget, not the new city's cost. If the move changes what you'll spend in retirement, change your Retirement budget.";

/** The relocation tool's figure tips. */
export const RELOCATION_METRIC_TIPS = {
  monthlyDelta:
    "How much more (or less) you'd spend each month after relocating",
  leftOver:
    "Salary minus spending, as a share of salary, before and after relocating. Not a savings rate: contributions aren't counted.",
  balanceAtRetirementMove:
    "Projected portfolio balance at your configured retirement age on the blended path: current budget until the move year, then relocation budget.",
  portfolioAtRetirement:
    "Projected portfolio balance at your configured retirement age: staying, then moving in the earliest year that works. When no year works, moving now.",
  additionalNestEgg:
    "Extra savings required to maintain the same retirement readiness with higher expenses",
};
