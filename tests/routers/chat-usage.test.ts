/**
 * The chat's per-person daily question cap (chat_usage): the decision on
 * its own, then the one-step check and count on the database, where two
 * questions racing at the cap let exactly one through. The setting is never
 * listed and isn't household data that a reset clears.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { createTestCallerFor, viewerSession } from "./setup";
import * as schema from "@/lib/db/schema";
import { settingsRouter } from "@/server/routers/settings";
import { consumeChatQuestion, nextChatUsage } from "@/server/data/chat-usage";
import { upsertSetting } from "@/server/data/settings";
import { DATA_SETTING_KEYS } from "@/lib/constants/settings-keys";

const createTestCaller = createTestCallerFor({ settings: settingsRouter });

const DAY = "2026-03-07";
const NEXT_DAY = "2026-03-08";

describe("nextChatUsage", () => {
  it("starts a person at one question", () => {
    expect(nextChatUsage(null, DAY, "alex", 3)).toEqual({
      allowed: true,
      used: 1,
      next: { day: DAY, counts: { alex: 1 } },
    });
  });

  it("counts on, keeping everyone else's count, up to the cap", () => {
    const stored = { day: DAY, counts: { alex: 2, sam: 1 } };
    expect(nextChatUsage(stored, DAY, "alex", 3)).toEqual({
      allowed: true,
      used: 3,
      next: { day: DAY, counts: { alex: 3, sam: 1 } },
    });
    expect(
      nextChatUsage({ day: DAY, counts: { alex: 3 } }, DAY, "alex", 3),
    ).toEqual({ allowed: false, used: 3, next: null });
  });

  it("refuses at a cap lowered below today's count", () => {
    expect(
      nextChatUsage({ day: DAY, counts: { alex: 5 } }, DAY, "alex", 3),
    ).toEqual({ allowed: false, used: 5, next: null });
  });

  it("replaces another day's map with a fresh one", () => {
    const stored = { day: DAY, counts: { alex: 3, sam: 2 } };
    expect(nextChatUsage(stored, NEXT_DAY, "alex", 3)).toEqual({
      allowed: true,
      used: 1,
      next: { day: NEXT_DAY, counts: { alex: 1 } },
    });
  });

  it("reads a stored value that doesn't fit as no questions yet", () => {
    for (const stored of [
      "many",
      { day: DAY },
      { day: DAY, counts: { alex: -1 } },
    ])
      expect(nextChatUsage(stored, DAY, "alex", 3).next).toEqual({
        day: DAY,
        counts: { alex: 1 },
      });
  });

  it("counts an id named like an object property as its own person", () => {
    const first = nextChatUsage(null, DAY, "__proto__", 1);
    expect(first.allowed).toBe(true);
    expect(nextChatUsage(first.next, DAY, "__proto__", 1).allowed).toBe(false);
    expect(nextChatUsage(first.next, DAY, "constructor", 1).allowed).toBe(true);
  });
});

describe("consumeChatQuestion", () => {
  let ctx: Awaited<ReturnType<typeof createTestCaller>>;
  const stored = async () =>
    (
      await ctx.rawDb
        .select()
        .from(schema.appSettings)
        .where(eq(schema.appSettings.key, "chat_usage"))
    ).map((r) => r.value);

  beforeAll(async () => {
    ctx = await createTestCaller();
  });
  afterAll(() => ctx.cleanup());

  it("counts each question and refuses past the cap, per person", async () => {
    const ask = (userId: string) =>
      consumeChatQuestion(ctx.rawDb, userId, DAY, 2);
    expect(await ask("alex")).toEqual({ allowed: true, used: 1 });
    expect(await ask("alex")).toEqual({ allowed: true, used: 2 });
    expect(await ask("alex")).toEqual({ allowed: false, used: 2 });
    expect(await ask("sam")).toEqual({ allowed: true, used: 1 });
    expect(await stored()).toEqual([{ day: DAY, counts: { alex: 2, sam: 1 } }]);
  });

  it("lets exactly one of two questions racing at the cap through", async () => {
    await upsertSetting(ctx.rawDb, "chat_usage", {
      day: DAY,
      counts: { alex: 1 },
    });
    const results = await Promise.all([
      consumeChatQuestion(ctx.rawDb, "alex", DAY, 2),
      consumeChatQuestion(ctx.rawDb, "alex", DAY, 2),
    ]);
    expect(results.map((r) => r.allowed).sort()).toEqual([false, true]);
    expect(await stored()).toEqual([{ day: DAY, counts: { alex: 2 } }]);
  });

  it("starts the next household day afresh", async () => {
    expect(await consumeChatQuestion(ctx.rawDb, "alex", NEXT_DAY, 2)).toEqual({
      allowed: true,
      used: 1,
    });
    expect(await stored()).toEqual([{ day: NEXT_DAY, counts: { alex: 1 } }]);
  });

  it("is never listed, to an admin or a viewer", async () => {
    const listed = await ctx.caller.settings.appSettings.list();
    expect(listed.map((r) => r.key)).not.toContain("chat_usage");
    const viewer = await createTestCaller(viewerSession);
    try {
      await upsertSetting(viewer.rawDb, "chat_usage", {
        day: DAY,
        counts: { alex: 1 },
      });
      const keys = (await viewer.caller.settings.appSettings.list()).map(
        (r) => r.key,
      );
      expect(keys).not.toContain("chat_usage");
    } finally {
      viewer.cleanup();
    }
  });

  it("refuses an admin write that doesn't fit its shape", async () => {
    await expect(
      ctx.caller.settings.appSettings.upsert({
        key: "chat_usage",
        value: { day: "today", counts: {} },
      }),
    ).rejects.toThrow(/Invalid chat_usage/);
  });

  it("isn't household data a reset clears", () => {
    expect(DATA_SETTING_KEYS).not.toContain("chat_usage");
  });
});
