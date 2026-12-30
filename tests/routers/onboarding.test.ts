/**
 * Onboarding router tests — getOnboardingStatus, saveSetup's gate (what it
 * stores is in fresh-install-cases.ts, on both databases),
 * getFirstRunState, createLocalAdmin, getOidcStatus.
 */
import "./setup-mocks";
import { vi, describe, it, expect, afterEach } from "vitest";
import {
  createTestCallerFor,
  createViewerSessionWithPermissions,
  seedPerson,
  seedAppSetting,
} from "./setup";
import { PERMISSIONS } from "@/lib/config/permissions";
import { settingsRouter } from "@/server/routers/settings";
import { setupCodeFromLog } from "../helpers/setup-code";
import { withCaller } from "../helpers/with-caller";

const createTestCaller = createTestCallerFor({
  settings: settingsRouter,
});

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

vi.mock("@/lib/auth/password", () => ({
  hashPassword: vi.fn().mockResolvedValue("hashed"),
}));

// ─────────────────────────────────────────────────────────────────────────────
// getOnboardingStatus
// ─────────────────────────────────────────────────────────────────────────────

describe("settings.getOnboardingStatus", () => {
  it("returns { complete: false } on a fresh database", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const result = await caller.settings.getOnboardingStatus();
      expect(result).toEqual({ complete: false });
    });
  });

  it("returns { complete: true } when people exist", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      await seedPerson(db, "Test User", "1990-01-01");
      const result = await caller.settings.getOnboardingStatus();
      expect(result).toEqual({ complete: true });
    });
  });

  it("returns { complete: true } when onboarding_completed setting exists", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedAppSetting(db, "onboarding_completed", true);
      const result = await caller.settings.getOnboardingStatus();
      expect(result).toEqual({ complete: true });
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// saveSetup: who may call it, and the first-admin gate
// ─────────────────────────────────────────────────────────────────────────────

/** The least setup can save: one person and a filing status, every other step skipped. */
const oneSaver: Parameters<
  Awaited<
    ReturnType<typeof createTestCaller>
  >["caller"]["settings"]["saveSetup"]
>[0] = {
  people: [{ name: "Robin", dateOfBirth: "1985-01-01", isPrimaryUser: true }],
  filingStatus: "Single",
  jobs: [],
  savings: [],
  retirement: null,
  taxDataSync: false,
};

describe("settings.saveSetup", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("completes setup", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await caller.settings.saveSetup(oneSaver);
      expect(await caller.settings.getOnboardingStatus()).toEqual({
        complete: true,
      });
    });
  });

  it.each([
    ["signed out", null],
    [
      "from a viewer who holds every permission",
      createViewerSessionWithPermissions([...PERMISSIONS]),
    ],
  ])("is refused %s, and stores nothing", async (_who, session) => {
    const { caller, db, cleanup } = await createTestCaller(session);
    try {
      await expect(caller.settings.saveSetup(oneSaver)).rejects.toThrow();
      const sqliteSchema = await import("@/lib/db/schema-sqlite");
      expect(db.select().from(sqliteSchema.people).all()).toEqual([]);
    } finally {
      cleanup();
    }
  });

  it("refuses a household with nobody in it, and a job for nobody", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await expect(
        caller.settings.saveSetup({ ...oneSaver, people: [] }),
      ).rejects.toThrow();
      await expect(
        caller.settings.saveSetup({
          ...oneSaver,
          jobs: [
            {
              personIndex: 1,
              employerName: "Example Works",
              salary: 85_000,
              payPeriod: "biweekly",
            },
          ],
        }),
      ).rejects.toThrow(/isn't in the list/);
      expect(await caller.settings.getOnboardingStatus()).toEqual({
        complete: false,
      });
    });
  });

  it("is refused once setup is complete", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedAppSetting(db, "onboarding_completed", true);
      await expect(caller.settings.saveSetup(oneSaver)).rejects.toThrow(
        /already saved/,
      );
    });
  });

  it("leaves the first-admin gate open while nobody could sign in", async () => {
    vi.stubEnv("AUTH_AUTHENTIK_ISSUER", "");
    await withCaller(createTestCaller, async ({ caller, db }) => {
      seedAppSetting(db, "onboarding_completed", false);
      await caller.settings.saveSetup(oneSaver);
      expect(await caller.settings.getFirstRunState()).toEqual({
        adminNeeded: true,
      });
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getOidcStatus
// ─────────────────────────────────────────────────────────────────────────────

describe("settings.getOidcStatus", () => {
  it("returns configured: false when env vars are not set", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const result = await caller.settings.getOidcStatus();
      expect(result.configured).toBe(false);
      expect(result.reachable).toBe(false);
      expect(result.issuer).toBeNull();
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getFirstRunState (public: /login reads it signed out)
// ─────────────────────────────────────────────────────────────────────────────

const firstAdmin = {
  get setupCode() {
    return setupCodeFromLog();
  },
  name: "First Admin",
  email: "first@example.com",
  password: "SecurePass123!",
};

describe("settings.getFirstRunState", () => {
  it("says an admin is needed on a fresh database, signed out", async () => {
    const { caller, cleanup } = await createTestCaller(null);
    try {
      expect(await caller.settings.getFirstRunState()).toEqual({
        adminNeeded: true,
      });
    } finally {
      cleanup();
    }
  });

  it("says no once a local admin exists", async () => {
    const { caller, cleanup } = await createTestCaller(null);
    try {
      await caller.settings.createLocalAdmin(firstAdmin);
      expect(await caller.settings.getFirstRunState()).toEqual({
        adminNeeded: false,
      });
    } finally {
      cleanup();
    }
  });

  it("says no once onboarding is complete under OIDC, with no local admin", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await caller.settings.saveSetup(oneSaver);
      expect(await caller.settings.getFirstRunState()).toEqual({
        adminNeeded: false,
      });
    });
  });

  it("says no under DEMO_ONLY, and the create is refused", async () => {
    vi.stubEnv("DEMO_ONLY", "true");
    const { caller, cleanup } = await createTestCaller(null);
    try {
      expect(await caller.settings.getFirstRunState()).toEqual({
        adminNeeded: false,
      });
      await expect(
        caller.settings.createLocalAdmin(firstAdmin),
      ).rejects.toThrow();
    } finally {
      vi.unstubAllEnvs();
      cleanup();
    }
  });

  it("says no once a person exists", async () => {
    const { caller, db, cleanup } = await createTestCaller(null);
    try {
      await seedPerson(db, "Test User", "1990-01-01");
      expect(await caller.settings.getFirstRunState()).toEqual({
        adminNeeded: false,
      });
    } finally {
      cleanup();
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// createLocalAdmin
// ─────────────────────────────────────────────────────────────────────────────

describe("settings.createLocalAdmin", () => {
  it("creates a local admin on a fresh database", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      const result = await caller.settings.createLocalAdmin({
        setupCode: setupCodeFromLog(),
        name: "Admin User",
        email: "admin@example.com",
        password: "SecurePass123!",
      });
      expect(result).toBeDefined();
      expect(result).toHaveProperty("id");
      expect(typeof result.id).toBe("number");
    });
  });

  it("throws when a local admin already exists", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      // Create the first admin
      await caller.settings.createLocalAdmin({
        setupCode: setupCodeFromLog(),
        name: "First Admin",
        email: "first@example.com",
        password: "SecurePass123!",
      });

      // Attempting to create a second should throw
      await expect(
        caller.settings.createLocalAdmin({
          setupCode: setupCodeFromLog(),
          name: "Second Admin",
          email: "second@example.com",
          password: "AnotherPass456!",
        }),
      ).rejects.toThrow(/local admin account already exists/i);
    });
  });

  it("is refused signed out once onboarding is complete under OIDC", async () => {
    const { caller, db, cleanup } = await createTestCaller(null);
    try {
      seedAppSetting(db, "onboarding_completed", true);
      await expect(
        caller.settings.createLocalAdmin(firstAdmin),
      ).rejects.toThrow(/onboarding is complete/i);
    } finally {
      cleanup();
    }
  });

  it("creates one admin when two first-run requests race", async () => {
    const { caller, db, cleanup } = await createTestCaller(null);
    try {
      const results = await Promise.allSettled([
        caller.settings.createLocalAdmin(firstAdmin),
        caller.settings.createLocalAdmin({
          ...firstAdmin,
          email: "second@example.com",
        }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const sqliteSchema = await import("@/lib/db/schema-sqlite");
      expect(db.select().from(sqliteSchema.localAdmins).all()).toHaveLength(1);
    } finally {
      cleanup();
    }
  });

  it("normalizes email to lowercase and trims name", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const result = await caller.settings.createLocalAdmin({
        setupCode: setupCodeFromLog(),
        name: "  Padded Name  ",
        email: "UPPER@Example.COM",
        password: "SecurePass123!",
      });
      expect(result).toHaveProperty("id");

      // Verify via direct DB query
      const sqliteSchema = await import("@/lib/db/schema-sqlite");
      const rows = db.select().from(sqliteSchema.localAdmins).all();
      const admin = rows.find((r: { id: number }) => r.id === result.id);
      expect(admin).toBeDefined();
      expect(admin!.email).toBe("upper@example.com");
      expect(admin!.name).toBe("Padded Name");
    });
  });

  it("stores the hashed password (not the plaintext)", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const result = await caller.settings.createLocalAdmin({
        setupCode: setupCodeFromLog(),
        name: "Hash Test",
        email: "hash@example.com",
        password: "SecurePass123!",
      });

      const sqliteSchema = await import("@/lib/db/schema-sqlite");
      const rows = db.select().from(sqliteSchema.localAdmins).all();
      const admin = rows.find((r: { id: number }) => r.id === result.id);
      expect(admin).toBeDefined();
      // hashPassword mock returns "hashed"
      expect(admin!.passwordHash).toBe("hashed");
    });
  });

  it("rejects password shorter than 12 characters", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await expect(
        caller.settings.createLocalAdmin({
          setupCode: setupCodeFromLog(),
          name: "Short Pass",
          email: "short@example.com",
          password: "Short1A",
        }),
      ).rejects.toThrow();
    });
  });

  it("rejects password without uppercase letter or digit", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await expect(
        caller.settings.createLocalAdmin({
          setupCode: setupCodeFromLog(),
          name: "No Upper",
          email: "noupper@example.com",
          password: "alllowercase!",
        }),
      ).rejects.toThrow();
    });
  });

  it("rejects empty name", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await expect(
        caller.settings.createLocalAdmin({
          setupCode: setupCodeFromLog(),
          name: "",
          email: "valid@example.com",
          password: "SecurePass123!",
        }),
      ).rejects.toThrow();
    });
  });

  it("rejects invalid email", async () => {
    await withCaller(createTestCaller, async ({ caller }) => {
      await expect(
        caller.settings.createLocalAdmin({
          setupCode: setupCodeFromLog(),
          name: "Valid Name",
          email: "not-an-email",
          password: "SecurePass123!",
        }),
      ).rejects.toThrow();
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// getOidcStatus — with env vars set (lines 103-114)
// ─────────────────────────────────────────────────────────────────────────────

describe("settings.getOidcStatus — with env vars", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    // Restore original env
    process.env = { ...originalEnv };
  });

  it("returns configured: true and reachable: false when fetch fails", async () => {
    process.env.AUTH_AUTHENTIK_ISSUER = "https://auth.example.com";
    process.env.AUTH_AUTHENTIK_ID = "test-client-id";
    process.env.AUTH_AUTHENTIK_SECRET = "test-client-secret";

    await withCaller(createTestCaller, async ({ caller }) => {
      const result = await caller.settings.getOidcStatus();
      expect(result.configured).toBe(true);
      // fetch will fail since the URL is not reachable
      expect(result.reachable).toBe(false);
      expect(result.issuer).toBe("https://auth.example.com");
    });
  });

  it("returns configured: false when only some env vars are set", async () => {
    process.env.AUTH_AUTHENTIK_ISSUER = "https://auth.example.com";
    // Missing ID and SECRET
    delete process.env.AUTH_AUTHENTIK_ID;
    delete process.env.AUTH_AUTHENTIK_SECRET;

    await withCaller(createTestCaller, async ({ caller }) => {
      const result = await caller.settings.getOidcStatus();
      expect(result.configured).toBe(false);
      expect(result.reachable).toBe(false);
      expect(result.issuer).toBeNull();
    });
  });

  it("returns configured: false when issuer is missing", async () => {
    delete process.env.AUTH_AUTHENTIK_ISSUER;
    process.env.AUTH_AUTHENTIK_ID = "test-client-id";
    process.env.AUTH_AUTHENTIK_SECRET = "test-client-secret";

    await withCaller(createTestCaller, async ({ caller }) => {
      const result = await caller.settings.getOidcStatus();
      expect(result.configured).toBe(false);
    });
  });
});
