/** The chat's tool registry: every tool the chat can call. The readings registry's tools come
 *  first, then explain_ledgr, the one hand-written tool, which reads the docs and no query. */
import { explainLedgrTool } from "./explain-ledgr";
import { readingTools } from "./reading-tools";
import { createToolRegistry } from "./registry";

export const chatTools = createToolRegistry([
  ...readingTools,
  // Tools that read no reading (procedure null) sit here, after the generated ones.
  explainLedgrTool,
]);
