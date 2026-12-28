/**
 * Every reading the chat reads through the registry, one file per entry in entries/. The chat's
 * tools (tools/reading-tools.ts), check:readings and docs/FIGURES.md are built from this list.
 * The UI never imports it (check:layers, "ui-never-imports-server").
 */
import type { ReadingEntry } from "./define";
import { assetMix } from "./entries/asset-mix";
import { budget } from "./entries/budget";
import { coastFire } from "./entries/coast-fire";
import { emergencyFund } from "./entries/emergency-fund";
import { expensesComparison } from "./entries/expenses-comparison";
import { merchantSpending } from "./entries/merchant-spending";
import { nestEgg } from "./entries/nest-egg";
import { netWorthHistory } from "./entries/net-worth";
import { paycheck } from "./entries/paycheck";
import { performance } from "./entries/performance";
import { planSettings } from "./entries/plan-settings";
import { portfolio } from "./entries/portfolio";
import { planVerdict } from "./entries/plan-verdict";
import { savingsRate } from "./entries/savings-rate";
import { stressTest } from "./entries/stress-test";
import { projectionHealth } from "./entries/projection-health";
import { strategyComparison } from "./entries/strategy-comparison";
import { taxBuckets } from "./entries/tax-buckets";
import { taxBucketsAtRetirement } from "./entries/tax-buckets-at-retirement";
import { withdrawal } from "./entries/withdrawal";
import { year } from "./entries/year";
import { yearCompare } from "./entries/year-compare";
import { yearCompareSpending } from "./entries/year-compare-spending";

export const READINGS: readonly ReadingEntry[] = [
  planVerdict,
  coastFire,
  nestEgg,
  planSettings,
  withdrawal,
  year,
  savingsRate,
  paycheck,
  emergencyFund,
  netWorthHistory,
  yearCompare,
  yearCompareSpending,
  budget,
  merchantSpending,
  expensesComparison,
  assetMix,
  performance,
  portfolio,
  taxBuckets,
  taxBucketsAtRetirement,
  stressTest,
  projectionHealth,
  strategyComparison,
];
