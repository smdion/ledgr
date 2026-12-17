import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { yearOneRate } from "@/lib/pure/retirement/strategy-spending";

/** The anchor rate: yearOneRate for a strategy whose year 1 sets one (`yearOne:
 *  "budget_anchor"`), else null; `strategy` is the stored key, read as the strategy it runs as. */
export function strategyAnchorRate(
  strategy: string | undefined,
  years: Parameters<typeof yearOneRate>[0],
): number | null {
  const { yearOne } = runningStrategyConfig(strategy ?? "").spendingRule;
  return yearOne === "budget_anchor" ? yearOneRate(years) : null;
}
