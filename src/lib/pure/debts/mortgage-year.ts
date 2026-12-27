/** One calendar year of the household's mortgages: the interest their schedules charge, and
 *  whether the year's balance is a live one. */
import { calculateMortgage } from "./mortgage";
import {
  buildMortgageInputs,
  type computeMortgageBalance,
} from "./mortgage-balance";
import { roundToCents, sumBy } from "@/lib/utils/math";

type BalanceInputs = Parameters<typeof computeMortgageBalance>;

/** `year`'s mortgages as its year-end balance reads them: at Dec 31, or at `asOf` for the
 *  year in progress (`inProgress`). `interest` counts the loans that balance counts. It is null
 *  before the first one's first payment year, and stops at `asOf` in the year in progress. */
export function mortgageYear(
  mortgageLoans: BalanceInputs[0],
  extraPayments: BalanceInputs[1],
  { year, inProgress, asOf }: { year: number; inProgress: boolean; asOf: Date },
): { interest: number | null; liveBalance: boolean } {
  const { loanInputs, extras } = buildMortgageInputs(
    mortgageLoans,
    extraPayments,
  );
  const { loans, historicalLoans } = calculateMortgage({
    loans: loanInputs,
    extraPayments: extras,
    whatIfScenarios: [],
    asOfDate: inProgress ? asOf : new Date(year, 11, 31),
    currentDate: asOf,
  });
  const payments = [
    ...loans,
    // One with no end date is in no balance (`owedMortgageBalance`).
    ...historicalLoans.filter((l) => l.paidOffDate !== undefined),
  ].flatMap((l) => l.amortizationSchedule);
  const began = payments.some((p) => p.date.getUTCFullYear() <= year);
  return {
    interest: began
      ? roundToCents(
          sumBy(
            payments.filter(
              (p) =>
                p.date.getUTCFullYear() === year &&
                (!inProgress || p.date <= asOf),
            ),
            (p) => p.interest,
          ),
        )
      : null,
    liveBalance: loans.some((l) => l.apiBalance !== undefined),
  };
}
