/** The chat's answer to one question: the thread goes to the model with the
 *  tools, each tool call it asks for runs as the signed-in person, and at
 *  the per-question tool-call cap it answers with what it has. */
import type { ChatEffort } from "@/lib/config/chat-models";
import { log } from "@/lib/logger";
import {
  citeContext,
  questionCheck,
  type CheckOutcome,
} from "@/server/chat/answer";
import { forModel, questionFigures } from "@/server/chat/gate";
import { CHAT_INSTRUCTIONS } from "@/server/chat/instructions";
import type { Context } from "@/server/trpc";
import { GLOSSARY, householdContext, PAGE_LIST } from "./chat-prompt";
import { explainLedgrTool } from "./explain-ledgr";
import { chatTools } from "./index";
import { maskedPieces, maskNumbers } from "./privacy";
import type { ToolOutcome } from "./registry";

/** One message of the thread the browser keeps. */
export type ChatMessage = { role: "user" | "assistant"; content: string };

type ToolUseBlock = {
  type: "tool_use";
  id: string;
  name: string;
  input: unknown;
};
/** A block of the model's reply; thinking blocks go back as they came. */
export type ReplyBlock =
  { type: "text"; text: string } | ToolUseBlock | { type: string };

type ToolResultBlock = {
  type: "tool_result";
  tool_use_id: string;
  content: string;
  is_error?: boolean;
};

type ModelMessage<Block> =
  | ChatMessage
  | { role: "assistant"; content: Block[] }
  | { role: "user"; content: ToolResultBlock[] };

/** A prompt-cache breakpoint: the request up to it is cached. */
const CACHED = { type: "ephemeral" } as const;

type SystemBlock = {
  type: "text";
  text: string;
  cache_control?: typeof CACHED;
};

/** The Messages API request the chat sends; a reply's blocks go back in
 *  the model's own type. */
export type ModelRequest<Block extends ReplyBlock = ReplyBlock> = {
  model: string;
  max_tokens: number;
  /** Left out for a model with no effort setting. */
  output_config?: { effort: ChatEffort };
  /** Request-level caching: each round reads the round before it. */
  cache_control: typeof CACHED;
  system: SystemBlock[];
  tools: typeof chatTools.definitions;
  tool_choice: { type: "auto" | "none" };
  messages: ModelMessage<Block>[];
};

/** A request's token counts, as the API reports them. */
export type ModelUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

/** The model a question goes to, and what it's asked for: the same on
 *  every request of a question, so the cached prefix holds. */
export type ChatAsks = {
  id: string;
  /** Null sends no effort. */
  effort: ChatEffort | null;
  /** The model's cap on a reply's tokens, where known. */
  maxTokens: number | null;
};

/** How a reply is received while the model writes it. */
export type ReplyStream = {
  /** Each new piece of the reply's text, unmasked. */
  onText: (piece: string) => void;
  /** Stops the request. */
  signal?: AbortSignal;
};

/** The model the chat calls: one request, its reply streamed. */
export type ChatModel<Block extends ReplyBlock = ReplyBlock> = {
  create: (
    request: ModelRequest<Block>,
    stream: ReplyStream,
  ) => Promise<{
    stop_reason: string | null;
    content: Block[];
    usage?: ModelUsage;
  }>;
};

/** Room for a long reply at the higher effort levels, thinking included. */
const MAX_TOKENS = 64000;

/**
 * The system prompt. Tools, the instructions, the glossary and the pages are the
 * same bytes on every request, so the breakpoint after the pages caches them
 * together; the household's day and profiles come after it.
 */
function systemPrompt(household: {
  day: string;
  profiles: Record<string, string | null>;
}): SystemBlock[] {
  return [
    { type: "text", text: CHAT_INSTRUCTIONS },
    { type: "text", text: GLOSSARY },
    { type: "text", text: PAGE_LIST, cache_control: CACHED },
    {
      type: "text",
      text: householdContext(household.day, household.profiles),
    },
  ];
}

/** A request's token counts in the log, with no content. */
function logUsage(usage: ModelUsage | undefined): void {
  if (!usage) return;
  log("info", "chat_model_usage", {
    input: usage.input_tokens,
    output: usage.output_tokens,
    cacheRead: usage.cache_read_input_tokens ?? null,
    cacheWrite: usage.cache_creation_input_tokens ?? null,
  });
}

const CAP_REACHED =
  "This question's tool-call limit is reached. Answer with what you have, and say which part of the question you couldn't check.";

function isToolUse<B extends ReplyBlock>(block: B): block is B & ToolUseBlock {
  return block.type === "tool_use";
}

function textOf(blocks: readonly ReplyBlock[]): string {
  return blocks
    .flatMap((b) => ("text" in b ? [b.text] : []))
    .join("\n")
    .trim();
}

function resultBlock(id: string, outcome: ToolOutcome): ToolResultBlock {
  const base = { type: "tool_result" as const, tool_use_id: id };
  return outcome.ok
    ? { ...base, content: JSON.stringify(forModel(outcome.content)) }
    : { ...base, content: outcome.error, is_error: true };
}

const capReached: ToolOutcome = {
  ok: false,
  code: "TOO_MANY_REQUESTS",
  error: CAP_REACHED,
};
/** A tool's own per-question limit, reached. */
const ownCapReached = (tool: string): ToolOutcome => ({
  ok: false,
  code: "TOO_MANY_REQUESTS",
  error: `This question's ${tool} limit is reached. Use what it returned; the other tools still work.`,
});

/** The thread's last answer, masked, rendered and checked (`check` says how), or
 *  `declined` (a refusal or no text). `onText` gets text as it passes the check;
 *  `onDiscard` takes back a round that called a tool or failed the check. */
export async function answerQuestion<Block extends ReplyBlock>(input: {
  ctx: Context;
  model: ChatModel<Block>;
  asks: ChatAsks;
  toolCallCap: number;
  /** The household's calendar day and each kind's active profile name. */
  household: { day: string; profiles: Record<string, string | null> };
  thread: readonly ChatMessage[];
  onText?: (masked: string) => void;
  onDiscard?: () => void;
  signal?: AbortSignal;
}): Promise<{ answer: string; check: CheckOutcome } | { declined: true }> {
  const { ctx, model, asks, toolCallCap, household } = input;
  const messages: ModelMessage<Block>[] = [...input.thread];
  const system = systemPrompt(household);
  /** The question's figures: ids restart at f1 for each question. */
  const figures = questionFigures();
  const asked = input.thread.flatMap((m) =>
    m.role === "user" ? [m.content] : [],
  );
  /** explain_ledgr results: their numbers are general, never a figure. */
  const explained: unknown[] = [];
  const check = questionCheck(() => citeContext(figures, asked, explained));
  let calls = 0;
  const ownCalls = new Map<string, number>();
  /** Whether a call fits its cap, counting it if so. A tool with a limit of its own counts
   *  against that one, so a "why" question leaves the data calls for the data. */
  const admit = (use: ToolUseBlock) => {
    const cap = chatTools.capOf(use.name);
    if (cap === undefined) return calls++ < toolCallCap;
    const made = ownCalls.get(use.name) ?? 0;
    ownCalls.set(use.name, made + 1);
    return calls < toolCallCap && made < cap;
  };
  /** Set once a round runs no call: the next request takes none. */
  let stalled = false;
  for (;;) {
    const open = !stalled && calls < toolCallCap;
    input.signal?.throwIfAborted();
    const onText = maskedPieces(
      check.stream(
        (text) => input.onText?.(text),
        () => input.onDiscard?.(),
      ),
    );
    const reply = await model.create(
      {
        model: asks.id,
        max_tokens: Math.min(MAX_TOKENS, asks.maxTokens ?? MAX_TOKENS),
        ...(asks.effort ? { output_config: { effort: asks.effort } } : {}),
        cache_control: CACHED,
        system,
        tools: chatTools.definitions,
        tool_choice: { type: open ? "auto" : "none" },
        messages,
      },
      { onText, signal: input.signal },
    );
    logUsage(reply.usage);
    const uses = reply.content.filter(isToolUse);
    if (reply.stop_reason !== "tool_use" || !open || uses.length === 0) {
      const text = reply.stop_reason === "refusal" ? "" : textOf(reply.content);
      if (!text) return { declined: true };
      const judged = check.judge(
        maskNumbers(text),
        reply.stop_reason === "max_tokens",
      );
      if ("answer" in judged)
        return { answer: judged.answer, check: judged.outcome };
      input.onDiscard?.();
      messages.push(
        { role: "assistant", content: reply.content },
        { role: "user", content: judged.retry },
      );
      continue;
    }
    input.onDiscard?.();
    // A round runs a call, which a cap counts, or ends the calls.
    const admitted = uses.map(admit);
    const allowed = uses.filter((_, i) => admitted[i]);
    stalled = allowed.length === 0;
    const refusal = (use: ToolUseBlock) =>
      chatTools.capOf(use.name) !== undefined && calls < toolCallCap
        ? ownCapReached(use.name)
        : capReached;
    const outcomes = await chatTools.run(ctx, allowed, figures);
    for (const [i, outcome] of outcomes.entries())
      if (outcome.ok && allowed[i]?.name === explainLedgrTool.name)
        explained.push(outcome.content);
    let next = 0;
    messages.push(
      { role: "assistant", content: reply.content },
      {
        role: "user",
        content: uses.map((use, i) =>
          resultBlock(
            use.id,
            admitted[i] ? (outcomes[next++] ?? capReached) : refusal(use),
          ),
        ),
      },
    );
  }
}
