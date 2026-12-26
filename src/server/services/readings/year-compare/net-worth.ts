/** The comparison's Net Worth section: each year end's net worth, from Historical's own row. */
import {
  compareMoney,
  type CompareSection,
} from "@/lib/pure/net-worth/year-compare";

/** `earlier` and `later` are the two years' rows; null for a year with no record. */
export function netWorthSection(
  years: Record<"earlier" | "later", { netWorth: number } | null>,
  notes: string[],
): CompareSection<"netWorth"> {
  return {
    title: "Net Worth",
    rows: [
      compareMoney("netWorth", "Net worth", {
        earlier: years.earlier?.netWorth ?? null,
        later: years.later?.netWorth ?? null,
      }),
    ],
    notes,
  };
}
