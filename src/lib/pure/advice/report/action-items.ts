/** Advisor report action items, from structured engine and simulation fields only, never
 *  by matching `warnings[]` text; the run's worded notes pass through verbatim as
 *  disclosures. */
import type { EngineDecumulationYear } from "@/lib/pure/engine/types/index";
import type { MonteCarloResult } from "@/lib/pure/simulation/monte-carlo.types";
import { SIMULATION_CONFIDENCE_THRESHOLD } from "@/lib/config/simulation-bar";
import { formatPercent } from "@/lib/utils/format";

interface ActionItem {
  title: string;
  detail: string;
}

export interface ActionItemsSection {
  items: ActionItem[];
  /** The run's notes as worded, passed through verbatim — NOT
   *  parsed into recommendations above. Disclosure only. */
  disclosures: string[];
}

export function buildActionItems(
  projectionResult: { warnings: readonly string[] },
  mcResult: MonteCarloResult,
  decumulationYears: EngineDecumulationYear[],
): ActionItemsSection {
  const items: ActionItem[] = [];

  if (mcResult.successRate < SIMULATION_CONFIDENCE_THRESHOLD) {
    items.push({
      title: "Improve your projection's success rate",
      detail: `Your simulation succeeds in less than ${formatPercent(SIMULATION_CONFIDENCE_THRESHOLD, 0)} of tested market conditions. Consider increasing your savings rate, lowering your Retirement budget, delaying retirement, or reviewing your investment allocation.`,
    });
  }

  // Under a dollar is rounding.
  const penaltyYears = decumulationYears.filter(
    (y) => y.penaltyCost !== undefined && y.penaltyCost >= 1,
  );
  if (penaltyYears.length > 0) {
    items.push({
      title: "Build more penalty-free money before retirement",
      detail: `In ${penaltyYears.length} year${penaltyYears.length !== 1 ? "s" : ""}, this projection pays an early-withdrawal penalty because open money runs out. Taxable brokerage savings or Roth IRA contributions made before you retire would avoid it.`,
    });
  }

  const rmdShortfallYears = decumulationYears.filter(
    (y) => y.rmdShortfallAmount > 0,
  );
  if (rmdShortfallYears.length > 0) {
    items.push({
      title: "Review Required Minimum Distribution capacity",
      detail: `In ${rmdShortfallYears.length} year${rmdShortfallYears.length !== 1 ? "s" : ""}, this projection's Traditional accounts couldn't fully cover a required distribution — this can trigger a 25% excise tax on the shortfall. Consider Roth conversions in earlier years to reduce future Traditional balances.`,
    });
  }

  const acaLostYears = decumulationYears.filter((y) => y.acaStatus === "lost");
  if (acaLostYears.length > 0) {
    items.push({
      title: "Review income timing around your ACA subsidy cliff",
      detail: `Your ACA premium subsidy is projected to be lost in ${acaLostYears.length} year${acaLostYears.length !== 1 ? "s" : ""}. Adjusting withdrawal timing, Roth conversion amounts, or capital-gains realization in those years could help preserve it.`,
    });
  }

  return { items, disclosures: [...projectionResult.warnings] };
}
