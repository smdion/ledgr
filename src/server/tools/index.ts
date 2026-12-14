/** The chat's tool registry: every tool the chat can call. The readings registry's tools come
 *  first; the rest are hand-written until each moves into the registry. */
import { assetMix } from "./asset-mix-tool";
import { budget } from "./budget-tool";
import { explainCalculationTool } from "./explain-calculation";
import { netWorthHistory } from "./net-worth-tool";
import { paycheck } from "./paycheck-tool";
import { emergencyFund } from "./emergency-fund-tool";
import { projectRetirement } from "./project-retirement-tool";
import { readingTools } from "./reading-tools";
import { createToolRegistry } from "./registry";
import { savingsRate } from "./savings-rate-tool";
import { merchantSpending } from "./spending-tool";
import { retirementWithdrawal } from "./withdrawal-tool";
import { yearDetail } from "./year-tool";

export const chatTools = createToolRegistry([
  ...readingTools,
  projectRetirement,
  retirementWithdrawal,
  netWorthHistory,
  paycheck,
  budget,
  yearDetail,
  savingsRate,
  merchantSpending,
  assetMix,
  emergencyFund,
  // Tools that read no reading (procedure null) sit here, after the generated ones.
  explainCalculationTool,
]);
