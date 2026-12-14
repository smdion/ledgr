/** One reading as the registry states it, once: its key, query, card, figures and mapper; the
 *  envelope and the tool are built from them. Scripts read the registry, so nothing here reaches
 *  a router, service or the database except as types. */
import type { z } from "zod/v4";
import type { RunState } from "@/lib/pure/readings/reading-state";
import type {
  AppCaller,
  QueryInput,
  QueryOutput,
  QueryPath,
} from "@/server/tools/registry";
import {
  envelopeOf,
  type Envelope,
  type EnvelopeParts,
  type FigureBuilder,
  type FigureSpec,
} from "./envelope";

/** A page and a card on it, as PAGE_CONTENTS names them. */
export type ShownOn = { page: string; card: string };

/** How the chat calls a reading: the tool's name, when to call it and when not, its input. */
type ToolPart<P extends QueryPath, I extends z.ZodObject> = {
  name: string;
  /** When to call it, as a sentence. */
  answers: string;
  /** When not to, as a sentence naming the tool to call instead. */
  notFor: string;
  input: I;
  /** The model's input as the query's; may read a saved setting through the caller. */
  args: (
    input: z.output<I>,
    caller: AppCaller,
  ) => QueryInput<P> | Promise<QueryInput<P>>;
};

/** What a generated tool is built from: the tool part, the query and the envelope. */
export type ReadingToolSpec<
  P extends QueryPath,
  I extends z.ZodObject,
> = ToolPart<P, I> & {
  procedure: P;
  envelope: (output: QueryOutput<P>) => Envelope;
};

/** A registry entry, its query's types closed over. */
export type ReadingEntry = {
  key: string;
  procedure: QueryPath;
  shownOn: ShownOn;
  figures: Readonly<Record<string, FigureSpec>>;
  tool: { name: string; answers: string; notFor: string };
  /** Hands the entry's typed tool spec to `build`, the tools layer's tool maker. */
  withTool<T>(
    build: <P extends QueryPath, I extends z.ZodObject>(
      spec: ReadingToolSpec<P, I>,
    ) => T,
  ): T;
};

/** One reading. `read` gives the request's instant and the Simulation run its figures come
 *  from; `envelope` maps the reading onto its declared `figures`. */
export function defineReading<
  P extends QueryPath,
  I extends z.ZodObject,
  Name extends string,
>(spec: {
  key: string;
  procedure: P;
  shownOn: ShownOn;
  figures: Record<Name, FigureSpec>;
  tool: ToolPart<P, I>;
  read: (reading: QueryOutput<P>) => { now?: Date; run?: RunState };
  envelope: (reading: QueryOutput<P>, f: FigureBuilder<Name>) => EnvelopeParts;
}): ReadingEntry {
  const { key, procedure, shownOn, figures, tool, read } = spec;
  const envelope = (reading: QueryOutput<P>) =>
    envelopeOf(key, figures, { shownOn, ...read(reading) }, (f) =>
      spec.envelope(reading, f),
    );
  return {
    key,
    procedure,
    shownOn,
    figures,
    tool: { name: tool.name, answers: tool.answers, notFor: tool.notFor },
    withTool: (build) => build({ ...tool, procedure, envelope }),
  };
}
