/**
 * POST /api/chat (src/app/api/chat/handler.ts and src/server/tools/chat.ts):
 * the drawer's `{ messages }` in; a `{ error }` refusal or a stream of events
 * ending in an answer or an error out. A mocked model only: no test calls
 * Anthropic or holds a real key.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { saveAnthropicConnection } from "@/lib/anthropic/connection";
import { upsertSetting } from "@/server/data/settings";
import type { Context } from "@/server/trpc";
import { createChatRoute, type ChatSetup } from "@/app/api/chat/handler";
import { STREAM_PING_MS } from "@/lib/http/keep-alive";
import { POST } from "@/app/api/chat/route";
import {
  CHAT_STREAM_TYPE,
  type ChatStreamEvent,
} from "@/lib/config/chat-stream";
import { CUT_OFF_NOTE } from "@/server/chat/answer";
import type { ChatModel, ModelRequest } from "@/server/tools/chat";
import { ASK_THE_ADMIN, CHAT_FAILURE_SAYS } from "@/lib/config/chat-failures";
import {
  adminSession,
  seedStandardDataset,
  viewerSession,
} from "../../routers/setup";
import { createTestCaller } from "../../routers/setup-app";
import { apiError } from "../chat/api-error";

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

/** A model that gives `replies` in turn, streaming each one's text three
 *  characters at a time, and records each request. */
function scriptedModel(...replies: Reply[]) {
  const requests: ModelRequest[] = [];
  const model: ChatModel = {
    create: vi.fn<ChatModel["create"]>(async (request, { onText }) => {
      requests.push(structuredClone(request));
      const next = replies.shift();
      if (!next) throw new Error("no scripted reply left");
      for (const block of next.content)
        if ("text" in block)
          for (const piece of block.text.match(/[^]{1,3}/g) ?? [])
            onText(piece);
      return next;
    }),
  };
  return { model, requests };
}

/** A streamed reply's events, one per line. */
async function eventsOf(response: Response): Promise<ChatStreamEvent[]> {
  const lines = (await response.text()).split("\n").filter(Boolean);
  return lines.map((line) => JSON.parse(line) as ChatStreamEvent);
}

/** A response as `{ status, body }`: a refusal's JSON, or the stream's last
 *  event as the answer or the error it ends with. */
async function settle(response: Response) {
  const { status } = response;
  if (response.headers.get("Content-Type") !== CHAT_STREAM_TYPE) {
    const body: unknown = await response.json();
    return { status, body };
  }
  const last = (await eventsOf(response)).at(-1);
  if (last?.type === "answer") return { status, body: { answer: last.answer } };
  return {
    status,
    body: last?.type === "error" ? { error: last.error } : last,
  };
}

/** The text a drawer shows after each event of a stream. */
function shownAfter(events: ChatStreamEvent[]): string[] {
  let shown = "";
  return events.map((event) => {
    if (event.type === "text") shown += event.text;
    if (event.type === "discard") shown = "";
    return shown;
  });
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
    source?: Context["source"];
    setUp?: boolean;
    allowed?: boolean;
    toolCallCap?: number;
    maxTokens?: number | null;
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
    asks: {
      id: "claude-sonnet-5-5",
      effort: "medium",
      maxTokens: options.maxTokens ?? null,
    },
    toolCallCap: options.toolCallCap ?? 8,
    profiles: { retirement: "Early plan", budget: null },
    takeQuestion,
  };
  const answerRoute = createChatRoute({
    context: async () => ({
      db: rawDb,
      session: options.session === undefined ? viewerSession : options.session,
      source: options.source ?? { kind: "household" },
    }),
    loadSetup: async () => (options.setUp === false ? null : setup),
  });
  const send = (body: unknown) =>
    answerRoute(
      new Request("http://localhost/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    );
  const ask = async (body: unknown) => settle(await send(body));
  return { ask, send, takeQuestion };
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
      source: { kind: "household" },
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
    const demo = await route(model, {
      source: { kind: "demo", profile: "single-income" },
    });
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

  it("a body past the size limit, and stops reading it there", async () => {
    const megabyte = new Uint8Array(1024 ** 2);
    let sent = 0;
    const loadSetup = vi.fn(async () => null);
    const answer = createChatRoute({
      context: async () => ({
        db: {} as Context["db"], // never read: the body is refused first
        session: viewerSession,
        source: { kind: "household" },
      }),
      loadSetup,
    });
    const response = await answer(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: new ReadableStream<Uint8Array>({
          pull(controller) {
            if (sent++ < 40) controller.enqueue(megabyte);
            else controller.close();
          },
        }),
        duplex: "half",
      } as RequestInit),
    );
    expect(response.status).toBe(400);
    expect(sent).toBeLessThan(10);
    expect(loadSetup).not.toHaveBeenCalled();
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
      text("Rent is your largest budget item."),
    );
    const { ask } = await route(model);
    const thread = [
      { role: "user", content: "Hi" },
      { role: "assistant", content: "Hello." },
      { role: "user", content: QUESTION },
    ];
    expect(await ask({ messages: thread })).toEqual({
      status: 200,
      body: { answer: "Rent is your largest budget item." },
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
          text: expect.stringMatching(
            /^You answer a household's .*"typed…" key/s,
          ),
        },
        {
          type: "text",
          text: expect.stringMatching(/^<glossary>\n.*- Retirement budget: /s),
        },
        {
          type: "text",
          text: expect.stringMatching(/^Ledgr's pages:\n- Dashboard: /),
          cache_control: { type: "ephemeral" },
        },
        {
          type: "text",
          text: expect.stringMatching(
            /^Today is \d{4}-\d{2}-\d{2}.*typedRetirement: "Early plan"; budget: none active/s,
          ),
        },
      ],
    });
  });

  it("after running the tools it asks for as the signed-in person", async () => {
    const { model, requests } = scriptedModel(
      toolCalls("budget"),
      text("The budget comes to {f1} a year."),
    );
    const { ask } = await route(model);
    expect((await ask(question)).body).toEqual({
      answer: expect.stringMatching(
        /^The budget comes to \$[\d,]+\.\d\d in today's dollars a year\.$/,
      ),
    });
    expect(requests[1]?.messages.at(-1)).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          tool_use_id: "call_0",
          content: expect.stringContaining("› Rent"),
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
        {
          tool_use_id: "call_0",
          content: expect.stringContaining('"topic":"budget"'),
        },
        { tool_use_id: "call_1", content: expect.stringContaining("netPay") },
        { is_error: true, content: expect.stringContaining("limit") },
      ],
    });
  });

  it("with the same bytes up to the cache breakpoint for every question", async () => {
    const { model, requests } = scriptedModel(
      toolCalls("budget"),
      text("Rent is in the budget."),
      text("Your take-home is on the Paycheck page."),
    );
    const { ask } = await route(model);
    await ask(question);
    await ask({
      messages: [{ role: "user", content: "What do we take home a month?" }],
    });
    expect(requests).toHaveLength(3);
    // Render order: tools, then system; the breakpoint ends system[2].
    const prefix = (r: ModelRequest) =>
      JSON.stringify([r.tools, r.system.slice(0, 3)]);
    const first = requests[0];
    if (!first) throw new Error("no request");
    for (const request of requests) {
      expect(prefix(request)).toBe(prefix(first));
      expect(request.cache_control).toEqual({ type: "ephemeral" });
      expect(request.system.map((b) => b.cache_control)).toEqual([
        undefined,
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
    const { model } = scriptedModel({
      ...text("Rent is in the budget."),
      usage,
    });
    const { ask } = await route(model);
    await ask(question);
    expect(log).toHaveBeenCalledWith("info", "chat_model_usage", {
      input: 120,
      output: 40,
      cacheRead: 9000,
      cacheWrite: 0,
    });
  });

  it("asking once for a new answer when a number isn't Ledgr's, naming it", async () => {
    const { model, requests } = scriptedModel(
      text("Rent is $2,000, about 12% of pay."),
      text("Rent is in the budget."),
    );
    const { send } = await route(model);
    const events = await eventsOf(await send(question));
    expect(events.at(-1)).toEqual({
      type: "answer",
      answer: "Rent is in the budget.",
    });
    expect(events.some((e) => e.type === "discard")).toBe(true);
    expect(requests[1]?.messages.slice(-2)).toEqual([
      {
        role: "assistant",
        content: text("Rent is $2,000, about 12% of pay.").content,
      },
      {
        role: "user",
        content: expect.stringMatching(
          /^Ledgr's answer check .*"\$2,000" isn't a figure Ledgr sent/,
        ),
      },
    ]);
    expect(log).toHaveBeenCalledWith("info", "chat_answer_check", {
      attempt: 1,
      passed: false,
      rule: "unsourcedNumber",
      keys: [],
      number: "dollar",
    });
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/Rent|2,000|12%/);
  });

  it("giving what Ledgr shows when the new answer fails too", async () => {
    const { model, requests } = scriptedModel(
      toolCalls("budget"),
      text("Rent is $2,000."),
      text("Rent is $2,100."),
    );
    const { ask } = await route(model);
    const { body } = await ask(question);
    expect(requests).toHaveLength(3);
    expect(JSON.stringify(body)).toMatch(
      /^\{"answer":"I couldn't check my answer against Ledgr's figures/,
    );
    // Ledgr's own figures are listed with their labels; the model's $2,100 never is.
    expect(JSON.stringify(body)).not.toMatch(/2,100/);
    expect(JSON.stringify(body)).toMatch(
      /Essential item amount( \([^)]*\))?: \$2,000/,
    );
    expect(JSON.stringify(body)).not.toMatch(/no page sentence/);
  });

  it("saying an answer was cut off at the length cap", async () => {
    const { model } = scriptedModel({
      stop_reason: "max_tokens",
      content: [{ type: "text", text: "Rent is in the budget, and" }],
    });
    const { ask } = await route(model);
    expect((await ask(question)).body).toEqual({
      answer: `Rent is in the budget, and\n\n${CUT_OFF_NOTE}`,
    });
  });

  it("counting explain calls apart from the data calls, two a question", async () => {
    const { model, requests } = scriptedModel(
      toolCalls("explain_ledgr", "explain_ledgr", "explain_ledgr", "budget"),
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
        {
          tool_use_id: "call_3",
          content: expect.stringContaining('"topic":"budget"'),
        },
      ],
    });
  });

  it("telling the model when a round asks only past the explain cap", async () => {
    const { model, requests } = scriptedModel(
      toolCalls("explain_ledgr", "explain_ledgr"),
      toolCalls("explain_ledgr"),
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
      content: [{ content: expect.stringContaining("explain_ledgr") }],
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
        throw apiError(400, "invalid_request_error", {
          message: `bad request about ${QUESTION}`,
        });
      }),
    };
    const failed = await (await route(failing)).ask(question);
    expect(failed).toEqual({
      status: 200,
      body: { error: expect.any(String) },
    });
    expect(JSON.stringify(failed)).not.toContain("Rent");
    expect(log).toHaveBeenCalledWith("warn", "chat_model_failed", {
      cause: "refusedRequest",
      status: 400,
      type: "invalid_request_error",
      code: null,
      requestId: "req_invented",
    });
    expect(JSON.stringify(log.mock.calls)).not.toContain("Rent");

    const { model } = scriptedModel({ stop_reason: "refusal", content: [] });
    expect((await (await route(model)).ask(question)).body).toEqual({
      error: "The chat couldn't answer that question.",
    });
  });

  it("telling an admin what to check, and anyone else to ask one", async () => {
    const failure = apiError(401, "authentication_error");
    const failing: ChatModel = {
      create: vi.fn(async () => {
        throw failure;
      }),
    };
    const told = async (session: Context["session"]) =>
      (await (await route(failing, { session })).ask(question)).body;
    expect(await told(adminSession)).toEqual({
      error: CHAT_FAILURE_SAYS.key.says,
    });
    expect(await told(viewerSession)).toEqual({ error: ASK_THE_ADMIN });
  });
});

describe("POST /api/chat streams the reply as it is written", () => {
  it("in pieces, before the answer that replaces them", async () => {
    const reply = "You spend each month on Rent, then on food, then on fuel.";
    const { model } = scriptedModel(text(reply));
    const { send } = await route(model);
    const response = await send(question);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(CHAT_STREAM_TYPE);
    expect(response.headers.get("Cache-Control")).toBe(
      "no-cache, no-transform",
    );
    expect(response.headers.get("X-Accel-Buffering")).toBe("no");
    const events = await eventsOf(response);
    expect(events.filter((e) => e.type === "text").length).toBeGreaterThan(5);
    expect(events.at(-1)).toEqual({ type: "answer", answer: reply });
    expect(reply.startsWith(shownAfter(events).at(-2) ?? "?")).toBe(true);
  });

  it("never showing part of an account number", async () => {
    const { model } = scriptedModel(
      text("Card 4111 1111 1111 1111 is paid off."),
    );
    const { send } = await route(model);
    const events = await eventsOf(await send(question));
    for (const shown of shownAfter(events))
      expect("Card [number hidden] is paid off.".startsWith(shown)).toBe(true);
    expect(JSON.stringify(events)).not.toMatch(/\d/);
  });

  it("taking back what a round wrote before asking for a tool", async () => {
    const preamble: Reply = {
      stop_reason: "tool_use",
      content: [
        { type: "text", text: "Checking the budget." },
        { type: "tool_use", id: "call_0", name: "budget", input: {} },
      ],
    };
    const { model, requests } = scriptedModel(
      preamble,
      text("The budget comes to {f1} for the household."),
    );
    const { send } = await route(model);
    const events = await eventsOf(await send(question));
    const types = events.map((e) => e.type);
    expect(types.filter((t) => t === "discard")).toHaveLength(1);
    const after = events.slice(types.indexOf("discard") + 1);
    // Each cite is shown rendered, never as its id.
    for (const shown of shownAfter(after)) expect(shown).not.toMatch(/\{|f1/);
    expect(shownAfter(after).at(-2)).toMatch(/^The budget comes to \$[\d,]+/);
    // The model gets its own blocks back, unmasked and whole.
    expect(requests[1]?.messages.at(-2)).toEqual({
      role: "assistant",
      content: preamble.content,
    });
  });

  it("ending in an error when the model declines part way", async () => {
    const { model } = scriptedModel({
      stop_reason: "refusal",
      content: [{ type: "text", text: "Here is how you would" }],
    });
    const { send } = await route(model);
    expect((await eventsOf(await send(question))).at(-1)).toEqual({
      type: "error",
      error: "The chat couldn't answer that question.",
    });
    expect(model.create).toHaveBeenCalledTimes(1);
  });

  it("with room for a long reply, within the model's own cap", async () => {
    for (const [maxTokens, sent] of [
      [null, 64_000],
      [128_000, 64_000],
      [32_000, 32_000],
    ] as const) {
      const { model, requests } = scriptedModel(text("Done."));
      const { ask } = await route(model, { maxTokens });
      await ask(question);
      expect(requests[0]?.max_tokens, String(maxTokens)).toBe(sent);
    }
  });

  it("pinging while the model is quiet", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    cleanups.push(() => vi.useRealTimers());
    let finish: (reply: Reply) => void = () => {};
    const model: ChatModel = {
      create: vi.fn<ChatModel["create"]>(
        () => new Promise((resolve) => (finish = resolve)),
      ),
    };
    const { send } = await route(model);
    const response = await send(question);
    await vi.waitFor(() => expect(model.create).toHaveBeenCalled());
    vi.advanceTimersByTime(STREAM_PING_MS * 2);
    finish(text("Done."));
    expect((await eventsOf(response)).map((e) => e.type)).toEqual([
      "ping",
      "ping",
      "answer",
    ]);
  });

  it("stopping the model, and asking no more, once the person leaves", async () => {
    let signal: AbortSignal | undefined;
    const model: ChatModel = {
      create: vi.fn<ChatModel["create"]>((_, stream) => {
        signal = stream.signal;
        return new Promise((_resolve, reject) => {
          stream.signal?.addEventListener("abort", () =>
            reject(new Error("aborted")),
          );
        });
      }),
    };
    const { send } = await route(model);
    const response = await send(question);
    await vi.waitFor(() => expect(model.create).toHaveBeenCalled());
    await response.body?.cancel();
    expect(signal?.aborted).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(model.create).toHaveBeenCalledTimes(1);
    expect(log).not.toHaveBeenCalledWith(
      "warn",
      "chat_model_failed",
      expect.anything(),
    );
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
      source: { kind: "household" },
    });
    const post = async () => {
      const response = await POST(
        new Request("http://localhost/api/chat", {
          method: "POST",
          body: JSON.stringify(question),
        }),
      );
      return settle(response);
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
    const { model, requests } = scriptedModel(text("Rent is in the budget."));
    claudeModel.mockReturnValue(model);
    expect(await post()).toEqual({
      status: 200,
      body: { answer: "Rent is in the budget." },
    });
    expect(claudeModel).toHaveBeenCalledWith(KEY);
    expect(requests[0]).toMatchObject({
      model: "claude-sonnet-5-5",
      output_config: { effort: "medium" },
    });
    // A fresh household has no Retirement or Budget profile.
    expect(requests[0]?.system[3]?.text).toMatch(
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
