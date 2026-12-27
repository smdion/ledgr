/** What a failed call to Claude tells the person and the log
 *  (src/server/chat/model-failure.ts). No test calls Anthropic. */
import Anthropic from "@anthropic-ai/sdk";
import { describe, it, expect } from "vitest";
import {
  ASK_THE_ADMIN,
  CHAT_FAILURE_SAYS,
  type ChatFailure,
} from "@/lib/config/chat-failures";
import { failureForLog, failureMessage } from "@/server/chat/model-failure";
import { apiError } from "./api-error";

const CASES: [string, unknown, ChatFailure][] = [
  ["no connection", new Anthropic.APIConnectionTimeoutError(), "connection"],
  ["a bad key", apiError(401, "authentication_error"), "key"],
  ["a key with no access", apiError(403, "permission_error"), "key"],
  ["an unknown model", apiError(404, "not_found_error"), "model"],
  ["a billing problem", apiError(402, "billing_error"), "billing"],
  [
    "no credit as a 400",
    apiError(400, "invalid_request_error"),
    "refusedRequest",
  ],
  ["a rate limit", apiError(429, "rate_limit_error"), "rateLimit"],
  [
    "the tier's spend limit",
    apiError(429, "rate_limit_error", { code: "enforced_spend_limit_reached" }),
    "spendLimit",
  ],
  [
    "the contract's spend limit",
    apiError(429, "rate_limit_error", { code: "contract_spend_limit_reached" }),
    "spendLimit",
  ],
  ["a long conversation", apiError(413, "invalid_request_error"), "tooLong"],
  ["an overload", apiError(529, "overloaded_error"), "busy"],
  ["a fault at Anthropic", apiError(500, "api_error"), "anthropicFault"],
  [
    "an overload part way through a reply",
    apiError(200, "overloaded_error"),
    "busy",
  ],
  ["a gateway's own page", apiError(502, null), "anthropicFault"],
  ["Ledgr's own error", new Error("no scripted reply left"), "unknown"],
];

describe("a failed call to Claude", () => {
  it.each(CASES)("names %s to an admin", (_, error, cause) => {
    expect(failureMessage(error, true)).toBe(CHAT_FAILURE_SAYS[cause].says);
    expect(failureForLog(error)).toMatchObject({ cause });
  });

  it("asks anyone else to find an admin only for what an admin puts right", () => {
    const told = new Map(
      CASES.map(([, error, cause]) => [cause, failureMessage(error, false)]),
    );
    for (const cause of [
      "connection",
      "key",
      "model",
      "billing",
      "spendLimit",
      "refusedRequest",
    ] as const)
      expect(told.get(cause), cause).toBe(ASK_THE_ADMIN);
    for (const cause of [
      "tooLong",
      "rateLimit",
      "busy",
      "anthropicFault",
      "unknown",
    ] as const)
      expect(told.get(cause), cause).toBe(CHAT_FAILURE_SAYS[cause].says);
  });

  it("logs the type, status, code and request id, never the message", () => {
    const error = apiError(429, "rate_limit_error", {
      code: "enforced_spend_limit_reached",
      message: "about the question",
    });
    expect(failureForLog(error)).toEqual({
      cause: "spendLimit",
      status: 429,
      type: "rate_limit_error",
      code: "enforced_spend_limit_reached",
      requestId: "req_invented",
    });
    expect(failureForLog(new Error("about the question"))).toEqual({
      cause: "unknown",
    });
  });
});
