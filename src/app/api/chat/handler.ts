/** POST /api/chat: one question with the thread the browser keeps, answered
 *  `{ answer }` or `{ error }`, the tools running as the signed-in person.
 *  Nothing of the question, the thread or the answer is logged. */
import { z } from "zod/v4";
import { log } from "@/lib/logger";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import type { Context } from "@/server/trpc";
import { answerQuestion, type ChatModel } from "@/server/tools/chat";

/** The chat as the household set it up; absent with no key or chat off. */
export type ChatSetup = {
  model: ChatModel;
  modelId: string;
  toolCallCap: number;
  /** Counts one question for `userId` on the household `day` unless the
   *  daily cap is reached, checked and counted in one step. */
  takeQuestion: (userId: string, day: string) => Promise<{ allowed: boolean }>;
};

export type ChatRouteDeps = {
  context: () => Promise<Context>;
  loadSetup: (db: Context["db"]) => Promise<ChatSetup | null>;
};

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

/**
 * The route over its dependencies, after route.ts's demo-server refusal.
 * Every refusal comes before the daily cap is counted, so a refused
 * request never spends a question.
 */
export function createChatRoute(deps: ChatRouteDeps) {
  return async function answer(request: Request): Promise<Response> {
    const ctx = await deps.context();
    const userId = ctx.session?.user.id;
    if (!userId) return refuse(401, "Sign in to use the chat.");
    if (ctx.demoSchema)
      return refuse(409, "The chat is off while a demo profile is active.");
    const [body] = await Promise.allSettled([request.json()]);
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
    const [settled] = await Promise.allSettled([
      answerQuestion({
        ctx,
        model: setup.model,
        modelId: setup.modelId,
        toolCallCap: setup.toolCallCap,
        thread: parsed.data.messages,
      }),
    ]);
    if (settled.status === "rejected") {
      log("warn", "chat_model_failed", { status: statusOf(settled.reason) });
      return refuse(502, "The chat couldn't reach Claude. Try again.");
    }
    const reply = settled.value;
    if ("answer" in reply) return Response.json({ answer: reply.answer });
    return refuse(422, "The chat couldn't answer that question.");
  };
}
