/** The chat's tools: each one query of the app router, run through the person's
 *  own caller so the page's checks apply, or a read of the generated docs.
 *  Shaping only, no maths. */
import { z } from "zod/v4";
import {
  TRPCError,
  type AnyProcedure,
  type AnyQueryProcedure,
  type TRPCRouterRecord,
  type inferProcedureInput,
  type inferProcedureOutput,
} from "@trpc/server";
import { userMessageFor } from "@/lib/budget-api/errors";
import { log } from "@/lib/logger";
import { createCallerFactory, type Context } from "@/server/trpc";
import { appRouter } from "@/server/routers";
import {
  gated,
  questionFigures,
  type QuestionFigures,
} from "@/server/chat/gate";
import { maskNumbers } from "./privacy";

type AppRecord = (typeof appRouter)["_def"]["record"];

/** Every query's dotted path in the app router, e.g. "netWorth.listHistory". */
export type QueryPath<R = AppRecord, Prefix extends string = ""> = {
  [K in keyof R & string]: R[K] extends AnyQueryProcedure
    ? `${Prefix}${K}`
    : R[K] extends AnyProcedure
      ? never
      : R[K] extends TRPCRouterRecord
        ? QueryPath<R[K], `${Prefix}${K}.`>
        : never;
}[keyof R & string];

type ProcedureAt<
  P extends string,
  R = AppRecord,
> = P extends `${infer H}.${infer T}`
  ? H extends keyof R
    ? ProcedureAt<T, R[H]>
    : never
  : P extends keyof R
    ? R[P]
    : never;

export type QueryInput<P extends QueryPath> = inferProcedureInput<
  ProcedureAt<P>
>;
export type QueryOutput<P extends QueryPath> = inferProcedureOutput<
  ProcedureAt<P>
>;

const createAppCaller = createCallerFactory(appRouter);
export type AppCaller = ReturnType<typeof createAppCaller>;

/** One tool as the registry keeps it: what the model sees, the procedure it
 *  calls (null for one that reads only the generated docs), and `run`. */
export type ChatTool = {
  name: string;
  description: string;
  input: z.ZodObject;
  procedure: string | null;
  /** Calls one question can make of this tool, outside the tool-call limit; absent: it counts
   *  against that limit only. */
  perQuestionCap?: number;
  run: (caller: AppCaller, input: unknown) => Promise<unknown>;
};

/** A tool over one query. `args` maps the model's plain input onto the
 *  query's (no What-If fields), reading any saved setting the page passes
 *  through the same caller; `shape` trims what the model is sent. */
export function defineTool<P extends QueryPath, I extends z.ZodObject>(spec: {
  name: string;
  description: string;
  input: I;
  procedure: P;
  args: (
    input: z.output<I>,
    caller: AppCaller,
  ) => QueryInput<P> | Promise<QueryInput<P>>;
  shape: (output: QueryOutput<P>, query: QueryInput<P>) => unknown;
  perQuestionCap?: number;
}): ChatTool {
  const { name, description, input, procedure, args, shape } = spec;
  return {
    name,
    description,
    input,
    procedure,
    ...(spec.perQuestionCap !== undefined && {
      perQuestionCap: spec.perQuestionCap,
    }),
    run: async (caller, raw) => {
      const query = await args(input.parse(raw), caller);
      const call = procedureOf(caller, procedure);
      return shape(await call(query), query);
    },
  };
}

/** The caller's function at a dotted path (tRPC's caller is a proxy). */
function procedureOf<P extends QueryPath>(
  caller: AppCaller,
  path: P,
): (input: unknown) => Promise<QueryOutput<P>> {
  let node: unknown = caller;
  for (const key of path.split(".")) node = Reflect.get(Object(node), key);
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the proxy at a QueryPath is that query's caller
  return node as (input: unknown) => Promise<QueryOutput<P>>;
}

export type ToolDefinition = {
  name: string;
  description: string;
  input_schema: Record<string, unknown>;
};

/** One tool call the model asked for. */
export type ToolCall = { name: string; input: unknown };

export type ToolOutcome =
  | { ok: true; content: unknown }
  | { ok: false; code: TRPCError["code"]; error: string };

const TOOL_NAME = /^[a-z][a-z0-9_]{0,63}$/;

function isQuery(path: string): boolean {
  const procedures: Record<string, unknown> = appRouter._def.procedures;
  const found = procedures[path];
  if (typeof found !== "function" || !("_def" in found)) return false;
  const def: unknown = found._def;
  return typeof def === "object" && def !== null && "type" in def
    ? def.type === "query"
    : false;
}

function refused(code: TRPCError["code"], error: string): ToolOutcome {
  return { ok: false, code, error };
}

/** A failed tool call's outcome: its code, and only text Ledgr wrote. */
function failure(tool: string, error: unknown): ToolOutcome {
  if (error instanceof TRPCError)
    return refused(error.code, userMessageFor(error) ?? error.code);
  log("error", "tool_shape_failed", { tool });
  return refused("INTERNAL_SERVER_ERROR", "INTERNAL_SERVER_ERROR");
}

/** An outcome as it may leave: its content through the gate, its error text masked. */
function shared(outcome: ToolOutcome, table: QuestionFigures): ToolOutcome {
  if (outcome.ok) return { ok: true, content: gated(outcome.content, table) };
  return { ...outcome, error: maskNumbers(outcome.error) };
}

/**
 * The registry over a set of tools. Refuses at load a malformed or duplicate
 * name, or a procedure that is not a query.
 */
export function createToolRegistry(tools: readonly ChatTool[]) {
  const byName = new Map<string, ChatTool>();
  for (const tool of tools) {
    if (!TOOL_NAME.test(tool.name))
      throw new Error(`tool name "${tool.name}" must match ${TOOL_NAME}`);
    if (byName.has(tool.name))
      throw new Error(`duplicate tool name "${tool.name}"`);
    if (tool.procedure !== null && !isQuery(tool.procedure))
      throw new Error(`"${tool.procedure}" is not a query`);
    byName.set(tool.name, tool);
  }

  const definitions: ToolDefinition[] = tools.map((tool) => {
    const { $schema: _dialect, ...schema } = z.toJSONSchema(tool.input, {
      io: "input",
    });
    return {
      name: tool.name,
      description: tool.description,
      input_schema: schema,
    };
  });

  /** One turn's calls as the request's person (`internal` off: each spends their rate limit),
   *  each outcome gated into the question's `table` in call order; a failed call never stops
   *  the others. A call outside a question numbers from f1. */
  async function run(
    ctx: Context,
    calls: readonly ToolCall[],
    table: QuestionFigures = questionFigures(),
  ): Promise<ToolOutcome[]> {
    const caller = createAppCaller({ ...ctx, internal: false });
    const outcomes = await Promise.all(
      calls.map(async (call) => {
        const [result] = await Promise.allSettled([runCall(caller, call)]);
        return result.status === "fulfilled"
          ? result.value
          : failure(call.name, result.reason);
      }),
    );
    return outcomes.map((outcome) => shared(outcome, table));
  }

  async function runCall(
    caller: AppCaller,
    { name, input }: ToolCall,
  ): Promise<ToolOutcome> {
    const tool = byName.get(name);
    if (!tool) return refused("NOT_FOUND", `Unknown tool "${name}".`);
    const parsed = tool.input.safeParse(input);
    if (!parsed.success)
      return refused("BAD_REQUEST", z.prettifyError(parsed.error));
    return { ok: true, content: await tool.run(caller, parsed.data) };
  }

  /** The tool's own per-question limit, if it has one. */
  const capOf = (name: string) => byName.get(name)?.perQuestionCap;

  return { definitions, run, capOf };
}
