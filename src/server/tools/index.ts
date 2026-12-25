/** The chat's tool registry: every tool the chat can call. The readings registry's tools come
 *  first, then the hand-written ones: explain_ledgr, which reads the docs and no query, and
 *  what_if, a reading no page card shows. */
import { explainLedgrTool } from "./explain-ledgr";
import { readingTools } from "./reading-tools";
import { createToolRegistry } from "./registry";
import { whatIfTool } from "./what-if";

export const chatTools = createToolRegistry([
  ...readingTools,
  // Hand-written tools sit here, after the generated ones.
  explainLedgrTool,
  whatIfTool,
]);
