// The raises' words, apart from retirement-projection.ts: Recommendations words the spending
// raise without loading the Projection's labels.
import { formatPercent } from "@/lib/utils/percent";

/** The plan's two growth rates by name. Inflation grows prices, tax brackets and Social
 *  Security; the spending raise grows the Retirement budget, and a raise strategy's retirement
 *  spending, in dollars in place of inflation; in the Simulation it moves with each year's draw. */
export const RAISE_WORDS = {
  salary: "Salary raise",
  spending: "Spending raise",
  followInflation: "Follow inflation",
  followsInflation: "follows inflation",
  inPlaceOfInflation: "(in place of inflation)",
  movesWithInflation: "moves with inflation",
} as const;

/** The spending raise in words, "2.5% a year (in place of inflation)", or "Follow inflation" when none is
 *  set. With the Simulation's inflation spread, it names the spread it moves with. An edit
 *  field asks for `asSaved`: the second decimal shows when it isn't 0. Rates are fractions. */
export function spendingRaiseText(
  raise: number | null,
  options: { simulationSpread?: number; asSaved?: true } = {},
): string {
  if (raise == null) return RAISE_WORDS.followInflation;
  const { simulationSpread, asSaved } = options;
  const percent = asSaved
    ? formatPercent(raise, 2).replace(/0%$/, "%")
    : formatPercent(raise, 1);
  const rate = `${percent} a year`;
  return simulationSpread == null
    ? `${rate} ${RAISE_WORDS.inPlaceOfInflation}`
    : `${rate} ± ${formatPercent(simulationSpread, 1)}, ${RAISE_WORDS.movesWithInflation}`;
}
