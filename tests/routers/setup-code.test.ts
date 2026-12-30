/**
 * The one-time setup code (src/server/data/setup-code.ts): the first admin is
 * created only with the code in the server's log, on every way the first-admin
 * gate opens, and an install that has an admin never makes one.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import * as limiter from "@/lib/rate-limit";
import { log } from "@/lib/logger";
import { settleFirstRunGate } from "@/server/data/first-run";
import { settingsRouter } from "@/server/routers/settings";
import { versionRouter } from "@/server/routers/version";
import { createTestCallerFor, seedPerson, viewerSession } from "./setup";

vi.mock("@/lib/logger", () => ({ log: vi.fn(), logWarnOnce: vi.fn() }));
vi.mock("@/lib/auth/password", () => ({
  hashPassword: vi.fn().mockResolvedValue("hashed"),
}));

const createTestCaller = createTestCallerFor({
  settings: settingsRouter,
  version: versionRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const person = {
  name: "First Admin",
  email: "first@example.test",
  password: "Setup-code-pass-1",
};
const WRONG = "0000-0000-0000-0000";

/** Every code the server logged, oldest first. */
const loggedCodes = (): string[] =>
  vi
    .mocked(log)
    .mock.calls.filter(([, event]) => event === "setup_code")
    .map(([, , data]) => String(data?.code));

const admins = (ctx: Ctx) => ctx.db.select().from(schema.localAdmins).all();
const create = (ctx: Ctx, setupCode: string, email = person.email) =>
  ctx.caller.settings.createLocalAdmin({ ...person, email, setupCode });
const wrongCode = {
  code: "BAD_REQUEST",
  message: expect.stringMatching(/isn't the setup code/),
};

/** A server restart: the process's memory goes, the database stays. */
const restart = () => {
  globalThis.ledgrSetupCode = undefined;
};

let ctx: Ctx;
beforeEach(async () => {
  vi.stubEnv("AUTH_AUTHENTIK_ISSUER", "");
  vi.mocked(log).mockClear();
  restart();
  ctx = await createTestCaller(null);
});
afterEach(() => {
  ctx.cleanup();
  vi.unstubAllEnvs();
});

describe("creating the first admin", () => {
  it("takes only the logged code, and only once", async () => {
    await ctx.caller.settings.getFirstRunState();
    const [code] = loggedCodes();
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){3}[0-9A-HJKMNP-TV-Z]{4}$/);

    for (const wrong of [WRONG, "-", code!.slice(0, -1), `${code}0`])
      await expect(create(ctx, wrong), wrong).rejects.toMatchObject(wrongCode);
    await expect(create(ctx, "")).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect(admins(ctx)).toHaveLength(0);

    await create(ctx, code!);
    expect(admins(ctx)).toHaveLength(1);
    await expect(create(ctx, code!)).rejects.toThrow(/already exists/);
    expect(globalThis.ledgrSetupCode).toBeUndefined();
  });

  it("takes the code in lower case, with spaces or without dashes", async () => {
    await ctx.caller.settings.getFirstRunState();
    const typed = ` ${loggedCodes()[0]!.toLowerCase().replaceAll("-", " ")} `;
    await create(ctx, typed);
    expect(admins(ctx)).toHaveLength(1);
  });

  it("asks a person already signed in through Authentik for it too", async () => {
    vi.stubEnv("AUTH_AUTHENTIK_ISSUER", "https://auth.example.test/o/ledgr/");
    const viewer = await createTestCaller(viewerSession);
    try {
      await expect(create(viewer, WRONG)).rejects.toMatchObject(wrongCode);
      expect(admins(viewer)).toHaveLength(0);
    } finally {
      viewer.cleanup();
    }
  });

  it("creates one admin when two people send the right code at once", async () => {
    await ctx.caller.settings.getFirstRunState();
    const [code] = loggedCodes();
    const results = await Promise.allSettled([
      create(ctx, code!),
      create(ctx, code!, "second@example.test"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(admins(ctx)).toHaveLength(1);
  });

  it("limits the tries: the 61st request in a minute is refused, the right code too", async () => {
    const actual = await vi.importActual<typeof limiter>("@/lib/rate-limit");
    vi.mocked(limiter.rateLimit).mockImplementation(actual.rateLimit);
    // Headers are mocked, so every caller's address is "unknown".
    actual.clearRateLimit("public:unknown");
    try {
      for (let i = 0; i < 60; i++)
        await expect(create(ctx, WRONG)).rejects.toMatchObject(wrongCode);
      await expect(create(ctx, loggedCodes()[0]!)).rejects.toMatchObject({
        code: "TOO_MANY_REQUESTS",
      });
      expect(admins(ctx)).toHaveLength(0);
    } finally {
      actual.clearRateLimit("public:unknown");
      vi.mocked(limiter.rateLimit).mockReturnValue({
        success: true,
        remaining: 999,
        firstExceedance: false,
      });
    }
  });
});

describe("where the code is", () => {
  it("is in the log once per start, and in no answer or stored setting", async () => {
    const answers = [
      await ctx.caller.settings.getFirstRunState(),
      await ctx.caller.settings.getFirstRunState(),
      await create(ctx, WRONG).catch((e: unknown) => String(e)),
    ];
    expect(loggedCodes()).toHaveLength(1);
    const plain = globalThis.ledgrSetupCode!;
    const stored = ctx.db.select().from(schema.appSettings).all();
    const told = JSON.stringify([answers, stored]).replaceAll("-", "");
    expect(told).not.toContain(plain);
  });

  it("is a new one after a restart, and the old one stops working", async () => {
    await ctx.caller.settings.getFirstRunState();
    restart();
    await ctx.caller.settings.getFirstRunState();
    const [lost, now] = loggedCodes();
    expect(now).not.toBe(lost);
    await expect(create(ctx, lost!)).rejects.toMatchObject(wrongCode);
    await create(ctx, now!);
    expect(admins(ctx)).toHaveLength(1);
  });
});

describe("which installs make one", () => {
  const seedAdmin = () =>
    ctx.db
      .insert(schema.localAdmins)
      .values({ email: "admin@test.local", passwordHash: "hash", name: "A" })
      .run();

  it.each([
    ["with a local admin", () => void seedAdmin()],
    [
      "set up through Authentik, with no local admin",
      () => {
        vi.stubEnv(
          "AUTH_AUTHENTIK_ISSUER",
          "https://auth.example.test/o/ledgr/",
        );
        ctx.db
          .insert(schema.appSettings)
          .values({ key: "onboarding_completed", value: true })
          .run();
      },
    ],
    ["that is a demo-only server", () => void vi.stubEnv("DEMO_ONLY", "true")],
  ])("not one %s", async (_install, arrange) => {
    arrange();
    await ctx.caller.settings.getFirstRunState();
    expect(loggedCodes()).toEqual([]);
  });

  it("not one whose restored backup leaves its admin signing in", async () => {
    seedAdmin();
    await settleFirstRunGate(ctx.rawDb, "restore");
    expect(loggedCodes()).toEqual([]);
  });

  it("one whose restored backup leaves nobody able to sign in, and its code works", async () => {
    await seedPerson(ctx.db, "Robin");
    await settleFirstRunGate(ctx.rawDb, "restore");
    const [code] = loggedCodes();
    await expect(create(ctx, WRONG)).rejects.toMatchObject(wrongCode);
    await create(ctx, code!);
    expect(admins(ctx)).toHaveLength(1);
  });
});
