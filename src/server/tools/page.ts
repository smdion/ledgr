/** The chat's `page` tool: a page's own answer, by topic, from the readings registry. */
import { z } from "zod/v4";
import type { Dollars } from "@/lib/pure/readings/reading-state";
import { formatDate } from "@/lib/utils/format";
import {
  isEnvelope,
  type Envelope,
  type Figure,
} from "@/server/readings/envelope";
import { READINGS } from "@/server/readings/registry";
import { typedForModel } from "./privacy";
import { toolOf } from "./reading-tools";
import type { ChatTool } from "./registry";

const topics = new Map(
  READINGS.map((entry) => [entry.tool.name, { entry, tool: toolOf(entry) }]),
);

/** The page and card a topic's answer is shown on. */
export function cardOf(topic: string): string {
  const shownOn = topics.get(topic)?.entry.shownOn;
  return shownOn ? `the ${shownOn.page} page's ${shownOn.card} card` : topic;
}

/** A topic's options as the model reads them; empty for one with none. */
function optionsOf(input: z.ZodObject): string {
  const { properties, required } = z.toJSONSchema(input, { io: "input" });
  if (!properties || Object.keys(properties).length === 0) return "";
  const listed = Object.entries(properties).map(
    ([key, schema]) =>
      `${key}${required?.includes(key) ? " (required)" : ""}: ${JSON.stringify(schema)}`,
  );
  return ` options: { ${listed.join("; ")} }`;
}

function dollarsOf(dollars: NonNullable<Dollars>): string {
  if ("today" in dollars) return "in today's dollars";
  if ("yearOf" in dollars) return `in ${dollars.yearOf} dollars`;
  return `as recorded on ${formatDate(dollars.recordedOn, "medium")}`;
}

/** A figure in words: the page's own string, with its period and its dollars. */
const inFull = ({ display, period, dollars, namesDollarYear }: Figure) =>
  [display, period, dollars && !namesDollarYear && dollarsOf(dollars)]
    .filter(Boolean)
    .join(" ");

/** An envelope as plain facts: each figure's words, and what each kind of figure means once. */
function plain(envelope: Envelope) {
  const means: Record<string, string> = {};
  const byId = new Map(
    envelope.figures.map((figure) => {
      means[figure.label] = figure.means;
      return [
        figure.id,
        {
          label: figure.label,
          is: inFull(figure),
          ...(figure.of && { of: figure.of.map((o) => o.name) }),
          ...(figure.row !== undefined && { row: figure.row }),
          ...(figure.scope &&
            figure.scope !== envelope.scope && { scope: figure.scope }),
        },
      ];
    }),
  );
  const answered = new Set(envelope.answers.flatMap((a) => a.figures));
  return typedForModel({
    ...(envelope.scope && { covers: envelope.scope }),
    ...(envelope.pageSays && { pageSays: envelope.pageSays.text }),
    answers: envelope.answers.map((answer) => ({
      basis: answer.basis,
      thePagesOwnAnswer: answer.leads,
      ...(answer.verdict && { verdict: answer.verdict }),
      figures: answer.figures.flatMap((id) => byId.get(id) ?? []),
    })),
    // Such as when the Simulation last ran, and each person's age in a year named above.
    also: envelope.figures.flatMap(({ id }) =>
      answered.has(id) ? [] : (byId.get(id) ?? []),
    ),
    means,
    missing: envelope.missing,
    notes: envelope.notes,
    leavesOut: envelope.leavesOut,
  });
}

export const pageInput = z.strictObject({
  topic: z.enum([...topics.keys()]),
  options: z
    .record(z.string(), z.unknown())
    .optional()
    .describe("The topic's options, where it has any."),
});

export const pageTool: ChatTool = {
  name: "page",
  description: `Ledgr's own answer, as one of its pages shows it. Use it, not SQL, for anything Ledgr works out: tax, take-home pay, contribution limits, the savings rate, net worth, whether the plan lasts and its odds. Topics:\n${[
    ...topics,
  ]
    .map(
      ([name, { tool }]) =>
        `- ${name}: ${tool.description.replace(/^Call this (for|to) /, "")}${optionsOf(tool.input)}`,
    )
    .join("\n")}`,
  input: pageInput,
  procedure: null,
  run: async (caller, raw) => {
    const { topic, options } = pageInput.parse(raw);
    const tool = topics.get(topic)?.tool;
    if (!tool) return { error: "No such topic." };
    const asked = tool.input.safeParse(options ?? {});
    if (!asked.success) return { error: z.prettifyError(asked.error) };
    const envelope = await tool.run(caller, asked.data);
    if (!isEnvelope(envelope)) throw new Error(`${topic} sent no envelope`);
    return { shownOn: cardOf(topic), says: plain(envelope) };
  },
};
