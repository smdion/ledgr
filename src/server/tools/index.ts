/** The chat's tool registry: every tool the chat can call. */
import { assetMix } from "./asset-mix-tool";
import { explainCalculationTool } from "./explain-calculation";
import { budget, netWorthHistory, paycheck } from "./household-tools";
import { coastFire } from "./coast-fire-tool";
import { emergencyFund } from "./emergency-fund-tool";
import { createToolRegistry } from "./registry";
import { projectRetirement } from "./retirement-tools";
import { savingsRate } from "./savings-rate-tool";
import { merchantSpending } from "./spending-tool";
import { retirementVerdict } from "./verdict-tool";
import { retirementWithdrawal } from "./withdrawal-tool";
import { yearDetail } from "./year-tool";

export const chatTools = createToolRegistry([
  retirementVerdict,
  projectRetirement,
  retirementWithdrawal,
  netWorthHistory,
  paycheck,
  budget,
  coastFire,
  yearDetail,
  savingsRate,
  merchantSpending,
  assetMix,
  emergencyFund,
  explainCalculationTool,
]);
