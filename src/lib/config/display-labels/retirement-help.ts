// Retirement help: the "?" tips of the Retirement settings sections and the
// projection's panels.
import { SS_TAX_TIER2_INCLUSION_RATE } from "@/lib/config/ss-tax";
import { formatPercent } from "@/lib/utils/format";
import { MONEY_GUY_PICK_SENTENCE } from "./glide-path-names";

/** The Timeline section's tips. */
export const TIMELINE_TIPS = {
  retirementAge: "When contributions stop and withdrawals begin.",
  gapYears:
    "Years someone with a job has stopped before everyone retires: one person retired first, or a job ended early. Withdrawals for good haven't started yet. The projection marks these years in the Phase column; hover one to see the money.",
};

/** The Healthcare section's tips. */
export const HEALTHCARE_TIPS = {
  irmaa:
    "Medicare Part B+D surcharges triggered by MAGI cliffs. Crossing a cliff by $1 costs $1,000-$6,900+/year per person. The projection charges the surcharge for anyone 65+ whether this is on or off, except in Simple tax mode, which has no filing status and charges none. On: Roth conversions stop below the next cliff.",
  irmaaSurcharge:
    "Covers only the income-based surcharge. Standard Part B and D premiums aren't modeled: put them in your budget. On top of your budget, the surcharge raises what the year needs from the portfolio; with a percentage-of-balance strategy it comes out of what the withdrawal delivers, and Guyton-Klinger's withdrawal rate doesn't count it.",
  acaSubsidy:
    "ACA health insurance subsidy cliff. Going $1 over 400% FPL costs $15,000-$25,000+ in lost subsidies. The engine reports how close MAGI is to the cliff and warns when a year crosses it; it never changes a withdrawal or conversion to stay under.",
};

/** The Retirement budget section's tips. */
export const RETIREMENT_BUDGET_TIPS = {
  budget:
    "What you need each year in retirement, Social Security included: a Budget profile's column, or an amount you set. It grows by inflation until withdrawals start, then by your Spending raise.",
  flatAmount:
    "A flat yearly Retirement budget, used instead of the Budget profile.",
};

/** The Roth conversions control's tip. */
export const ROTH_CONVERSIONS_TIP =
  "Automatically convert Traditional balances to Roth each year to fill the target bracket. Most valuable during the 'golden window' between retirement and RMD age. Tax on conversions is paid from brokerage.";

/** The tax summary card's tip on lifetime tax by decade. */
export const TAX_BY_DECADE_TIP =
  "Each decade's share of lifetime tax paid, and that decade's own weighted effective rate — useful for spotting whether RMDs push later decades to a noticeably higher rate than your bracket-filled early retirement years.";

/** The withdrawal splits tip. */
export const WITHDRAWAL_SPLITS_TIP =
  "How a year's total withdrawal divides across accounts in Percentage mode. Values should sum to 100%. Only applies while Withdrawal Routing is set to Percentage.";

/** The glide path section's tip. */
export const GLIDE_PATH_TIP = `The yearly growth rate the fixed-return plan assumes at each age: the growth rate table in Settings. The Simulation draws from the mix instead, unless Settings centres it on this table. ${MONEY_GUY_PICK_SENTENCE} Darker segments in the bar below mean a higher rate.`;

/** The Income section's tips. */
export const INCOME_TIPS = {
  householdSalary:
    "Combined annual salary from your jobs. This is your starting income — grows each year by the Pre-Retirement Raise rate until retirement.",
  personRaise:
    "Annual salary raise % during working years, set per person. Affects future contributions and employer match.",
  raise:
    "Annual salary raise % during working years. Affects future contributions and employer match.",
  salaryCap: "Growth stops at this amount. Leave blank for no cap.",
  salaryProfile:
    "The Salary Profile this projection reads pay from. Picking one here makes it the active Salary Profile on every page.",
  contributionProfile:
    "The Contribution Profile this projection reads contributions from. Picking one here makes it the active Contribution Profile on every page.",
};

const SS_TOP_SHARE = formatPercent(SS_TAX_TIER2_INCLUSION_RATE, 0);

/** The Social Security section's Taxable Portion figure: the most federal tax can count (IRC §86). */
export const SS_TAXABLE_SHARE = `Up to ${SS_TOP_SHARE}`;

/** The Social Security section's tips. */
export const SOCIAL_SECURITY_TIPS = {
  monthlyBenefit:
    "Estimated benefit in today's dollars (find yours at ssa.gov). It grows with your Inflation rate each year, as Social Security's cost-of-living adjustment.",
  pia: "Primary Insurance Amount — the benefit at Full Retirement Age, from your SSA statement. Entering it lets the app adjust for early/delayed claiming and compare claiming ages below. Leave blank to keep using the flat Monthly Benefit above unadjusted.",
  startAge: "62 = earliest (reduced), 67 = full, 70 = max (+8%/yr for delay).",
  taxablePortion: `Federal tax counts up to ${SS_TOP_SHARE} of the benefit. The share depends on your other income, so the projection works it out each year.`,
};

/** The claiming age explorer's tip. */
export const CLAIMING_AGE_EXPLORER_TIP =
  "Runs your real projection at every claiming age from 62 to 70 and compares the money left at the end. An age where the money falls short is never recommended.";

/** The projection methodology panels' tips. */
export const METHODOLOGY_TIPS = {
  accumulation:
    "How salary, contributions, IRS limits, employer matches, and routing work during working years.",
  decumulation:
    "How withdrawals, taxes, RMDs, Roth conversions, and dynamic spending work during retirement.",
  validation:
    "How the engine is validated against published research, IRS tax law, and mathematical invariants.",
};

/** The Retirement profile's Inflation field tip. */
export const INFLATION_TIP =
  "How much prices rise each year in the projection. It raises your expenses and converts amounts to today's dollars. The Simulation varies inflation around this rate from year to year.";
