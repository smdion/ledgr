/**
 * When Ledgr offers its first admin (`firstRunState`): worked out from what is stored now. No
 * local admin exists, and Authentik doesn't sign people in to a household already set up. The
 * setup code guards the offer whenever it is open (setup-code.test.ts).
 */
import "./setup-mocks";
import { describe, it, expect, afterEach, vi } from "vitest";
import { createTestCallerFor, seedAppSetting, seedPerson } from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { settingsRouter } from "@/server/routers/settings";
import { versionRouter } from "@/server/routers/version";
import { setupCodeFromLog } from "../helpers/setup-code";

const createTestCaller = createTestCallerFor({
  settings: settingsRouter,
  version: versionRouter,
});

vi.mock("@/lib/logger", () => ({ log: vi.fn(), logWarnOnce: vi.fn() }));

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const seedLocalAdmin = (ctx: Ctx) =>
  ctx.db
    .insert(schema.localAdmins)
    .values({ email: "admin@test.local", passwordHash: "hash", name: "A" })
    .run();

const offered = async (ctx: Ctx) =>
  (await ctx.caller.settings.getFirstRunState()).adminNeeded;

async function withCtx(fn: (ctx: Ctx) => Promise<void>) {
  const ctx = await createTestCaller();
  try {
    await fn(ctx);
  } finally {
    ctx.cleanup();
  }
}

afterEach(() => vi.unstubAllEnvs());

const AUTHENTIK = "https://auth.example.test/o/ledgr/";

describe("the first admin's offer", () => {
  it.each([
    ["a local admin exists", "", true, true, false],
    ["a local admin exists, with Authentik", AUTHENTIK, true, false, false],
    ["nothing is set up", "", false, false, true],
    ["a person exists and nobody can sign in", "", false, true, true],
    ["Authentik is on and nothing is set up", AUTHENTIK, false, false, true],
    ["Authentik is on and a person exists", AUTHENTIK, false, true, false],
  ])("%s", (_, issuer, admin, person, isOffered) =>
    withCtx(async (ctx) => {
      vi.stubEnv("AUTH_AUTHENTIK_ISSUER", issuer);
      if (admin) seedLocalAdmin(ctx);
      if (person) await seedPerson(ctx.db, "Robin");
      expect(await offered(ctx)).toBe(isOffered);
      // The household is set up once a person exists, whoever can sign in.
      expect(await ctx.caller.settings.getOnboardingStatus()).toEqual({
        complete: person,
      });
    }),
  );

  it.each([true, false])(
    "an older version's stored flag (%s) changes nothing",
    (flag) =>
      withCtx(async (ctx) => {
        seedAppSetting(ctx.db, "onboarding_completed", flag);
        vi.stubEnv("AUTH_AUTHENTIK_ISSUER", "");
        expect(await offered(ctx)).toBe(true);
        seedLocalAdmin(ctx);
        expect(await offered(ctx)).toBe(false);
      }),
  );

  it("is refused by the create itself while it isn't made", () =>
    withCtx(async (ctx) => {
      vi.stubEnv("AUTH_AUTHENTIK_ISSUER", AUTHENTIK);
      await seedPerson(ctx.db, "Robin");
      await expect(
        ctx.caller.settings.createLocalAdmin({
          setupCode: setupCodeFromLog(),
          name: "First Admin",
          email: "admin@example.test",
          password: "Gate-test-pass-1",
        }),
      ).rejects.toThrow(/onboarding is complete/);
      expect(ctx.db.select().from(schema.localAdmins).all()).toEqual([]);
    }));
});

describe("after Reset all data", () => {
  it.each([
    ["isn't made while the local admin survives the reset", "", true, false],
    ["is made with no local admin and no Authentik", "", false, true],
    [
      "is made on an Authentik install: setup starts over",
      AUTHENTIK,
      false,
      true,
    ],
  ])("%s", (_, issuer, admin, isOffered) =>
    withCtx(async (ctx) => {
      vi.stubEnv("AUTH_AUTHENTIK_ISSUER", issuer);
      await seedPerson(ctx.db, "Robin");
      if (admin) seedLocalAdmin(ctx);
      await ctx.caller.version.resetAllData({ confirmation: "delete" });
      expect(await offered(ctx)).toBe(isOffered);
    }),
  );
});

it("a restore of a version from before the local admin existed keeps them", () =>
  withCtx(async (ctx) => {
    vi.stubEnv("AUTH_AUTHENTIK_ISSUER", "");
    await seedPerson(ctx.db, "Robin");
    const version = await ctx.caller.version.create({ name: "no admin" });
    seedLocalAdmin(ctx);
    await ctx.caller.version.restore({ id: version.id });
    expect(ctx.db.select().from(schema.localAdmins).all()).toHaveLength(1);
    expect(await offered(ctx)).toBe(false);
  }));
