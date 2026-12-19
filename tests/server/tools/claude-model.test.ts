/**
 * The chat's Claude model (src/server/tools/claude-model.ts): chat.ts's
 * request goes to `client.beta.messages.create` with no refusal fallback,
 * and the reply comes back as the SDK gave it. A mocked SDK client only:
 * no network and no real key.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, vi } from "vitest";
import { chatTools } from "@/server/tools/index";
import { claudeModel } from "@/server/tools/claude-model";
import type { ModelRequest } from "@/server/tools/chat";

const sdk = vi.hoisted(() => ({ options: [] as unknown[], stream: vi.fn() }));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    beta = { messages: { stream: sdk.stream } };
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
  it("streams the request with the stored key and no fallback to another model", async () => {
    const reply = {
      stop_reason: "end_turn",
      content: [
        { type: "text", text: "Your budget is $5,000.", citations: null },
      ],
    };
    sdk.stream.mockReturnValueOnce({
      on: (event: string, listener: (piece: string) => void) => {
        if (event === "text") listener("Your budget is $5,000.");
      },
      finalMessage: async () => reply,
    });
    const pieces: string[] = [];
    const { signal } = new AbortController();
    const onText = (piece: string) => pieces.push(piece);
    expect(await claudeModel(KEY).create(request, { onText, signal })).toBe(
      reply,
    );
    expect(pieces).toEqual(["Your budget is $5,000."]);
    expect(sdk.options).toEqual([
      {
        apiKey: KEY,
        authToken: null,
        timeout: 180_000,
        maxRetries: 1,
        baseURL: "https://api.anthropic.com",
        logLevel: "warn",
        openTelemetry: { traces: false, propagation: false },
      },
    ]);
    expect(sdk.stream).toHaveBeenCalledWith(
      {
        ...request,
        tools: chatTools.definitions.map((tool) => ({
          ...tool,
          input_schema: expect.objectContaining({ type: "object" }),
        })),
      },
      { signal },
    );
  });

  it("puts a newline between a reply's text blocks, as the answer does", async () => {
    const listeners = new Map<string, (value: unknown) => void>();
    sdk.stream.mockReturnValueOnce({
      on: (event: string, listener: (value: unknown) => void) =>
        listeners.set(event, listener),
      finalMessage: async () => {
        for (const piece of ["Pay $", "12345 now"]) {
          listeners.get("streamEvent")?.({
            type: "content_block_start",
            content_block: { type: "text" },
          });
          listeners.get("text")?.(piece);
        }
        return { stop_reason: "end_turn", content: [] };
      },
    });
    let written = "";
    await claudeModel(KEY).create(request, {
      onText: (piece) => (written += piece),
    });
    expect(written).toBe("Pay $\n12345 now");
  });

  it("refuses a tool whose input schema isn't an object, before calling the API", async () => {
    sdk.stream.mockClear();
    const bad = {
      ...request,
      tools: [
        { name: "x", description: "x", input_schema: { type: "string" } },
      ],
    };
    await expect(
      claudeModel(KEY).create(bad, { onText: vi.fn() }),
    ).rejects.toThrow();
    expect(sdk.stream).not.toHaveBeenCalled();
  });
});
