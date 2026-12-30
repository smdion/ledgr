// Retirement help: the "?" tips of the Retirement settings sections.
import { SS_TAX_TIER2_INCLUSION_RATE } from "@/lib/config/ss-tax";
import { formatPercent } from "@/lib/utils/format";
import { OWN_RATE_PICKS_TEXT } from "./glide-path-names";

/** The Timeline section's tips. */
export const TIMELINE_TIPS = {
  retirementAge:
    "When contributions stop and withdrawals begin. A job whose last day is later pays until that day, and withdrawals begin after it.",
  gapYears:
    "Years someone with a job has stopped before everyone retires: one person retired first, or a job ended early. Withdrawals for good haven't started yet. In these years, as in any working year, what pay doesn't cover comes out of your accounts.",
};

/** The Healthcare section's tips. */
export const HEALTHCARE_TIPS = {
  irmaaSurcharge:
    "Covers only the income-based surcharge. Standard Part B and D premiums aren't modeled: put them in your budget. On top of your budget, the surcharge raises what the year needs from your investments; with a percentage-of-balance strategy it comes out of what the withdrawal delivers, and Guyton-Klinger's withdrawal rate doesn't count it.",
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
  "Automatically convert Traditional balances to Roth each year to fill the target bracket. Most valuable during the 'golden window' between retirement and the age required withdrawals begin. Tax on conversions is paid from brokerage; when brokerage can't pay it all, less is converted.";

/** The tip of the Roth conversions control's Medicare surcharge conversion limit. */
export const MEDICARE_CONVERSION_LIMIT_TIP =
  "Medicare adds a surcharge to Part B and Part D when your income for Medicare's limits (MAGI) goes over a cliff. Crossing a cliff by $1 costs $1,000-$6,900+/year per person. The projection charges each retired person the surcharge from the month their Medicare starts (65, unless Settings → People has another), whether this is on or off. Simple tax mode has no filing status and charges none. On: Roth conversions stop below the next cliff.";

/** The withdrawal splits tip. */
export const WITHDRAWAL_SPLITS_TIP =
  "How a year's total withdrawal divides across accounts in Percentage mode. Only applies while Withdrawal Routing is set to Percentage.";

/** The growth rate section's tip. */
export const GLIDE_PATH_TIP = `The yearly growth rate this profile's growth choice gives at each age, your plan's inflation included. The plan grows at it, and the Simulation's returns swing around it. ${OWN_RATE_PICKS_TEXT} Darker segments in the bar below mean a higher rate.`;

/** The Income section's tips. */
export const INCOME_TIPS = {
  householdSalary:
    "Combined yearly pay from your jobs, salary and bonus. This is your starting income. It grows each year by the Pre-Retirement Raise until retirement.",
  raise:
    "Yearly raise while working, set per person. With none typed, pay follows Inflation. Type 0 for no raise. Contributions and employer match that are a share of pay grow with it.",
  salaryCap:
    "Pay grows no higher than this, in today's dollars. The cap rises each year with Inflation. Leave blank for no cap.",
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
  amount:
    "Your benefit at full retirement age, in today's dollars, from your statement at ssa.gov. Ledgr adjusts it for your start age and grows it with Inflation. A spouse's benefit is worked out from it and added in the projection. Already getting checks? Change this amount until the line under it matches your check.",
  startAge:
    "62 is the earliest (reduced). Full retirement age is 66 to 67, by birth year. Each year you wait past it adds 8%, up to 70.",
  taxablePortion: `Federal tax counts up to ${SS_TOP_SHARE} of the benefit. The share depends on your other income, so the projection works it out each year.`,
};

/** The claiming age explorer's tip. */
export const CLAIMING_AGE_EXPLORER_TIP =
  "Runs your real projection at every claiming age from 62 to 70 and compares the money left at the end. An age where the money falls short is never recommended.";

/** The Retirement profile's Inflation field tip. */
export const INFLATION_TIP =
  "How much prices rise each year in the projection. It raises your expenses and converts amounts to today's dollars. The Simulation varies inflation around this rate from year to year.";
