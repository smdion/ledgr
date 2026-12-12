/** The chat's tool registry: every tool the chat can call. */
import { budget, netWorthHistory, paycheck } from "./household-tools";
import { coastFire } from "./coast-fire-tool";
import { createToolRegistry } from "./registry";
import { projectRetirement } from "./retirement-tools";
import { retirementSimulation } from "./simulation-tool";

export const chatTools = createToolRegistry([
  retirementSimulation,
  projectRetirement,
  netWorthHistory,
  paycheck,
  budget,
  coastFire,
]);
