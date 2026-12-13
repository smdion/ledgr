/**
 * The contract each reading's chat tool meets. `tests/readings/<topic>.test.ts`
 * builds the reading from a fixture plan whose answers disagree (Baseline
 * against the Simulation), runs the tool over it, and expects no break: the
 * tool may wrap a value (a figure, untrusted text), never drop or recompute
 * which answer leads, the verdict, when, or the page's sentence.
 */
import { isDeepStrictEqual } from "node:util";
import type { ChatTool } from "@/server/tools/registry";
import type { PlanYear } from "@/lib/utils/plan-year";

/** A reading's lead, and its verdict, when and sentence where it has them (a year reading has
 *  no verdict, and a sentence only before a Simulation run). */
type Reading = {
  leads: string;
  verdict?: string | { kind: string };
  when?: "today" | PlanYear | null;
  /** The plan's first year: what a "today" answer is stated with. */
  today?: PlanYear | null;
  sentence: string | null;
};

/** A plan year as a tool sends it: the year, every person's age, and as the pages write it. */
const written = ({ year, ages, label }: PlanYear) => ({
  year,
  ages,
  written: label,
});

/** What the tool sends when `procedure` answers `reading`, asked with `input`. */
export async function shapedBy(
  tool: ChatTool,
  reading: unknown,
  input: unknown = {},
): Promise<unknown> {
  let caller: unknown = async () => reading;
  for (const key of String(tool.procedure).split(".").reverse())
    caller = { [key]: caller };
  return tool.run(caller as Parameters<ChatTool["run"]>[0], input);
}

/** A value without its `figure()` or `untrusted()` wrapping, at any depth. */
function plain(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(plain);
  if (typeof value !== "object" || value === null) return value;
  if ("untrusted" in value) return plain(value.untrusted);
  if ("means" in value && "value" in value) return plain(value.value);
  return Object.fromEntries(
    Object.entries(value).map(([key, v]) => [key, plain(v)]),
  );
}

/** Each wanted field the tool's answer doesn't carry as it stands. For a reading of several
 *  figures with no lead, this is the whole contract. */
export function carriedBreaks(
  wanted: Record<string, unknown>,
  shaped: unknown,
): string[] {
  const sent = plain(shaped) as Record<string, unknown>;
  return Object.entries(wanted).flatMap(([field, value]) =>
    isDeepStrictEqual(sent[field] ?? null, value)
      ? []
      : [
          `${field}: the reading says ${JSON.stringify(value)}, the tool ${JSON.stringify(sent[field] ?? null)}`,
        ],
  );
}

/** Each field of the reading the tool's answer doesn't carry as it stands. */
export function contractBreaks(reading: Reading, shaped: unknown): string[] {
  const { when } = reading;
  const { verdict } = reading;
  const wanted = {
    leads: reading.leads,
    ...(verdict !== undefined && {
      verdict: typeof verdict === "string" ? verdict : verdict.kind,
    }),
    when:
      when === "today"
        ? { stops: "today", ...(reading.today && written(reading.today)) }
        : when
          ? written(when)
          : null,
    pageSays: reading.sentence,
  };
  return carriedBreaks(wanted, shaped);
}
