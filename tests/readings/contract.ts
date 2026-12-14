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
import type { RunState } from "@/lib/pure/readings/reading-state";
import {
  FIGURE_TOKEN,
  type Basis,
  type Envelope,
  type Figure,
} from "@/server/readings/envelope";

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

/** A plan year as a tool sends it: the year and every person's age. */
const written = ({ year, ages }: PlanYear) => ({ year, ages });

/** A reading as its service serves it: with its run state and the request's instant. */
export const served = <R extends object>(
  reading: R,
  run: RunState = { status: "notRun" },
) => ({ ...reading, run, readAt: "2026-12-13T12:00:00.000Z" });

const LEAD_BASIS: Record<string, Basis | undefined> = {
  simulated: "simulation",
  baseline: "fixedReturns",
};

/** The envelope's page sentence with each cited year written with every person's age. */
function renderedSentence({ pageSays, figures }: Envelope): string | null {
  if (!pageSays) return null;
  const byId = new Map<string, Figure>(figures.map((f) => [f.id, f]));
  return pageSays.template.replace(FIGURE_TOKEN, (_, id: string) => {
    const figure = byId.get(id);
    const ages = figure?.ages?.map((a) => `${a.person.untrusted} ${a.age}`);
    return ages?.length
      ? `${figure?.display} (${ages.join(", ")})`
      : String(figure?.display);
  });
}

/** Each part of the reading the envelope doesn't carry: the leading answer's basis, and the
 *  page's sentence (its verdict and when, each year with every age). */
export function envelopeBreaks(reading: Reading, envelope: Envelope): string[] {
  const lead = envelope.answers.find((a) => a.leads)?.basis;
  const sentence = renderedSentence(envelope);
  return [
    ...(lead === LEAD_BASIS[reading.leads]
      ? []
      : [`leads: the reading says ${reading.leads}, the envelope ${lead}`]),
    ...(sentence === (reading.sentence || null)
      ? []
      : [
          `pageSays: the reading says ${reading.sentence}, the envelope ${sentence}`,
        ]),
  ];
}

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
