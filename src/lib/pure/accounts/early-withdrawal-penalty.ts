/**
 * Early-withdrawal penalty cost: prices the locked dollars drawn from each account in the
 * eligibility record, at 10% (IRC § 72(t)(1)) or the type's non-medical penalty (HSA's 20%,
 * IRC § 223(f)(4)(A)).
 */
import type {
  AccountEligibility,
  EligibilityRecord,
} from "@/lib/pure/accounts/eligibility";
import {
  getAccountTypeConfig,
  type AccountCategory,
} from "@/lib/config/account-types";
import { earlyWithdrawalPenaltyRate } from "@/lib/config/early-withdrawal-penalty-rate";
import type {
  IndividualAccountYearBalance,
  PenalizedDraw,
} from "@/lib/pure/accounts/account-balances.types";
import { proRataBasisShare } from "@/lib/pure/accounts/roth-basis-tracking";
import { roundToCents, sumBy } from "@/lib/utils/math";

/** A year's penalty under a dollar is rounding, not a warning. */
const LEAST_PENALTY_NAMED = 1;

type EarlyWithdrawalPenalty = {
  /** Sum of every account's penalty cost this year. */
  penaltyCost: number;
  /** Sum of every account's penalized dollars this year. */
  penalizedAmount: number;
  /** Each penalized account's dollars and cost. */
  byKey: Map<string, PenalizedDraw>;
};

/** What a draw past the open amount bears the penalty on. A workplace Roth's draw is part its
 *  own contributions, which bear none (§ 72(t)(1) taxes income only; § 402A, § 72(e)(8)).
 *  Converted money bears it in both kinds of Roth: the five-year clock that would free it
 *  isn't modelled. */
function penalizedAmountOf(
  account: AccountEligibility,
  withdrawn: number,
): number {
  const { category, rothContributionBasis: contributions } = account;
  const drawn = Math.max(0, withdrawn - account.penaltyFreeAmount);
  const isProRata =
    contributions !== undefined &&
    getAccountTypeConfig(category).rothOrderingRules === "pro_rata";
  if (!isProRata) return roundToCents(drawn);
  const balance = account.penaltyFreeAmount + account.penaltyExposedAmount;
  return roundToCents(drawn * (1 - proRataBasisShare(contributions, balance)));
}

/** Per account: the locked dollars its draw took, priced. */
export function computeEarlyWithdrawalPenalty(input: {
  exposure: EligibilityRecord;
  withdrawnByKey: ReadonlyMap<string, number>;
}): EarlyWithdrawalPenalty {
  const { exposure, withdrawnByKey } = input;
  const byKey: EarlyWithdrawalPenalty["byKey"] = new Map();
  let penaltyCost = 0;
  let penalizedAmount = 0;

  for (const [key, withdrawn] of withdrawnByKey) {
    const account = exposure.byKey.get(key);
    if (!account || account.penaltyExposedAmount <= 0) continue;
    const amount = penalizedAmountOf(account, withdrawn);
    if (amount <= 0) continue;
    const cost = roundToCents(
      amount * earlyWithdrawalPenaltyRate(account.category),
    );
    byKey.set(key, { amount, cost });
    penalizedAmount += amount;
    penaltyCost += cost;
  }

  return {
    penaltyCost: roundToCents(penaltyCost),
    penalizedAmount: roundToCents(penalizedAmount),
    byKey,
  };
}

type YearDraws = {
  individualAccountBalances: readonly Pick<
    IndividualAccountYearBalance,
    "category" | "draw"
  >[];
};

const penalizedDraws = (year: YearDraws) =>
  year.individualAccountBalances.flatMap((a) =>
    a.draw?.penalized ? [{ ...a.draw.penalized, category: a.category }] : [],
  );
const costOf = (draws: readonly PenalizedDraw[]) => sumBy(draws, (d) => d.cost);

/** Whether a projected year costs more penalty than the same year of another run. */
export function addsPenalty(year: YearDraws, other: YearDraws): boolean {
  const added = costOf(penalizedDraws(year)) - costOf(penalizedDraws(other));
  return added >= LEAST_PENALTY_NAMED;
}

/** A projected year's penalty, in either phase: the locked dollars drawn, their cost and the
 *  account types they came from. Null when there is none to speak of. */
export function yearPenalty(
  year: YearDraws,
): (PenalizedDraw & { categories: AccountCategory[] }) | null {
  const drawn = penalizedDraws(year);
  const cost = costOf(drawn);
  if (cost < LEAST_PENALTY_NAMED) return null;
  return {
    amount: sumBy(drawn, (d) => d.amount),
    cost,
    categories: drawn.map((d) => d.category),
  };
}
