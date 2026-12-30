import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * auth.ts JWT callback contract.
 *
 * The full src/server/auth.ts module pulls in NextAuth + the live db
 * connection at import time, which is why it sits on the coverage exclude
 * list with the comment "requires real Next.js/NextAuth runtime."
 *
 * Given a token, a user and an account, assignRole() reads the Admin group's
 * name and returns the updated token, or null to refuse the sign-in. This file
 * drives every branch:
 *
 *   1. No user (refresh) → token kept only if it carries an authMethod
 *   2. local-admin provider → admin, authMethod=local
 *   3. authentik provider, in the Admin group → admin
 *   4. authentik provider, in any other group or none → viewer
 *   5. credentials provider in dev → admin
 *   6. credentials provider in production → rejected (null)
 *   7. unknown provider → rejected (null)
 *
 * The schema/db imports get mocked because importing auth.ts top-level
 * pulls in db, schema, drizzle-orm, password verification, etc. We only
 * need the exported helper, not the side effects.
 */

/** The stored settings rows sign-in reads its Admin group from. */
const stored = vi.hoisted(() => ({
  rows: [] as { key: string; value: unknown }[],
  /** The database is down. */
  down: false,
}));
vi.mock("@/lib/db", () => ({
  db: {
    select: () => ({
      from: async () => {
        if (stored.down) throw new Error("no database");
        return stored.rows;
      },
    }),
  },
}));
vi.mock("@/lib/db/schema", () => ({
  appSettings: {},
  localAdmins: {},
}));
vi.mock("drizzle-orm", () => ({
  eq: vi.fn(),
}));
vi.mock("@/lib/auth/password", () => ({
  verifyPassword: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({
  log: vi.fn(),
  logWarnOnce: vi.fn(),
}));
// next-auth and the local config import; the side effect of NextAuth(fullConfig)
// runs at module load, but with everything mocked it's a no-op.
const nextAuthConfig = vi.hoisted(() => ({
  current: null as null | {
    callbacks: {
      session: (args: {
        session: { user?: Record<string, unknown> };
        token: Record<string, unknown>;
      }) => { user?: Record<string, unknown> };
    };
  },
}));
vi.mock("next-auth", () => ({
  CredentialsSignin: class extends Error {},
  default: (config: NonNullable<typeof nextAuthConfig.current>) => {
    nextAuthConfig.current = config;
    return { handlers: {}, auth: vi.fn(), signIn: vi.fn(), signOut: vi.fn() };
  },
}));
vi.mock("next-auth/providers/credentials", () => ({
  default: () => ({}),
}));
vi.mock("@/server/auth.config", () => ({
  authConfig: {
    providers: [],
    pages: {},
    callbacks: {},
  },
}));

import { assignRole } from "@/server/auth";

const authentik = { provider: "authentik" };

describe("assignRole", () => {
  let token: Record<string, unknown>;

  beforeEach(() => {
    token = {};
    stored.rows = [];
    stored.down = false;
  });

  describe("no-user case (token refresh)", () => {
    it("keeps a token a known provider signed in", async () => {
      token.role = "viewer";
      token.authMethod = "oidc";
      const result = await assignRole(token, undefined, authentik);
      expect(result!.role).toBe("viewer");
    });

    it("rejects one with no authMethod (signed by no provider here)", async () => {
      // The NextAuth secret is shared with the demo: a token minted there
      // (Dev Login's viewer fallback) carries no authMethod.
      token.role = "viewer";
      expect(await assignRole(token, undefined, null)).toBeNull();
    });
  });

  it("makes a local admin an admin", async () => {
    const result = await assignRole(
      token,
      { id: "local:1", name: "Admin", email: "a@b.c" },
      { provider: "local-admin" },
    );
    expect(result).toEqual({ role: "admin", authMethod: "local" });
  });

  describe("authentik (OIDC) provider", () => {
    it("makes a member of the Admin group an admin", async () => {
      const result = await assignRole(
        token,
        { id: "auth:1", groups: ["ledgr-admin", "family"] },
        authentik,
      );
      expect(result).toMatchObject({ role: "admin", authMethod: "oidc" });
    });

    it("goes by the stored Admin group, not the default, once one is set", async () => {
      stored.rows = [{ key: "rbac_admin_group", value: "owners" }];
      const roleOf = async (group: string) =>
        (await assignRole({}, { id: "auth:1", groups: [group] }, authentik))!
          .role;
      expect(await roleOf("owners")).toBe("admin");
      expect(await roleOf("ledgr-admin")).toBe("viewer");
    });

    it("makes everyone a viewer while the Admin group can't be read", async () => {
      stored.down = true;
      const result = await assignRole(
        token,
        { id: "auth:1", groups: ["ledgr-admin"] },
        authentik,
      );
      expect(result).toEqual({ role: "viewer", authMethod: "oidc" });
    });

    it.each([
      ["keeps an admin's groups", ["ledgr-admin", "owners"], true],
      [
        "keeps none past the size a cookie can hold",
        [
          "ledgr-admin",
          ...Array.from({ length: 60 }, (_, i) => `é${i}`.repeat(9)),
        ],
        false,
      ],
      ["keeps none for a viewer", ["owners"], false],
    ])("%s", async (_, groups, kept) => {
      const result = await assignRole(
        token,
        { id: "auth:1", groups },
        authentik,
      );
      expect(result!.adminGroups).toEqual(kept ? groups : undefined);
    });

    it.each<[string, unknown]>([
      ["a group that once granted a permission", ["family", "ledgr-budget"]],
      ["a group whose name only starts like it", ["ledgr-admin-helper"]],
      ["a groups claim that isn't a list", "ledgr-admin"],
      ["no groups", []],
      ["no groups claim", undefined],
    ])("makes someone a viewer who has %s", async (_, groups) => {
      stored.rows = [{ key: "rbac_group_budget", value: "family" }];
      const result = await assignRole(
        token,
        { id: "auth:2", groups },
        authentik,
      );
      expect(result).toEqual({ role: "viewer", authMethod: "oidc" });
    });
  });

  describe("dev credentials provider", () => {
    // Restore so other tests aren't affected
    afterEach(() => vi.unstubAllEnvs());

    it("grants admin in development", async () => {
      vi.stubEnv("NODE_ENV", "development");
      const result = await assignRole(
        token,
        { id: "dev:1", name: "Dev" },
        { provider: "credentials" },
      );
      expect(result!.role).toBe("admin");
      expect(result!.authMethod).toBe("local");
    });

    it("rejects Dev Login in a production build", async () => {
      vi.stubEnv("NODE_ENV", "production");
      const result = await assignRole(
        token,
        { id: "dev:2", name: "Dev" },
        { provider: "credentials" },
      );
      expect(result).toBeNull();
    });
  });

  it("rejects an unknown provider, even when the token already claims a role", async () => {
    token.role = "admin";
    const result = await assignRole(
      token,
      { id: "x" },
      { provider: "some-other" },
    );
    expect(result).toBeNull();
  });
});

describe("the session callback", () => {
  it.each([
    ["a local admin", { authMethod: "local" }, "local"],
    [
      "an Authentik admin",
      { authMethod: "oidc", adminGroups: ["owners"] },
      { authentikGroups: ["owners"] },
    ],
    [
      "an Authentik token with no groups kept",
      { authMethod: "oidc" },
      { authentikGroups: null },
    ],
  ])("says how %s signed in", (_, token, signedInBy) => {
    const session = nextAuthConfig.current!.callbacks.session({
      session: { user: {} },
      token: { sub: "7", role: "admin", ...token },
    });
    expect(session.user).toMatchObject({ signedInBy });
  });

  it("gives the session the token's subject and role, and no permission an older token holds", () => {
    const session = nextAuthConfig.current!.callbacks.session({
      session: { user: { name: "A", email: "a@a.com" } },
      token: { sub: "7", role: "viewer", permissions: ["budget"] },
    });
    expect(session.user).toEqual({
      id: "7",
      name: "A",
      email: "a@a.com",
      role: "viewer",
    });
  });
});
