/** The chat's answer check (src/server/chat/answer-check.ts): its verdict on an answer's
 *  figures, and what of it reaches the log. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { checkAnswer, logAnswerCheck } from "@/server/chat/answer-check";

const log = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", async (original) => ({
  ...(await original<typeof import("@/lib/logger")>()),
  log,
}));
beforeEach(() => log.mockClear());

describe("checkAnswer", () => {
  it("passes figures the sent results hold", () => {
    expect(
      checkAnswer({
        answer: "You'd have $1,240,000 by 2040, a 3.5% rate.",
        sent: [{ balance: 1_240_000, year: 2040, rate: 0.035 }],
        asked: [],
      }),
    ).toEqual({ passed: true, failures: [] });
  });

  it("fails each unsourced figure under its own rule", () => {
    expect(
      checkAnswer({
        answer: "You'd have $700,000 by 2031, about 12% of pay.",
        sent: [{ balance: 1_240_000 }],
        asked: [],
      }),
    ).toEqual({
      passed: false,
      failures: [
        { rule: "unsourcedAmount", figure: "$700,000" },
        { rule: "unsourcedPercent", figure: "12%" },
        { rule: "unsourcedYear", figure: "2031" },
      ],
    });
  });

  it("lets an answer repeat a figure the household's questions stated", () => {
    const check = checkAnswer({
      answer: "Ledgr doesn't show whether a $5,000 trip in 2030 fits.",
      sent: [],
      asked: ["Can we afford a $5,000 trip in 2030?"],
    });
    expect(check.passed).toBe(true);
  });
});

describe("logAnswerCheck", () => {
  it("logs the verdict and each failing rule once, never a figure", () => {
    logAnswerCheck(
      checkAnswer({
        answer: "You'd have $700,000, or $710,000, about 12% of pay.",
        sent: [],
        asked: [],
      }),
    );
    expect(log).toHaveBeenCalledWith("info", "chat_answer_check", {
      enforced: false,
      passed: false,
      rules: ["unsourcedAmount", "unsourcedPercent"],
      failures: 3,
    });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/700|710|12%/);
  });
});
