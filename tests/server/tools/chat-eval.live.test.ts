/**
 * The eval set asked of the real model. Opt-in, because each run spends money: it needs both
 * CHAT_EVAL_LIVE=1 and CHAT_EVAL_API_KEY, so no other key in the environment starts it.
 * CHAT_EVAL_MODEL picks the model. It asks LIVE_PICK's cases only, at most LIVE_CAP. Each
 * answer passes the production answer check first time and the cheap checks of grade.ts.
 * Every answer, passed or failed, is written with its problems to CHAT_EVAL_ANSWERS (a JSON
 * line each; by default chat-eval-answers.jsonl in the temp folder), to read against the
 * case's `must` and `mustNot`.
 */
import "../../routers/setup-mocks";
import { appendFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it, expect, beforeAll } from "vitest";
import {
  answerQuestion,
  type ChatAsks,
  type ChatMessage,
} from "@/server/tools/chat";
import { claudeModel } from "@/server/tools/claude-model";
import {
  DEFAULT_CHAT_EFFORT,
  DEFAULT_CHAT_MODEL,
} from "@/lib/config/chat-models";
import { LIVE_CAP, LIVE_PICK } from "./chat-eval/design-cases";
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
const answersFile =
  process.env.CHAT_EVAL_ANSWERS ?? join(tmpdir(), "chat-eval-answers.jsonl");

/** The live pass: the picked cases only, at most the cap. */
const PICKED = ALL_CASES.filter((c) => LIVE_PICK.includes(c.id)).slice(
  0,
  LIVE_CAP,
);

describe.skipIf(!live)("chat eval: the model's answers", () => {
  beforeAll(() => {
    writeFileSync(answersFile, "");
    console.log(`chat eval answers: ${answersFile}`);
  });

  for (const evalCase of PICKED)
    it(
      evalCase.id,
      { todo: evalCase.todo !== undefined, timeout: 600_000 },
      async () => {
        const { ctx, cleanup } = await openCase(evalCase);
        const model = claudeModel(apiKey ?? "");
        /** Each question's answer check, where it didn't pass first time. */
        const check: string[] = [];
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
            if (reply.check !== "passed")
              check.push(`question ${thread.length}: ${reply.check}`);
            thread.push({ role: "assistant", content: reply.answer });
          }
        } finally {
          cleanup();
        }
        const answer = thread.at(-1)?.content ?? "";
        const problems = answerProblems(answer, check, evalCase);
        const record = JSON.stringify({
          id: evalCase.id,
          passed: Object.values(problems).every((list) => list.length === 0),
          problems,
          thread,
          must: evalCase.must,
          mustNot: evalCase.mustNot,
        });
        appendFileSync(answersFile, `${record}\n`);
        console.log(record);
        expect(problems).toEqual({
          check: [],
          form: [],
          forbidden: [],
        });
      },
    );
});
