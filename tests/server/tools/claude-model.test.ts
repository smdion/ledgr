/**
 * The chat's Claude model (src/server/tools/claude-model.ts): chat.ts's
 * request goes to `client.beta.messages.create` with the refusal fallback
 * on, and the reply comes back as the SDK gave it. A mocked SDK client
 * only: no network and no real key.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, vi } from "vitest";
import { chatTools } from "@/server/tools/index";
import { claudeModel } from "@/server/tools/claude-model";
import type { ModelRequest } from "@/server/tools/chat";

const sdk = vi.hoisted(() => ({ options: [] as unknown[], create: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { create: sdk.create } };
    constructor(options: unknown) {
      sdk.options.push(options);
    }
  },
}));

const KEY = "sk-invented-chat-key-0003";

const request = {
  model: "claude-sonnet-5-5",
  max_tokens: 16000,
  output_config: { effort: "medium" },
  cache_control: { type: "ephemeral" },
  system: [
    {
      type: "text",
      text: "Answer from the tools.",
      cache_control: { type: "ephemeral" },
    },
  ],
  tools: chatTools.definitions,
  tool_choice: { type: "auto" },
  messages: [{ role: "user", content: "What is our budget?" }],
} satisfies ModelRequest;

describe("claudeModel", () => {
  it("sends the request with the stored key and the default refusal fallback", async () => {
    const reply = {
      stop_reason: "end_turn",
      content: [
        { type: "text", text: "Your budget is $5,000.", citations: null },
      ],
    };
    sdk.create.mockResolvedValueOnce(reply);
    expect(await claudeModel(KEY).create(request)).toBe(reply);
    expect(sdk.options).toEqual([
      { apiKey: KEY, authToken: null, timeout: 180_000, maxRetries: 1 },
    ]);
    expect(sdk.create).toHaveBeenCalledWith({
      ...request,
      tools: chatTools.definitions.map((tool) => ({
        ...tool,
        input_schema: expect.objectContaining({ type: "object" }),
      })),
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
  });

  it("refuses a tool whose input schema isn't an object, before calling the API", async () => {
    sdk.create.mockClear();
    const bad = {
      ...request,
      tools: [
        { name: "x", description: "x", input_schema: { type: "string" } },
      ],
    };
    expect(() => claudeModel(KEY).create(bad)).toThrow();
    expect(sdk.create).not.toHaveBeenCalled();
  });
});
