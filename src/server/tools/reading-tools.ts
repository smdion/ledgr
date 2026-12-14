/** The chat's tools generated from the readings registry: one per reading, named and described by
 *  its entry, sending the reading's envelope. */
import { READINGS } from "@/server/readings/registry";
import type { ReadingEntry } from "@/server/readings/define";
import { ENVELOPE_GUIDE } from "./figures";
import { defineTool, type ChatTool } from "./registry";

/** A reading's tool: when to call it and when not, its card, then how to read an envelope. */
export const toolOf = ({ shownOn, ...entry }: ReadingEntry): ChatTool =>
  entry.withTool(({ answers, notFor, envelope, ...spec }) =>
    defineTool({
      ...spec,
      description: `${answers} ${notFor} The ${shownOn.page} page's ${shownOn.card} card shows it. ${ENVELOPE_GUIDE}`,
      shape: envelope,
    }),
  );

export const readingTools: readonly ChatTool[] = READINGS.map(toolOf);

/** The tool generated for the reading `key`.
 *  @internal Only tests import it (knip --production). */
export function readingTool(key: string): ChatTool {
  const found = READINGS.findIndex((entry) => entry.key === key);
  const tool = readingTools[found];
  if (!tool) throw new Error(`no reading "${key}" in the registry`);
  return tool;
}
