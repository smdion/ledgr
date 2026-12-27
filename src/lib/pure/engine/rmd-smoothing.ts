/**
 * Sizes Roth conversions to shrink a future RMD toward projected spending need, netting out
 * estimated Traditional withdrawals. A cheap per-person analytical loop (no nested
 * re-simulation); each person's target sums into one household minimum.
 */
import { roundToCents, safeDivide } from "../../utils/math";
import { getRmdFactor } from "../../config/rmd-tables";

/** What the plan expects of the household's later years (`laterYearsOf`). */
export interface LaterYears {
  /** The withdrawal `yearsOn` years after this one, by the plan's spending strategy: what Social
   *  Security leaves of that year's spending, or the withdrawal the strategy sizes itself. */
  needIn: (yearsOn: number) => number;
  /** The return `yearsOn` years after this one; 0 is this year's, which comes after its
   *  conversion. */
  returnIn: (yearsOn: number) => number;
}

export interface RmdSmoothingPersonInput {
  personId: number;
  /** This person's current age this projected year. */
  currentAge: number;
  /** This person's RMD start age (SECURE 2.0, birth-year-dependent). */
  rmdStartAge: number;
  /** This person's Traditional balance across all pre-tax accounts, Retirement and Portfolio
   *  together, as the RMD requirement is measured. */
  personTraditionalBalance: number;
}

export interface RmdSmoothingInput {
  enabled: boolean;
  people: RmdSmoothingPersonInput[];
  /** Each owner's sole-beneficiary spouse's age this year (`soleBeneficiarySpouseAges`). */
  spouses: ReadonlyMap<number, number>;
  /** Household Traditional balance (`balances.preTax`): the denominator for this person's share
   *  of future Traditional withdrawals (not tracked per person outside RMDs). */
  householdTraditionalBalance: number;
  /** The household's structural Traditional share of its Retirement money (Traditional ÷ the
   *  Retirement balance at the year's start): future spending's Traditional share. Not this
   *  year's draw mix, so a cent of Traditional drawn can't switch the target on or off. */
  traditionalShare: number;
  laterYears: LaterYears;
}

interface RmdSmoothingPersonResult {
  personId: number;
  thisYearSmoothingTarget: number;
}

interface RmdSmoothingResult {
  byPerson: RmdSmoothingPersonResult[];
  /** Sum of every person's `thisYearSmoothingTarget`: one household minimum for
   *  `performRothConversion`, whose balance-proportional fan-out picks the accounts. */
  householdSmoothingTarget: number;
}

const EMPTY_RESULT: RmdSmoothingResult = {
  byPerson: [],
  householdSmoothingTarget: 0,
};

/**
 * Each person's smoothing target and the household minimum. All zero when disabled, no one
 * qualifies, or the projected RMD already lands at or under spending need.
 */
export function computeRmdSmoothingTargets(
  input: RmdSmoothingInput,
): RmdSmoothingResult {
  if (!input.enabled || input.people.length === 0) return EMPTY_RESULT;

  const { needIn, returnIn } = input.laterYears;
  const byPerson: RmdSmoothingPersonResult[] = [];
  let householdSmoothingTarget = 0;

  for (const person of input.people) {
    const yearsRemaining = person.rmdStartAge - person.currentAge;
    if (yearsRemaining <= 0) continue; // already at/past RMD age
    if (person.personTraditionalBalance <= 0) continue; // nothing to smooth

    const personShare = safeDivide(
      person.personTraditionalBalance,
      input.householdTraditionalBalance,
      0,
    );
    if (personShare <= 0) continue;

    /** This person's Traditional part of a later year's withdrawal. */
    const ownNeedIn = (yearsOn: number) =>
      needIn(yearsOn) * input.traditionalShare * personShare;

    // The first RMD reads the prior year-end balance (getRmdFactor's contract): this year's
    // growth, then each later year's draw and growth up to the year before it.
    let balance = person.personTraditionalBalance * (1 + returnIn(0));
    for (let yearsOn = 1; yearsOn < yearsRemaining; yearsOn++)
      balance =
        Math.max(0, balance - ownNeedIn(yearsOn)) * (1 + returnIn(yearsOn));
    const projectedBalanceAtRmdAge = balance;
    if (projectedBalanceAtRmdAge <= 0) continue; // nothing left to force an RMD at all

    // The divisor the RMD will use in the owner's first RMD year: Table II for
    // a sole-beneficiary spouse over 10 years younger then.
    const spouseNow = input.spouses.get(person.personId);
    const factor = getRmdFactor(
      person.rmdStartAge,
      spouseNow == null ? null : spouseNow + yearsRemaining,
    );
    if (factor == null || factor <= 0) continue;

    // The balance whose RMD is just this person's part of that year's withdrawal.
    const targetBalanceAtRmdAge = ownNeedIn(yearsRemaining) * factor;
    const excessToConvert = Math.max(
      0,
      projectedBalanceAtRmdAge - targetBalanceAtRmdAge,
    );
    if (excessToConvert <= 0) continue; // future RMD already at/under spending need

    const thisYearSmoothingTarget = roundToCents(
      excessToConvert / yearsRemaining,
    );
    if (thisYearSmoothingTarget <= 0) continue;

    byPerson.push({ personId: person.personId, thisYearSmoothingTarget });
    householdSmoothingTarget = roundToCents(
      householdSmoothingTarget + thisYearSmoothingTarget,
    );
  }

  if (byPerson.length === 0) return EMPTY_RESULT;
  return { byPerson, householdSmoothingTarget };
}
