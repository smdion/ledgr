/** What the chat sends a model and gets back: the request, its messages and the streamed reply.
 *  claude-model.ts is the one model behind it. */
import type { ChatEffort } from "@/lib/config/chat-models";
import type { ToolDefinition } from "@/server/tools/registry";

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

export type ModelMessage<Block> =
  | ChatMessage
  | { role: "assistant"; content: Block[] }
  | { role: "user"; content: ToolResultBlock[] };

/** A prompt-cache breakpoint: the request up to it is cached. */
export const CACHED = { type: "ephemeral" } as const;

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
  tools: ToolDefinition[];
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

/** The model the chat calls: one request, its reply streamed. */
export type ChatModel<Block extends ReplyBlock = ReplyBlock> = {
  create: (
    request: ModelRequest<Block>,
    stream: {
      /** Each new piece of the reply's text. */
      onText: (piece: string) => void;
      /** Stops the request. */
      signal?: AbortSignal;
    },
  ) => Promise<{
    stop_reason: string | null;
    content: Block[];
    usage?: ModelUsage;
  }>;
};

export function isToolUse<B extends ReplyBlock>(
  block: B,
): block is B & ToolUseBlock {
  return block.type === "tool_use";
}

export function textOf(blocks: readonly ReplyBlock[]): string {
  return blocks
    .flatMap((b) => ("text" in b ? [b.text] : []))
    .join("\n")
    .trim();
}
