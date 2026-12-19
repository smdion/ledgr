/** The Financial Checkup's savings rate bars (green at or above the first, yellow at or above
 *  the second) and the light they give a rate. */
import { meetsRateTarget } from "@/lib/pure/advice/milestones/milestones.shared";

/** The bars until the household saves its own. */
const DEFAULT_SAVINGS_RATE_BARS = [0.25, 0.15] as const;

const isRateBars = (v: unknown): v is (number | null)[] =>
  Array.isArray(v) &&
  v.length >= 2 &&
  v.every((bar) => bar === null || typeof bar === "number");

/** The stored bars, as JSON text or a list: each a rate, or null for the default's bar.
 *  Anything else reads as the default bars. */
export function savingsRateBarsOf(stored: unknown): [number, number] {
  let value = stored;
  if (typeof stored === "string") {
    value = null;
    try {
      value = JSON.parse(stored);
    } catch {
      // not JSON: the default bars
    }
  }
  const [green, yellow] = isRateBars(value) ? value : [];
  return [
    green ?? DEFAULT_SAVINGS_RATE_BARS[0],
    yellow ?? DEFAULT_SAVINGS_RATE_BARS[1],
  ];
}

export function savingsRateLevel(
  rate: number,
  [green, yellow]: [number, number],
) {
  if (meetsRateTarget(rate, green)) return "green" as const;
  return meetsRateTarget(rate, yellow) ? ("yellow" as const) : ("red" as const);
}
