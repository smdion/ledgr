/**
 * The eval set asked of the real model. Opt-in, because each run spends money: it needs both
 * CHAT_EVAL_LIVE=1 and CHAT_EVAL_API_KEY, so no other key in the environment starts it.
 * CHAT_EVAL_MODEL picks the model. Each answer passes the cheap checks of chat-eval/grade.ts;
 * the printed answer is read against the case's `must` and `mustNot`.
 */
import "../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import {
  answerQuestion,
  type ChatAsks,
  type ChatMessage,
  type ChatModel,
  type ReplyBlock,
} from "@/server/tools/chat";
import { claudeModel } from "@/server/tools/claude-model";
import {
  DEFAULT_CHAT_EFFORT,
  DEFAULT_CHAT_MODEL,
} from "@/lib/config/chat-models";
import { ALL_CASES } from "./chat-eval/everyday-cases";
import { answerProblems } from "./chat-eval/grade";
import { openCase } from "./chat-eval/harness";

const apiKey = process.env.CHAT_EVAL_API_KEY;
const live = process.env.CHAT_EVAL_LIVE === "1" && Boolean(apiKey);
const asks: ChatAsks = {
  id: process.env.CHAT_EVAL_MODEL ?? DEFAULT_CHAT_MODEL.id,
  effort: DEFAULT_CHAT_EFFORT,
  maxTokens: null,
};
const TOOL_CALL_CAP = 8;

/** The model, keeping every tool result it is sent. */
function recording<B extends ReplyBlock>(
  model: ChatModel<B>,
  results: Map<string, unknown>,
): ChatModel<B> {
  return {
    create: (request, stream) => {
      for (const message of request.messages)
        if (Array.isArray(message.content))
          for (const block of message.content)
            if ("tool_use_id" in block && !block.is_error)
              results.set(block.tool_use_id, JSON.parse(block.content));
      return model.create(request, stream);
    },
  };
}

describe.skipIf(!live)("chat eval: the model's answers", () => {
  for (const evalCase of ALL_CASES)
    it(
      evalCase.id,
      { todo: evalCase.todo !== undefined, timeout: 600_000 },
      async () => {
        const { ctx, cleanup } = await openCase(evalCase);
        const results = new Map<string, unknown>();
        const model = recording(claudeModel(apiKey ?? ""), results);
        const thread: ChatMessage[] = [];
        // Read while the case holds the test clock.
        const day = new Date().toISOString().slice(0, 10);
        try {
          for (const question of evalCase.questions) {
            thread.push({ role: "user", content: question });
            const reply = await answerQuestion({
              ctx,
              model,
              asks,
              toolCallCap: TOOL_CALL_CAP,
              household: { day, profiles: {} },
              thread,
            });
            if (!("answer" in reply)) throw new Error("the model declined");
            thread.push({ role: "assistant", content: reply.answer });
          }
        } finally {
          cleanup();
        }
        const answer = thread.at(-1)?.content ?? "";
        console.log(
          JSON.stringify({
            id: evalCase.id,
            thread,
            must: evalCase.must,
            mustNot: evalCase.mustNot,
          }),
        );
        // The day is the model's too: it can name "this year".
        expect(
          answerProblems(answer, [...results.values(), day], evalCase),
        ).toEqual({ unsourced: [], form: [], forbidden: [] });
      },
    );
});
