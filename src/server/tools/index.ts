/** The chat's tool registry: every tool the chat can call. */
import { budget, netWorthHistory, paycheck } from "./household-tools";
import { createToolRegistry } from "./registry";
import { coastFire, projectRetirement } from "./retirement-tools";

export const chatTools = createToolRegistry([
  projectRetirement,
  netWorthHistory,
  paycheck,
  budget,
  coastFire,
]);
