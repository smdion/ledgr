/** The chat's tool registry: every tool the chat can call. The readings registry's tools come
 *  first; the rest are hand-written until each moves into the registry. */
import { assetMix } from "./asset-mix-tool";
import { explainLedgrTool } from "./explain-ledgr";
import { projectRetirement } from "./project-retirement-tool";
import { readingTools } from "./reading-tools";
import { createToolRegistry } from "./registry";

export const chatTools = createToolRegistry([
  ...readingTools,
  projectRetirement,
  assetMix,
  // Tools that read no reading (procedure null) sit here, after the generated ones.
  explainLedgrTool,
]);
