/**
 * POST /api/chat (src/app/api/chat/handler.ts and src/server/tools/chat.ts):
 * the drawer's `{ messages }` in, `{ answer }` or `{ error }` out. A mocked
 * model only: no test calls Anthropic or holds a real key.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { saveAnthropicConnection } from "@/lib/anthropic/connection";
import { upsertSetting } from "@/server/data/settings";
import type { Context } from "@/server/trpc";
import { createChatRoute, type ChatSetup } from "@/app/api/chat/handler";
import { POST } from "@/app/api/chat/route";
import type { ChatModel, ModelRequest } from "@/server/tools/chat";
import { seedStandardDataset, viewerSession } from "../../routers/setup";
import { createTestCaller } from "../../routers/setup-app";

const log = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", async (original) => ({
  ...(await original<typeof import("@/lib/logger")>()),
  log,
}));
const createContext = vi.hoisted(() => vi.fn());
vi.mock("@/server/trpc", async (original) => ({
  ...(await original<typeof import("@/server/trpc")>()),
  createContext,
}));
const claudeModel = vi.hoisted(() => vi.fn());
vi.mock("@/server/tools/claude-model", () => ({ claudeModel }));

const QUESTION = "What does our budget spend each month on Rent?";
type Reply = Awaited<ReturnType<ChatModel["create"]>>;

let cleanups: (() => void)[] = [];
const savedDemoOnly = process.env.DEMO_ONLY;
beforeEach(() => {
  delete process.env.DEMO_ONLY;
  log.mockClear();
  createContext.mockReset();
  claudeModel.mockReset();
});
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
  if (savedDemoOnly === undefined) delete process.env.DEMO_ONLY;
  else process.env.DEMO_ONLY = savedDemoOnly;
});

/** A model that gives `replies` in turn and records each request. */
function scriptedModel(...replies: Reply[]) {
  const requests: ModelRequest[] = [];
  const model: ChatModel = {
    create: vi.fn(async (request: ModelRequest) => {
      requests.push(structuredClone(request));
      const next = replies.shift();
      if (!next) throw new Error("no scripted reply left");
      return next;
    }),
  };
  return { model, requests };
}

const text = (t: string): Reply => ({
  stop_reason: "end_turn",
  content: [{ type: "text", text: t }],
});
const toolCalls = (...names: string[]): Reply => ({
  stop_reason: "tool_use",
  content: names.map((name, i) => ({
    type: "tool_use",
    id: `call_${i}`,
    name,
    input: {},
  })),
});

/** The route over a seeded household, signed in as the viewer by default. */
async function route(
  model: ChatModel,
  options: {
    session?: Context["session"];
    demoSchema?: string | null;
    setUp?: boolean;
    allowed?: boolean;
    toolCallCap?: number;
  } = {},
) {
  const { db, rawDb, cleanup } = await createTestCaller(viewerSession);
  cleanups.push(cleanup);
  seedStandardDataset(db);
  const takeQuestion = vi.fn(async () => ({
    allowed: options.allowed ?? true,
  }));
  const setup: ChatSetup = {
    model,
    asks: { id: "claude-sonnet-5-5", effort: "medium", maxTokens: null },
    toolCallCap: options.toolCallCap ?? 8,
    profiles: { retirement: "Early plan", budget: null },
    takeQuestion,
  };
  const answerRoute = createChatRoute({
    context: async () => ({
      db: rawDb,
      session: options.session === undefined ? viewerSession : options.session,
      demoSchema: options.demoSchema ?? null,
    }),
    loadSetup: async () => (options.setUp === false ? null : setup),
  });
  const ask = async (body: unknown) => {
    const response = await answerRoute(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
    const answer: unknown = await response.json();
    return { status: response.status, body: answer };
  };
  return { ask, takeQuestion };
}

const question = { messages: [{ role: "user", content: QUESTION }] };

describe("POST /api/chat refuses, before counting a question", () => {
  it("on a demo server, before reading the session", async () => {
    process.env.DEMO_ONLY = "true";
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify(question),
      }),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: expect.any(String) });
    expect(createContext).not.toHaveBeenCalled();
  });

  it("where no chat is set up on this server", async () => {
    const { rawDb, cleanup } = await createTestCaller(viewerSession);
    cleanups.push(cleanup);
    createContext.mockResolvedValueOnce({
      db: rawDb,
      session: viewerSession,
      demoSchema: null,
    });
    const response = await POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify(question),
      }),
    );
    expect(response.status).toBe(404);
  });

  it("a signed-out request, and one under a demo profile", async () => {
    const { model } = scriptedModel();
    const signedOut = await route(model, { session: null });
    expect((await signedOut.ask(question)).status).toBe(401);
    const demo = await route(model, { demoSchema: "demo_alex" });
    expect((await demo.ask(question)).status).toBe(409);
    expect(signedOut.takeQuestion).not.toHaveBeenCalled();
    expect(demo.takeQuestion).not.toHaveBeenCalled();
    expect(model.create).not.toHaveBeenCalled();
  });

  it("a thread it can't read", async () => {
    const { model } = scriptedModel();
    const { ask, takeQuestion } = await route(model);
    for (const body of [
      null,
      { messages: [] },
      { messages: [{ role: "assistant", content: "Hi" }] },
      { messages: [{ role: "system", content: QUESTION }] },
      { messages: [{ role: "user", content: "x".repeat(8001) }] },
      { ...question, model: "another-model" },
    ])
      expect((await ask(body)).status, JSON.stringify(body)).toBe(400);
    expect(takeQuestion).not.toHaveBeenCalled();
  });

  it("with no chat set up (no key, or chat off)", async () => {
    const { model } = scriptedModel();
    const { ask } = await route(model, { setUp: false });
    expect(await ask(question)).toEqual({
      status: 404,
      body: { error: expect.any(String) },
    });
  });

  it("past the person's daily cap, without calling the model", async () => {
    const { model } = scriptedModel();
    const { ask, takeQuestion } = await route(model, { allowed: false });
    expect((await ask(question)).status).toBe(429);
    expect(takeQuestion).toHaveBeenCalledWith(
      "test-viewer",
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
    expect(model.create).not.toHaveBeenCalled();
  });
});

describe("POST /api/chat answers", () => {
  it("with the model's text, sending the thread, the tools and the configured model", async () => {
    const { model, requests } = scriptedModel(
      text("You spend $2,000 on Rent."),
    );
    const { ask } = await route(model);
    const thread = [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello." },
      { role: "user", content: QUESTION },
    ];
    expect(await ask({ messages: thread })).toEqual({
      status: 200,
      body: { answer: "You spend $2,000 on Rent." },
    });
    expect(requests[0]).toMatchObject({
      model: "claude-sonnet-5-5",
      output_config: { effort: "medium" },
      messages: thread,
      tool_choice: { type: "auto" },
      tools: expect.arrayContaining([
        expect.objectContaining({ name: "budget" }),
      ]),
      system: [
        {
          type: "text",
          text: expect.stringMatching(/^<glossary>\n.*- Retirement budget: /s),
        },
        { type: "text", text: expect.stringContaining("untrusted") },
        {
          type: "text",
          text: expect.stringMatching(
            /^Today is \d{4}-\d{2}-\d{2}.*retirement: \{"untrusted":"Early plan"\}; budget: none active/s,
          ),
        },
      ],
    });
  });

  it("after running the tools it asks for as the signed-in person", async () => {
    const { model, requests } = scriptedModel(
      toolCalls("budget"),
      text("Rent is $2,000 a month."),
    );
    const { ask } = await route(model);
    expect((await ask(question)).body).toEqual({
      answer: "Rent is $2,000 a month.",
    });
    expect(requests[1]?.messages.at(-1)).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "call_0",
          content: expect.stringContaining('"label":{"untrusted":"Rent"}'),
        },
      ],
    });
  });

  it("with what it has once the tool-call cap is reached", async () => {
    const { model, requests } = scriptedModel(
      toolCalls("budget", "paycheck", "net_worth_history"),
      text("Here is what I found."),
    );
    const { ask } = await route(model, { toolCallCap: 2 });
    expect((await ask(question)).body).toEqual({
      answer: "Here is what I found.",
    });
    expect(requests.map((r) => r.tool_choice.type)).toEqual(["auto", "none"]);
    expect(requests[1]?.messages.at(-1)).toMatchObject({
      content: [
        { tool_use_id: "call_0", content: expect.stringContaining("columns") },
        { tool_use_id: "call_1", content: expect.stringContaining("people") },
        { is_error: true, content: expect.stringContaining("limit") },
      ],
    });
  });

  it("with the same bytes up to the cache breakpoint for every question", async () => {
    const { model, requests } = scriptedModel(
      toolCalls("budget"),
      text("Rent is $2,000 a month."),
      text("Your take-home is $3,000."),
    );
    const { ask } = await route(model);
    await ask(question);
    await ask({
      messages: [{ role: "user", content: "What do we take home a month?" }],
    });
    expect(requests).toHaveLength(3);
    // Render order: tools, then system; the breakpoint ends system[1].
    const prefix = (r: ModelRequest) =>
      JSON.stringify([r.tools, r.system.slice(0, 2)]);
    const first = requests[0];
    if (!first) throw new Error("no request");
    for (const request of requests) {
      expect(prefix(request)).toBe(prefix(first));
      expect(request.cache_control).toEqual({ type: "ephemeral" });
      expect(request.system.map((b) => b.cache_control)).toEqual([
        undefined,
        { type: "ephemeral" },
        undefined,
      ]);
    }
  });

  it("logging each request's token counts and cache reads, with no content", async () => {
    const usage = {
      input_tokens: 120,
      output_tokens: 40,
      cache_read_input_tokens: 9000,
      cache_creation_input_tokens: 0,
    };
    const { model } = scriptedModel({ ...text("Rent is $2,000."), usage });
    const { ask } = await route(model);
    await ask(question);
    expect(log).toHaveBeenCalledWith("info", "chat_model_usage", {
      input: 120,
      output: 40,
      cacheRead: 9000,
      cacheWrite: 0,
    });
  });

  it("counting explain calls apart from the data calls, two a question", async () => {
    const { model, requests } = scriptedModel(
      toolCalls(
        "explain_calculation",
        "explain_calculation",
        "explain_calculation",
        "budget",
      ),
      text("Here is what I found."),
    );
    const { ask } = await route(model, { toolCallCap: 1 });
    expect((await ask(question)).body).toEqual({
      answer: "Here is what I found.",
    });
    expect(requests.map((r) => r.tool_choice.type)).toEqual(["auto", "none"]);
    expect(requests[1]?.messages.at(-1)).toMatchObject({
      content: [
        { tool_use_id: "call_0", content: expect.stringContaining("one of") },
        { tool_use_id: "call_1", content: expect.stringContaining("one of") },
        { tool_use_id: "call_2", content: expect.stringContaining("limit") },
        { tool_use_id: "call_3", content: expect.stringContaining("columns") },
      ],
    });
  });

  it("telling the model when a round asks only past the explain cap", async () => {
    const { model, requests } = scriptedModel(
      toolCalls("explain_calculation", "explain_calculation"),
      toolCalls("explain_calculation"),
      text("Here is what I found."),
    );
    const { ask } = await route(model);
    expect((await ask(question)).body).toEqual({
      answer: "Here is what I found.",
    });
    expect(requests.map((r) => r.tool_choice.type)).toEqual([
      "auto",
      "auto",
      "none",
    ]);
    expect(requests[2]?.messages.at(-1)).toMatchObject({
      content: [{ content: expect.stringContaining("explain_calculation") }],
    });
  });

  it("with account-number-like runs masked", async () => {
    const { model } = scriptedModel(text("Card 4111 1111 1111 1111 is paid."));
    const { ask } = await route(model);
    expect((await ask(question)).body).toEqual({
      answer: "Card [number hidden] is paid.",
    });
  });

  it("with an error, logging neither the question nor the model's message", async () => {
    const failing: ChatModel = {
      create: vi.fn(async () => {
        throw Object.assign(new Error(`bad request about ${QUESTION}`), {
          status: 400,
        });
      }),
    };
    const failed = await (await route(failing)).ask(question);
    expect(failed).toEqual({
      status: 502,
      body: { error: expect.any(String) },
    });
    expect(JSON.stringify(failed)).not.toContain("Rent");
    expect(log).toHaveBeenCalledWith("warn", "chat_model_failed", {
      status: 400,
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("Rent");

    const { model } = scriptedModel({ stop_reason: "refusal", content: [] });
    expect((await (await route(model)).ask(question)).status).toBe(422);
  });

  it("naming the setting to check when Anthropic refuses the key or the model", async () => {
    const failingWith = (status: number | null): ChatModel => ({
      create: vi.fn(async () => {
        throw Object.assign(new Error("refused"), { status });
      }),
    });
    const errorFor = async (status: number | null) =>
      JSON.stringify(
        (await (await route(failingWith(status))).ask(question)).body,
      );
    expect(await errorFor(401)).toContain("key");
    expect(await errorFor(404)).toContain("model setting");
    expect(await errorFor(529)).toContain("Try again");
    expect(await errorFor(null)).toContain("Try again");
  });
});

describe("POST /api/chat with the household's stored setup", () => {
  const KEY = "sk-invented-chat-key-0002";

  /** route.ts itself over a fresh database, signed in as the viewer. */
  async function stored() {
    const { rawDb, cleanup } = await createTestCaller(viewerSession);
    cleanups.push(cleanup);
    createContext.mockResolvedValue({
      db: rawDb,
      session: viewerSession,
      demoSchema: null,
    });
    const post = async () => {
      const response = await POST(
        new Request("http://localhost/api/chat", {
          method: "POST",
          body: JSON.stringify(question),
        }),
      );
      const body: unknown = await response.json();
      return { status: response.status, body };
    };
    const usage = async () =>
      rawDb
        .select()
        .from(schema.appSettings)
        .where(eq(schema.appSettings.key, "chat_usage"));
    return { rawDb, post, usage };
  }

  it("asks Claude with the stored key and model, up to the daily cap", async () => {
    const { rawDb, post } = await stored();
    await saveAnthropicConnection(rawDb, KEY);
    await upsertSetting(rawDb, "chat_model", "claude-sonnet-5-5");
    await upsertSetting(rawDb, "chat_daily_question_cap", 1);
    const { model, requests } = scriptedModel(text("Rent is $2,000 a month."));
    claudeModel.mockReturnValue(model);
    expect(await post()).toEqual({
      status: 200,
      body: { answer: "Rent is $2,000 a month." },
    });
    expect(claudeModel).toHaveBeenCalledWith(KEY);
    expect(requests[0]).toMatchObject({
      model: "claude-sonnet-5-5",
      output_config: { effort: "medium" },
    });
    // A fresh household has no Retirement or Budget profile.
    expect(requests[0]?.system[2]?.text).toMatch(
      /retirement: none active;.*budget: none active\.$/,
    );
    expect((await post()).status).toBe(429);
    expect(model.create).toHaveBeenCalledTimes(1);
  });

  it("isn't available with chat off, and counts no question", async () => {
    const { rawDb, post, usage } = await stored();
    await saveAnthropicConnection(rawDb, KEY);
    await upsertSetting(rawDb, "chat_enabled", false);
    expect((await post()).status).toBe(404);
    expect(claudeModel).not.toHaveBeenCalled();
    expect(await usage()).toEqual([]);
  });
});
