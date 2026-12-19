/**
 * Which data a request reads, at every entry point that decides by it: a
 * tRPC call, recording milestones, the chat's status and route, the backup
 * export and the dashboard layout. Each case is a server (household install
 * or DEMO_ONLY, SQLite or PostgreSQL), a demo cookie and a session, and the
 * entry points must agree (RULES § Permission & Security Gates, rule 2).
 * tests/routers/demo-postgres.test.ts runs the switch on a real PostgreSQL.
 */
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { isValidElement, type ReactNode } from "react";
import type { Session } from "next-auth";

const state = vi.hoisted(() => ({
  cookie: undefined as string | undefined,
  session: null as Session | null,
  postgres: false,
  /** The schema the pool's one client last switched to. */
  searchPath: "",
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "demo_active_profile" && state.cookie !== undefined
        ? { name, value: state.cookie }
        : undefined,
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  connection: async () => undefined,
}));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
}));
vi.mock("@/server/auth", () => ({ auth: async () => state.session }));
vi.mock("@/lib/logger", () => ({ log: vi.fn(), logWarnOnce: vi.fn() }));
vi.mock("@/lib/rate-limit", () => ({
  rateLimit: () => ({ success: true, remaining: 9, firstExceedance: false }),
}));

const dialect = vi.hoisted(() => ({
  getDialect: () => (state.postgres ? "postgresql" : "sqlite"),
  isPostgres: () => state.postgres,
  isSQLite: () => !state.postgres,
}));
vi.mock("@/lib/db/dialect", () => dialect);
vi.mock("@/lib/db/schema", () => vi.importActual("@/lib/db/schema-sqlite"));
vi.mock("@/lib/db", () => ({
  db: { name: "the household's database" },
  pool: {
    connect: async () => ({
      query: async (text: string) => {
        const switched = /^SET search_path TO "(\w+)"/.exec(text)?.[1];
        if (switched) state.searchPath = switched;
        return { rows: [{ complete: true }] };
      },
      release: () => undefined,
    }),
  },
  ...dialect,
}));

// What each entry point does once the request is let through. Partial mocks:
// the chat's tools load every router.
vi.mock("@/server/services/advice/milestone-inputs", async (original) => ({
  ...(await original<object>()),
  activeMilestoneInput: async () => ({}),
}));
vi.mock("@/lib/pure/advice/milestones/milestones", async (original) => ({
  ...(await original<object>()),
  evaluateMilestones: () => [],
}));
vi.mock("@/server/data/settings", async (original) => ({
  ...(await original<object>()),
  mergeSettingAtomically: async () => "recorded",
}));
vi.mock("@/lib/db/stored-credentials", async (original) => ({
  ...(await original<object>()),
  readStoredCredentials: async () => ({ status: "ok" }),
}));
vi.mock("@/server/data/chat-settings", async (original) => ({
  ...(await original<object>()),
  loadChatSettings: async () => ({ enabled: true }),
}));
vi.mock("@/lib/anthropic/connection", async (original) => ({
  ...(await original<object>()),
  getAnthropicApiKey: async () => null,
}));
vi.mock("@/lib/db/backup/version-logic", async (original) => ({
  ...(await original<object>()),
  exportBackup: async () => ({ tables: {} }),
}));
vi.mock("@/server/data/database-status", () => ({
  databaseStatus: async () => null,
}));
vi.mock("@/server/trpc-server", () => ({
  prefetchForShell: async () => undefined,
}));

const person = (role: "admin" | "viewer"): Session => ({
  user: {
    id: role,
    name: "Alex",
    email: "alex@test.local",
    role,
    permissions: [],
  },
  expires: "2099-12-31T23:59:59.999Z",
});

// The chat route loads every router: transformed once here, so no case pays for it.
beforeAll(async () => {
  await import("@/app/api/chat/route");
}, 60_000);

beforeEach(() => {
  // trpc.ts reads DEMO_ONLY when it loads.
  vi.resetModules();
  vi.stubEnv("DEMO_ONLY", undefined);
  state.cookie = undefined;
  state.session = null;
  state.postgres = false;
  state.searchPath = "";
});
afterEach(() => {
  vi.unstubAllEnvs();
});

/** The error code of a refused call. */
const refusal = (e: unknown) => (e as { code?: string }).code ?? String(e);

/** The demo banner's profile name in the layout's output, null without one. */
function bannerIn(node: ReactNode): string | null {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = bannerIn(child);
      if (found) return found;
    }
    return null;
  }
  if (!isValidElement<{ profileName?: string; children?: ReactNode }>(node))
    return null;
  return node.props.profileName ?? bannerIn(node.props.children);
}

/** What every entry point does with the request `state` describes. */
async function entryPoints() {
  const trpc = await import("@/server/trpc");
  const { db } = await import("@/lib/db");
  const { milestonesRouter } = await import("@/server/routers/milestones");
  const { chatRouter } = await import("@/server/routers/chat");
  const chatRoute = await import("@/app/api/chat/route");
  const exportRoute = await import("@/app/api/versions/export/route");
  const layout = await import("@/app/(dashboard)/layout");
  const router = trpc.createTRPCRouter({
    data: trpc.protectedProcedure.query(({ ctx }) =>
      ctx.db === db ? "the database's own" : state.searchPath,
    ),
    milestones: milestonesRouter,
    chat: chatRouter,
  });
  const caller = trpc.createCallerFactory(router)(await trpc.createContext());
  const question = { messages: [{ role: "user", content: "Why?" }] };
  return {
    data: await caller.data().catch(refusal),
    milestones: await caller.milestones.recordReached().catch(refusal),
    chatShown: await caller.chat.getStatus().then((s) => s.available, refusal),
    // 404: let through, with no chat set up on this server.
    chat: (
      await chatRoute.POST(
        new Request("http://localhost/api/chat", {
          method: "POST",
          body: JSON.stringify(question),
        }),
      )
    ).status,
    backup: (await exportRoute.GET()).status,
    layout: await layout
      .default({ children: null })
      .then(bannerIn, (e: Error) => e.message),
  };
}

const HOUSEHOLD = {
  data: "the database's own",
  milestones: "recorded",
  chatShown: true,
  chat: 404,
  backup: 200,
  layout: null,
};
const SIGNED_OUT = {
  data: "UNAUTHORIZED",
  milestones: "UNAUTHORIZED",
  chatShown: "UNAUTHORIZED",
  chat: 401,
  backup: 401,
  layout: "redirect /login",
};
const COOKIE = "single-income";
const SCHEMA = "demo_single_income";
const BANNER = "Young Professional";

describe.each([
  { dialectName: "PostgreSQL", postgres: true },
  { dialectName: "SQLite", postgres: false },
])("a household install on $dialectName", ({ postgres }) => {
  beforeEach(() => {
    state.postgres = postgres;
  });

  it("serves the household with no demo profile active", async () => {
    state.session = person("admin");
    expect(await entryPoints()).toEqual(HOUSEHOLD);
  });

  it("serves the household when the cookie names no demo profile", async () => {
    state.session = person("admin");
    state.cookie = "constructor";
    expect(await entryPoints()).toEqual(HOUSEHOLD);
  });

  it("serves a signed-in viewer the household, without its backup", async () => {
    state.session = person("viewer");
    expect(await entryPoints()).toEqual({ ...HOUSEHOLD, backup: 403 });
  });

  it("serves nothing without a session, a demo profile active or not", async () => {
    expect(await entryPoints()).toEqual(SIGNED_OUT);
    state.cookie = COOKIE;
    expect(await entryPoints()).toEqual(SIGNED_OUT);
  });
});

describe("a household install with a demo profile active", () => {
  const IN_DEMO = {
    data: SCHEMA,
    milestones: null,
    chatShown: false,
    chat: 409,
    backup: 409,
    layout: BANNER,
  };

  it("serves only the demo profile on PostgreSQL", async () => {
    state.postgres = true;
    state.cookie = COOKIE;
    state.session = person("admin");
    expect(await entryPoints()).toEqual(IN_DEMO);
    state.session = person("viewer");
    expect(await entryPoints()).toEqual({ ...IN_DEMO, backup: 403 });
  });

  // SQLite has no demo schemas: calls read the one database, while every
  // other entry point takes the request for a demo's.
  it("disagrees with itself on SQLite", async () => {
    state.cookie = COOKIE;
    state.session = person("admin");
    expect(await entryPoints()).toEqual({
      ...IN_DEMO,
      data: "the database's own",
    });
  });
});

describe("a demo-only server", () => {
  const REFUSED = { milestones: "FORBIDDEN", chat: 403, backup: 403 };
  beforeEach(() => {
    vi.stubEnv("DEMO_ONLY", "true");
  });

  it.each([
    { dialectName: "PostgreSQL", postgres: true, data: SCHEMA },
    { dialectName: "SQLite", postgres: false, data: "the database's own" },
  ])(
    "serves the chosen demo profile on $dialectName",
    async ({ postgres, data }) => {
      state.postgres = postgres;
      state.cookie = COOKIE;
      expect(await entryPoints()).toEqual({
        ...REFUSED,
        data,
        chatShown: false,
        layout: BANNER,
      });
    },
  );

  it.each([
    { dialectName: "PostgreSQL", postgres: true, cookie: undefined },
    { dialectName: "PostgreSQL", postgres: true, cookie: "constructor" },
    { dialectName: "SQLite", postgres: false, cookie: undefined },
  ])(
    "refuses data on $dialectName with the cookie $cookie",
    async ({ postgres, cookie }) => {
      state.postgres = postgres;
      state.cookie = cookie;
      expect(await entryPoints()).toEqual({
        ...REFUSED,
        data: "PRECONDITION_FAILED",
        chatShown: "PRECONDITION_FAILED",
        layout: "redirect /demo",
      });
    },
  );
});
