/** POST /api/chat: one question and its thread, the tools running as the
 *  signed-in person: an `{ error }` refusal, or the reply's event stream.
 *  Nothing of the question, the thread or the answer is logged. */
import { z } from "zod/v4";
import {
  CHAT_STREAM_TYPE,
  type ChatStreamEvent,
} from "@/lib/config/chat-stream";
import { MAX_JSON_BODY_BYTES, withBodyLimit } from "@/lib/http/body-limit";
import { log } from "@/lib/logger";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import type { Context } from "@/server/trpc";
import {
  answerQuestion,
  type ChatAsks,
  type ChatModel,
  type ReplyBlock,
} from "@/server/tools/chat";

/** The chat as the household set it up; absent with no key or chat off. */
export type ChatSetup<Block extends ReplyBlock = ReplyBlock> = {
  model: ChatModel<Block>;
  asks: ChatAsks;
  toolCallCap: number;
  /** Each kind's active profile name; null where none is active. */
  profiles: Record<string, string | null>;
  /** Counts one question for `userId` on the household `day` unless the
   *  daily cap is reached, checked and counted in one step. */
  takeQuestion: (userId: string, day: string) => Promise<{ allowed: boolean }>;
};

export type ChatRouteDeps<Block extends ReplyBlock = ReplyBlock> = {
  context: () => Promise<Context>;
  loadSetup: (db: Context["db"]) => Promise<ChatSetup<Block> | null>;
};

/** How often a quiet stream says it is alive: under a proxy's idle limit. */
export const PING_MS = 15_000;
const MAX_MESSAGES = 40;
const MAX_MESSAGE_CHARS = 8000;

const threadSchema = z.strictObject({
  messages: z
    .array(
      z.strictObject({
        role: z.enum(["user", "assistant"]),
        content: z.string().trim().min(1).max(MAX_MESSAGE_CHARS),
      }),
    )
    .min(1)
    .max(MAX_MESSAGES)
    .refine((m) => m[0]?.role === "user" && m.at(-1)?.role === "user"),
});

/** The route's `{ error }` answer. */
export function refuse(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

/** An API error's HTTP status, if it has one; never its message. */
function statusOf(error: unknown): number | null {
  if (typeof error !== "object" || error === null || !("status" in error))
    return null;
  return typeof error.status === "number" ? error.status : null;
}

/** What a failed model call tells the person: the setting to check when
 *  Anthropic refused the key or the model, else to try again. */
function failureMessage(status: number | null): string {
  if (status === 401 || status === 403)
    return "Anthropic refused the chat's key. Ask the admin to check it in Settings → Integrations.";
  if (status === 404)
    return "Anthropic didn't accept the chat's model setting. Ask the admin to check it in Settings → Integrations.";
  return "The chat couldn't reach Claude. Try again.";
}

/** A response that sends `run`'s events as they happen, pinging while it is
 *  quiet. A reader that leaves aborts `run`'s signal. */
function eventStream(
  run: (
    send: (event: ChatStreamEvent) => void,
    signal: AbortSignal,
  ) => Promise<void>,
): Response {
  const left = new AbortController();
  const encoder = new TextEncoder();
  let ping: ReturnType<typeof setInterval> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: ChatStreamEvent) => {
        if (!left.signal.aborted)
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };
      ping = setInterval(() => send({ type: "ping" }), PING_MS);
      void run(send, left.signal).finally(() => {
        clearInterval(ping);
        if (!left.signal.aborted) controller.close();
      });
    },
    cancel() {
      clearInterval(ping);
      left.abort();
    },
  });
  return new Response(body, {
    headers: {
      "Content-Type": CHAT_STREAM_TYPE,
      // Neither a compressor nor a proxy may hold the events back.
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}

/**
 * The route over its dependencies, after route.ts's demo-server refusal.
 * Every refusal comes before the daily cap is counted, so a refused
 * request never spends a question.
 */
export function createChatRoute<Block extends ReplyBlock>(
  deps: ChatRouteDeps<Block>,
) {
  return async function answer(request: Request): Promise<Response> {
    const ctx = await deps.context();
    const userId = ctx.session?.user.id;
    if (!userId) return refuse(401, "Sign in to use the chat.");
    if (ctx.source.kind !== "household")
      return refuse(409, "The chat is off while a demo profile is active.");
    const tooLarge = new RangeError("The request is too large");
    const [body] = await Promise.allSettled([
      withBodyLimit(request, MAX_JSON_BODY_BYTES, tooLarge).json(),
    ]);
    const parsed = threadSchema.safeParse(
      body.status === "fulfilled" ? body.value : undefined,
    );
    if (!parsed.success)
      return refuse(400, "The chat couldn't read that question.");
    const setup = await deps.loadSetup(ctx.db);
    if (!setup) return refuse(404, "The chat isn't available on this server.");
    const day = calendarDateOf(new Date());
    if (!(await setup.takeQuestion(userId, day)).allowed)
      return refuse(429, "You've asked today's questions. Ask again tomorrow.");
    return eventStream(async (send, signal) => {
      const [settled] = await Promise.allSettled([
        answerQuestion({
          ctx,
          model: setup.model,
          asks: setup.asks,
          toolCallCap: setup.toolCallCap,
          household: { day, profiles: setup.profiles },
          thread: parsed.data.messages,
          onText: (text) => send({ type: "text", text }),
          onDiscard: () => send({ type: "discard" }),
          signal,
        }),
      ]);
      if (settled.status === "rejected") {
        // Stopped because the person left: nothing failed.
        if (signal.aborted) return;
        const status = statusOf(settled.reason);
        log("warn", "chat_model_failed", { status });
        send({ type: "error", error: failureMessage(status) });
      } else if ("answer" in settled.value)
        send({ type: "answer", answer: settled.value.answer });
      else
        send({
          type: "error",
          error: "The chat couldn't answer that question.",
        });
    });
  };
}
