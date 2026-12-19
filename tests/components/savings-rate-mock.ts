/**
 * Answers projection.readings.getSavingsRate from a contribution summary fixture, as the
 * server builds it: the real savingsRateReadingOf at the input the surface sends, nothing saved.
 */
import {
  savingsRateReadingOf,
  type SavingsRateChoices,
} from "@/lib/pure/contributions/savings-rate-reading";
import {
  noTaxSideMoney,
  type TaxSideMoney,
} from "@/lib/pure/contributions/tax-side-money";
import { setQuery } from "./trpc-mock";

/** A card's own money by tax side, the same in every view. */
export function taxSidesOf(money: Partial<TaxSideMoney>) {
  const sides = { ...noTaxSideMoney(), ...money };
  return { projected: sides, blended: sides, ytd: sides };
}

export function savingsRateFrom(
  summary: unknown,
  { highIncomeLine = 200_000 }: { highIncomeLine?: number } = {},
) {
  // No summary yet: no reading yet either.
  if (summary == null)
    return setQuery("projection.readings.getSavingsRate", undefined);
  setQuery(
    "projection.readings.getSavingsRate",
    (input: Partial<SavingsRateChoices>) => ({
      topic: "savingsRate" as const,
      year: 2026,
      ...savingsRateReadingOf(
        {
          jointAccountTypes: [],
          unknownTypeNotes: [],
          ...(summary as object),
        } as never,
        { match: null, includePortfolio: null, highIncomeLine, bars: null },
        { viewMode: "projected", ...input },
      ),
    }),
  );
}
