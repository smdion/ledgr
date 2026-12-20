/** Money Guy's paid-off home by 60 for a mortgage still owed: the schedule, the "or able to
 *  be" test against liquid investments, and the extra principal that owns it sooner. */
import {
  FOO_LAST_STEP,
  HOUSING_COST_SHARE,
  PAID_OFF_HOME_BY_AGE,
} from "@/lib/config/milestones";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { calculateLoanMonthlyPayment } from "@/lib/utils/math";
import { result } from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  MilestoneInput,
  MilestoneResult,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";

type Mortgage = NonNullable<MilestoneInput["mortgage"]>;

/** The extra principal a month that pays the balance off in `months`, on
 *  top of today's principal + interest; null when it can't be sized (no
 *  balance or rate, or no months left). */
export function extraPrincipalToPayOffBy(
  mortgage: MilestoneInput["mortgage"],
  months: number,
): number | null {
  const balance = mortgage?.balance;
  const rate = mortgage?.annualRate;
  const pi = mortgage?.principalAndInterest;
  if (balance == null || rate == null || pi == null || balance <= 0)
    return null;
  if (months < 1) return null;
  const needed = calculateLoanMonthlyPayment(balance, rate, months / 12);
  return Math.max(0, needed - pi);
}

/**
 * The paid-off-home result while a mortgage is owed. On track when the schedule ends by 60 or
 * liquid investments cover the balance. Extra principal is asked only before 60, once no
 * earlier FOO step is behind (`fooStep`), and while housing stays within 3/5/25's stretch.
 */
export function owedHomeResult(
  input: MilestoneInput,
  now: MilestoneYear,
  fooStep: number | null,
): MilestoneResult {
  const mortgage = input.mortgage;
  const payoffYear = mortgage?.payoffYear ?? null;
  const payoffAge =
    payoffYear !== null ? now.age + (payoffYear - input.asOfYear) : null;
  const pastTarget = payoffAge !== null && payoffAge > PAID_OFF_HOME_BY_AGE;
  const balance = mortgage?.balance ?? null;
  const coverable = balance !== null && balance > 0 && now.liquid >= balance;
  const late = pastTarget && !coverable && mortgage != null;
  const step = late
    ? extraPrincipalStep(mortgage, now, payoffAge, fooStep)
    : null;
  return result("paidOffHome", {
    status: payoffAge === null ? "unknown" : late ? "behind" : "onTrack",
    headline: payoffYear
      ? `Mortgage paid off ${payoffYear}`
      : "Mortgage payoff date unknown",
    note:
      pastTarget && coverable
        ? "Liquid investments could pay off the balance today"
        : (step?.note ?? null),
    nextStep: step?.nextStep ?? null,
    expectedYear: payoffYear,
    expectedAge: payoffAge,
  });
}

function extraPrincipalStep(
  mortgage: Mortgage,
  now: MilestoneYear,
  payoffAge: number,
  fooStep: number | null,
): { nextStep: string | null; note: string | null } {
  const by = PAID_OFF_HOME_BY_AGE;
  if (now.age >= by) return { nextStep: null, note: null };
  if (fooStep !== null && fooStep < FOO_LAST_STEP)
    return {
      nextStep: null,
      note: `Extra principal comes after FOO step ${fooStep}`,
    };
  const late = `on schedule ${Math.ceil(payoffAge - by)} years after age ${by}`;
  const extra = extraPrincipalToPayOffBy(mortgage, (by - now.age) * 12);
  if (extra === null)
    return {
      nextStep: `Make extra principal payments to own the home by ${by} — it's ${late}`,
      note: null,
    };
  // What fits in the housing share isn't known without the income.
  if (now.grossIncome === null) return { nextStep: null, note: null };
  const room =
    (now.grossIncome / 12) * HOUSING_COST_SHARE.stretch -
    mortgage.monthlyHousingCost;
  return extra <= room
    ? {
        nextStep: `Pay about ${formatCurrency(extra)} more principal a month to own the home by ${by} — it's ${late}`,
        note: null,
      }
    : {
        nextStep: null,
        note: `Owning it by ${by} would take about ${formatCurrency(extra)} more principal a month, past ${formatPercent(HOUSING_COST_SHARE.stretch)} of gross pay for housing`,
      };
}
