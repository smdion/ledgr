/**
 * The chat's settings (Q-CHAT-NOW, Q-CHAT-L1, Q-CHAT-L4-UX,
 * Q-CHAT-MODEL-PICKER): the Anthropic key in an encrypted api_connections
 * row, saved and removed by an admin; on/off, the caps and the model choice
 * as shaped app settings; the status, which never carries the key. The
 * readers that take every api_connections row leave the key's row alone.
 * The Models API is a stub: no call leaves the test.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { encryptStringWithKey } from "@/lib/crypto-envelope";
import { encryptJson } from "@/lib/crypto";
import { createTestCallerFor, viewerSession } from "./setup";
import * as schema from "@/lib/db/schema";
import { chatRouter } from "@/server/routers/chat";
import { settingsRouter } from "@/server/routers/settings";
import { getAnthropicApiKey } from "@/lib/anthropic/connection";
import { loadChatSettings } from "@/server/data/chat-settings";
import { DEFAULT_CHAT_MODEL } from "@/lib/config/chat-models";
import { upsertSetting } from "@/server/data/settings";
import { dropMappingsTo } from "@/server/data/delete-references";
import { shiftStoredColumnSettings } from "@/server/data/column-settings";
import { clearUnmappedPulledBalances } from "@/server/services/sync/apply-pull-mapping";

/** What the stubbed Models API lists, or the error it throws. */
const api = vi.hoisted(() => ({
  models: [] as unknown[],
  fails: false,
  calls: 0,
}));
vi.mock("@anthropic-ai/sdk", () => ({
  default: class {
    models = {
      list: async function* () {
        api.calls += 1;
        if (api.fails)
          throw Object.assign(new Error("no answer"), { status: 529 });
        yield* api.models;
      },
    };
  },
}));

const supported = (...levels: string[]) => ({
  effort: {
    supported: levels.length > 0,
    ...Object.fromEntries(
      ["low", "medium", "high", "xhigh", "max"].map((level) => [
        level,
        { supported: levels.includes(level) },
      ]),
    ),
  },
});
const listed = (id: string, name: string, capabilities: unknown) => ({
  id,
  display_name: name,
  max_tokens: 64_000,
  capabilities,
});

const createTestCaller = createTestCallerFor({
  chat: chatRouter,
  settings: settingsRouter,
});

const KEY = "sk-invented-chat-key-0001";

describe("chat settings", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  const caller = () => ctx.caller;
  const keyRow = async () =>
    (
      await ctx.rawDb
        .select()
        .from(schema.apiConnections)
        .where(eq(schema.apiConnections.service, "anthropic"))
    )[0];

  beforeAll(async () => {
    ctx = await createTestCaller();
  });
  afterAll(() => ctx.cleanup());

  it("is unavailable with no key, with the defaults in place", async () => {
    expect(await caller().chat.getStatus()).toEqual({
      credentials: "none",
      available: false,
    });
    expect(await loadChatSettings(ctx.rawDb)).toEqual({
      enabled: true,
      allowedModels: [DEFAULT_CHAT_MODEL],
      model: DEFAULT_CHAT_MODEL,
      effort: "medium",
      dailyQuestionCap: 50,
      toolCallCap: 8,
    });
  });

  it("refuses a blank key and stores nothing", async () => {
    await expect(caller().chat.saveKey({ apiKey: "   " })).rejects.toThrow();
    expect(await keyRow()).toBeUndefined();
  });

  it("stores the key encrypted, reads it back, and chat is available", async () => {
    await caller().chat.saveKey({ apiKey: ` ${KEY} ` });
    const row = await keyRow();
    expect(row).toBeDefined();
    expect(JSON.stringify(row)).not.toContain(KEY);
    expect(await getAnthropicApiKey(ctx.rawDb)).toBe(KEY);
    const status = await caller().chat.getStatus();
    expect(status).toEqual({ credentials: "ok", available: true });
    expect(JSON.stringify(status)).not.toContain(KEY);
  });

  it("a second save replaces the key in the one row", async () => {
    await caller().chat.saveKey({ apiKey: `${KEY}-b` });
    expect(await getAnthropicApiKey(ctx.rawDb)).toBe(`${KEY}-b`);
    await caller().chat.saveKey({ apiKey: KEY });
    const rows = await ctx.rawDb
      .select()
      .from(schema.apiConnections)
      .where(eq(schema.apiConnections.service, "anthropic"));
    expect(rows).toHaveLength(1);
  });

  it("is hidden while chat is off, with the key kept", async () => {
    await caller().settings.appSettings.upsert({
      key: "chat_enabled",
      value: false,
    });
    expect(await caller().chat.getStatus()).toEqual({
      credentials: "ok",
      available: false,
    });
    await caller().settings.appSettings.upsert({
      key: "chat_enabled",
      value: true,
    });
    expect((await caller().chat.getStatus()).available).toBe(true);
  });

  it("is hidden on a demo server, with the key kept", async () => {
    const saved = process.env.DEMO_ONLY;
    process.env.DEMO_ONLY = "true";
    try {
      expect(await caller().chat.getStatus()).toEqual({
        credentials: "ok",
        available: false,
      });
    } finally {
      if (saved === undefined) delete process.env.DEMO_ONLY;
      else process.env.DEMO_ONLY = saved;
    }
    expect((await caller().chat.getStatus()).available).toBe(true);
  });

  it("checks each chat setting's shape on write and reads it back", async () => {
    const upsert = (key: string, value: unknown) =>
      caller().settings.appSettings.upsert({ key, value: value as never });
    await expect(upsert("chat_enabled", "yes")).rejects.toThrow(/Invalid/);
    // The model choice has its own procedures.
    for (const key of ["chat_model", "chat_allowed_models", "chat_effort"])
      await expect(upsert(key, "claude-sonnet-5-5")).rejects.toThrow(
        /Chat card/,
      );
    for (const cap of ["chat_daily_question_cap", "chat_tool_call_cap"]) {
      await expect(upsert(cap, 0)).rejects.toThrow(/Invalid/);
      await expect(upsert(cap, 2.5)).rejects.toThrow(/Invalid/);
      await expect(upsert(cap, "10")).rejects.toThrow(/Invalid/);
    }
    await upsert("chat_daily_question_cap", 20);
    await upsert("chat_tool_call_cap", 4);
    expect(await caller().chat.getSettings()).toMatchObject({
      enabled: true,
      dailyQuestionCap: 20,
      toolCallCap: 4,
    });
  });

  it("reads a stored value that doesn't fit as its default", async () => {
    await upsertSetting(ctx.rawDb, "chat_tool_call_cap", "many");
    expect((await loadChatSettings(ctx.rawDb)).toolCallCap).toBe(8);
    // A model outside the allowed list never reads as the one in use.
    await upsertSetting(ctx.rawDb, "chat_model", "claude-older-model");
    expect((await loadChatSettings(ctx.rawDb)).model).toEqual(
      DEFAULT_CHAT_MODEL,
    );
    await caller().settings.appSettings.upsert({
      key: "chat_tool_call_cap",
      value: 4,
    });
  });

  it("lists the live models, each with the efforts it takes", async () => {
    api.models = [
      listed("claude-new-1", "Claude New", supported("low", "high", "max")),
      listed("claude-small-1", "Claude Small", null),
      { display_name: "no id" },
    ];
    expect(await caller().chat.listModels()).toEqual({
      models: [
        {
          id: "claude-new-1",
          name: "Claude New",
          efforts: ["low", "high", "max"],
          maxTokens: 64_000,
        },
        {
          id: "claude-small-1",
          name: "Claude Small",
          efforts: [],
          maxTokens: 64_000,
        },
      ],
    });
    // A listed model isn't allowed until an admin ticks it.
    expect((await loadChatSettings(ctx.rawDb)).allowedModels).toEqual([
      DEFAULT_CHAT_MODEL,
    ]);
  });

  it("allows, uses and sets the effort of a listed model", async () => {
    const chat = caller().chat;
    await expect(chat.setModel({ id: "claude-new-1" })).rejects.toThrow(
      /Allow that model/,
    );
    await expect(
      chat.setAllowedModels({ ids: ["claude-sonnet-5-5", "claude-unlisted"] }),
    ).rejects.toThrow(/doesn't list/);
    await chat.setAllowedModels({
      ids: ["claude-sonnet-5-5", "claude-new-1", "claude-small-1"],
    });
    await chat.setModel({ id: "claude-new-1" });
    // It doesn't take medium, the default: no effort is sent.
    expect((await chat.getSettings()).effort).toBeNull();
    await expect(chat.setEffort({ effort: "medium" })).rejects.toThrow(
      /doesn't take/,
    );
    await chat.setEffort({ effort: "high" });
    expect(await chat.getSettings()).toMatchObject({
      model: { id: "claude-new-1", maxTokens: 64_000 },
      effort: "high",
    });
    await expect(
      chat.setAllowedModels({ ids: ["claude-sonnet-5-5"] }),
    ).rejects.toThrow(/Choose another model/);
    // The stored effort stays through a model that has none.
    await chat.setModel({ id: "claude-small-1" });
    expect((await chat.getSettings()).effort).toBeNull();
    await chat.setModel({ id: "claude-sonnet-5-5" });
    expect((await chat.getSettings()).effort).toBe("high");
    await chat.setModel({ id: "claude-new-1" });
  });

  it("keeps the current choice when the list can't be fetched", async () => {
    api.fails = true;
    try {
      const chat = caller().chat;
      const before = await chat.getSettings();
      expect(await chat.listModels()).toEqual({ models: null });
      await expect(
        chat.setAllowedModels({ ids: ["claude-new-1", "claude-other"] }),
      ).rejects.toThrow(/no model was added/);
      expect(await chat.getSettings()).toEqual(before);
      // Unticking needs no list.
      await chat.setAllowedModels({ ids: ["claude-new-1"] });
      expect((await chat.getSettings()).allowedModels).toHaveLength(1);
      await chat.setAllowedModels({ ids: ["claude-new-1"] });
    } finally {
      api.fails = false;
    }
  });

  it("asks Anthropic for no list on a demo server", async () => {
    const saved = process.env.DEMO_ONLY;
    process.env.DEMO_ONLY = "true";
    const calls = api.calls;
    try {
      const { listModels } = caller().chat;
      await listModels().then(
        (got) => expect(got).toEqual({ models: null }),
        () => {},
      );
      expect(api.calls).toBe(calls);
    } finally {
      if (saved === undefined) delete process.env.DEMO_ONLY;
      else process.env.DEMO_ONLY = saved;
    }
  });

  it("only an admin saves or removes the key; a viewer reads the status", async () => {
    const viewer = await createTestCaller(viewerSession);
    try {
      await viewer.caller.chat.saveKey({ apiKey: KEY }).then(
        () => expect.unreachable(),
        (e: { code?: string }) => expect(e.code).toBe("FORBIDDEN"),
      );
      await viewer.caller.chat.removeKey().then(
        () => expect.unreachable(),
        (e: { code?: string }) => expect(e.code).toBe("FORBIDDEN"),
      );
      await viewer.caller.chat.getSettings().then(
        () => expect.unreachable(),
        (e: { code?: string }) => expect(e.code).toBe("FORBIDDEN"),
      );
      await viewer.caller.chat.listModels().then(
        () => expect.unreachable(),
        (e: { code?: string }) => expect(e.code).toBe("FORBIDDEN"),
      );
      const status = await viewer.caller.chat.getStatus();
      expect(Object.keys(status).sort()).toEqual(["available", "credentials"]);
      expect(JSON.stringify(status)).not.toContain(KEY);
    } finally {
      viewer.cleanup();
    }
  });

  it("the readers of every api_connections row leave the key's row alone", async () => {
    const before = await keyRow();
    await dropMappingsTo(ctx.rawDb, { assetId: 1 });
    await clearUnmappedPulledBalances(ctx.rawDb);
    await shiftStoredColumnSettings(ctx.rawDb, 1, 0, 1);
    expect(await keyRow()).toEqual(before);
    const listed = await caller().settings.apiConnections.list();
    const row = listed.find((r) => r.service === "anthropic");
    expect(row).toMatchObject({
      accountMappings: null,
      linkedProfileId: null,
      linkedColumnIndex: null,
    });
    expect(JSON.stringify(listed)).not.toContain(KEY);
    expect(await getAnthropicApiKey(ctx.rawDb)).toBe(KEY);
  });

  it("a saved key it can't read reads as not set up, and a save replaces it", async () => {
    const unreadable = [
      encryptStringWithKey(randomBytes(32), JSON.stringify({ apiKey: KEY })),
      { apiKey: KEY },
      encryptJson({ apiKey: "" }),
    ];
    for (const config of unreadable) {
      await ctx.rawDb
        .update(schema.apiConnections)
        .set({ config: config as never })
        .where(eq(schema.apiConnections.service, "anthropic"));
      expect(await getAnthropicApiKey(ctx.rawDb)).toBeNull();
      expect(await caller().chat.getStatus()).toEqual({
        credentials: "unreadable",
        available: false,
      });
    }
    await caller().chat.saveKey({ apiKey: KEY });
    expect(await getAnthropicApiKey(ctx.rawDb)).toBe(KEY);
  });

  it("removing the key makes chat unavailable", async () => {
    await caller().chat.removeKey();
    expect(await keyRow()).toBeUndefined();
    expect(await getAnthropicApiKey(ctx.rawDb)).toBeNull();
    expect(await caller().chat.getStatus()).toEqual({
      credentials: "none",
      available: false,
    });
  });
});
