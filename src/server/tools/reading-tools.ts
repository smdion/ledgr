/** A reading as a tool: its query run as the signed-in person, answered with its envelope. The
 *  `page` tool offers each as one topic. */
import { READINGS } from "@/server/readings/registry";
import type { ReadingEntry } from "@/server/readings/define";
import { defineTool, type ChatTool } from "./registry";

export const toolOf = (entry: ReadingEntry): ChatTool =>
  entry.withTool(({ answers, notFor, envelope, ...spec }) =>
    defineTool({
      ...spec,
      description: `${answers} ${notFor}`,
      shape: envelope,
    }),
  );

/** The tool of the reading `key`.
 *  @internal Only tests import it (knip --production). */
export function readingTool(key: string): ChatTool {
  const entry = READINGS.find((reading) => reading.key === key);
  if (!entry) throw new Error(`no reading "${key}" in the registry`);
  return toolOf(entry);
}
