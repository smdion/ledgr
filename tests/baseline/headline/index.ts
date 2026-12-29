/**
 * The headline figures of a household, by page: what the baseline saves.
 * To save another figure, add its name and its reader to its page's file.
 */
import type { Page, Read } from "./figures";
import {
  assetFigures,
  budgetFigures,
  historicalFigures,
  liabilityFigures,
  netWorthFigures,
  performanceFigures,
  portfolioFigures,
  savingsFigures,
} from "./money";
import { contributionFigures, paycheckFigures, taxFigures } from "./pay";
import {
  YEARS_PAGE,
  coastFireFigures,
  planFigures,
  projectionFigures,
  simulationFigures,
} from "./plan";
import {
  chatFigures,
  planCheckFigures,
  relocationPages,
  taxBucketFigures,
  taxOptimizationFigures,
} from "./tools";

export function headlineFigures(read: Read): Record<string, Page> {
  return {
    Paycheck: paycheckFigures(read),
    Taxes: taxFigures(read),
    Contributions: contributionFigures(read),
    Budget: budgetFigures(read),
    Savings: savingsFigures(read),
    "Net Worth": netWorthFigures(read),
    Assets: assetFigures(read),
    Liabilities: liabilityFigures(read),
    Portfolio: portfolioFigures(read),
    Performance: performanceFigures(read),
    Historical: historicalFigures(read),
    "Retirement plan": planFigures(read),
    [YEARS_PAGE]: projectionFigures(
      read("projection.computeProjection")?.result,
    ),
    Simulation: simulationFigures(read),
    "Coast FIRE": coastFireFigures(read),
    "Plan checks": planCheckFigures(read),
    ...relocationPages(read),
    "Tax optimization": taxOptimizationFigures(read),
    "Tax Buckets": taxBucketFigures(read),
    Chat: chatFigures(read),
  };
}
