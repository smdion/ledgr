/** The chat's answer to one question: the model looks things up as the signed-in person, as often
 *  as the household's limit allows, then answers in its own words. Nothing checks its figures;
 *  what it looked at goes out with the answer, so a person can. */
import type { LookedAt } from "@/lib/config/chat-stream";
import { log } from "@/lib/logger";
import type { Context } from "@/server/trpc";
import { chatTools } from "@/server/tools";
import { lookedAtOf } from "@/server/tools/looked-at";
import type { ToolOutcome } from "@/server/tools/registry";
import { standingText, todayText } from "./instructions";
import {
  CACHED,
  isToolUse,
  textOf,
  type ChatAsks,
  type ChatMessage,
  type ChatModel,
  type ModelMessage,
  type ModelUsage,
  type ReplyBlock,
} from "./model";

/** Room for a long reply at the higher effort levels, thinking included. */
const MAX_TOKENS = 64000;

const LIMIT_REACHED =
  "This question's limit of lookups is reached. Answer with what you have, and say what you couldn't check.";
/** Added to an answer the model stopped at its length cap. */
export const CUT_OFF_NOTE =
  "(This answer was cut off: it reached the chat's length limit.)";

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

/** The standing instructions with this person's tables, cached, then the day and what the
 *  transactions cover, which change. */
async function systemFor(ctx: Context, day: string) {
  const data = await chatTools.caller(ctx).chat.listDataTables();
  return [
    {
      type: "text" as const,
      text: standingText(data.tables),
      cache_control: CACHED,
    },
    { type: "text" as const, text: todayText(day, data.coverage) },
  ];
}

/** The answer and what it looked at, or `declined` (a refusal or no text). `onText` gets the
 *  reply as it is written; `onDiscard` takes back a round that went on to look something up. */
export async function answerQuestion<Block extends ReplyBlock>(input: {
  ctx: Context;
  model: ChatModel<Block>;
  asks: ChatAsks;
  /** The most lookups one question makes. */
  toolCallCap: number;
  /** The household's calendar day. */
  day: string;
  thread: readonly ChatMessage[];
  onText?: (text: string) => void;
  onDiscard?: () => void;
  signal?: AbortSignal;
}): Promise<{ answer: string; lookedAt: LookedAt[] } | { declined: true }> {
  const { ctx, model, asks, toolCallCap } = input;
  const messages: ModelMessage<Block>[] = [...input.thread];
  const system = await systemFor(ctx, input.day);
  const lookedAt: LookedAt[] = [];
  let calls = 0;
  for (;;) {
    const open = calls < toolCallCap;
    input.signal?.throwIfAborted();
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
      { onText: (piece) => input.onText?.(piece), signal: input.signal },
    );
    logUsage(reply.usage);
    const uses = reply.content.filter(isToolUse);
    if (reply.stop_reason !== "tool_use" || !open || uses.length === 0) {
      const text = reply.stop_reason === "refusal" ? "" : textOf(reply.content);
      if (!text) return { declined: true };
      const cut = reply.stop_reason === "max_tokens";
      return {
        answer: cut ? `${text}\n\n${CUT_OFF_NOTE}` : text,
        lookedAt,
      };
    }
    // What was written before a lookup is thinking aloud, not the answer.
    input.onDiscard?.();
    const allowed = uses.slice(0, toolCallCap - calls);
    calls += uses.length;
    const outcomes = await chatTools.run(ctx, allowed);
    for (const [i, outcome] of outcomes.entries()) {
      const use = allowed[i];
      if (use && outcome.ok && !isError(outcome.content))
        lookedAt.push(lookedAtOf(use.name, use.input));
    }
    messages.push(
      { role: "assistant", content: reply.content },
      {
        role: "user",
        content: uses.map((use, i) => ({
          type: "tool_result" as const,
          tool_use_id: use.id,
          ...resultOf(outcomes[i]),
        })),
      },
    );
  }
}

const isError = (content: unknown) =>
  typeof content === "object" && content !== null && "error" in content;

/** A lookup's result as the model reads it; one past the limit says the limit is reached. */
function resultOf(outcome: ToolOutcome | undefined) {
  if (!outcome) return { content: LIMIT_REACHED, is_error: true };
  return outcome.ok
    ? { content: JSON.stringify(outcome.content) }
    : { content: outcome.error, is_error: true };
}
