/** The chat's tools: query the data, read a page's answer, try a change to the plan, and explain
 *  how Ledgr works. All of them only read. */
import { explainLedgrTool } from "./explain-ledgr";
import { pageTool } from "./page";
import { queryTool } from "./query";
import { createToolRegistry } from "./registry";
import { planTool } from "./try-plan";

export const chatTools = createToolRegistry([
  queryTool,
  pageTool,
  planTool,
  explainLedgrTool,
]);
