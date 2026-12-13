/**
 * Answers projection.readings.getSavingsRate from a contribution summary fixture, as the
 * server builds it: the real savingsRateReadingOf at the input the surface sends, nothing saved.
 */
import {
  savingsRateReadingOf,
  type SavingsRateChoices,
} from "@/lib/pure/contributions/savings-rate-reading";
import { setQuery } from "./trpc-mock";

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
