/**
 * people.create latches the first-admin gate: adding a person sets
 * onboarding_completed true when it is absent or not a boolean, so deleting
 * every person later doesn't reopen createLocalAdmin. A stored false becomes
 * true too once someone can sign in.
 */
import "./setup-mocks";
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { createTestCallerFor, adminSession, seedAppSetting } from "./setup";
import { peopleProcedures } from "@/server/routers/people";
import { settingsRouter } from "@/server/routers/settings";
import { SK_ONBOARDING_COMPLETED } from "@/lib/constants/settings-keys";
import { setupCodeFromLog } from "../helpers/setup-code";

vi.mock("@/lib/auth/password", () => ({
  hashPassword: vi.fn().mockResolvedValue("hashed"),
}));

const createTestCaller = createTestCallerFor({
  ...peopleProcedures,
  settings: settingsRouter,
});

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const firstAdmin = {
  setupCode: setupCodeFromLog(),
  name: "First Admin",
  email: "admin@example.test",
  password: "Latch-test-pass-1",
};

describe("people.create: the first-admin latch", () => {
  // An Authentik-signed-in admin: a session, and no local admin row.
  let t: Ctx;

  const storedFlag = async () =>
    (await t.caller.settings.appSettings.list()).find(
      (s) => s.key === SK_ONBOARDING_COMPLETED,
    )?.value;

  const addPerson = () =>
    t.caller.people.create({
      name: "Robin",
      dateOfBirth: "1985-06-15",
      isPrimaryUser: true,
    });

  beforeEach(async () => {
    t = await createTestCaller(adminSession);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    t.cleanup();
  });

  it("sets the flag on the first person, and the gate stays closed once they're deleted", async () => {
    expect(await storedFlag()).toBeUndefined();
    const person = await addPerson();
    expect(await storedFlag()).toBe(true);

    await t.caller.people.delete({ id: person.id });
    expect(await t.caller.people.list()).toHaveLength(0);
    expect(await t.caller.settings.getFirstRunState()).toEqual({
      adminNeeded: false,
    });
    await expect(
      t.caller.settings.createLocalAdmin(firstAdmin),
    ).rejects.toThrow(/already exists, or onboarding is complete/);
  });

  it("replaces a stored flag that isn't a boolean", async () => {
    seedAppSetting(t.db, SK_ONBOARDING_COMPLETED, "true");
    await addPerson();
    expect(await storedFlag()).toBe(true);
  });

  it.each(["a local admin exists", "Authentik is configured"])(
    "turns a stored false to true once %s",
    async (way) => {
      seedAppSetting(t.db, SK_ONBOARDING_COMPLETED, false);
      if (way === "Authentik is configured")
        vi.stubEnv(
          "AUTH_AUTHENTIK_ISSUER",
          "https://auth.example.test/o/ledgr/",
        );
      else await t.caller.settings.createLocalAdmin(firstAdmin);
      await addPerson();
      expect(await storedFlag()).toBe(true);
    },
  );

  it("leaves a stored false while nobody could sign in: the gate stays open", async () => {
    vi.stubEnv("AUTH_AUTHENTIK_ISSUER", "");
    seedAppSetting(t.db, SK_ONBOARDING_COMPLETED, false);
    await addPerson();
    expect(await storedFlag()).toBe(false);
    expect(await t.caller.settings.getFirstRunState()).toEqual({
      adminNeeded: true,
    });
  });
});
