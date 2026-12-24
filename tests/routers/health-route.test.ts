/**
 * `/api/health` answers 200 only when the app's server code loads and the
 * database answers, and never says more than its status and version.
 * `/api/health/detailed` adds the connection pool's counts on PostgreSQL.
 */
import { afterEach, describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";

type PoolCounts = Record<"totalCount" | "idleCount" | "waitingCount", number>;
const m = vi.hoisted(() => ({
  all: vi.fn(),
  pool: null as PoolCounts | null,
}));

vi.mock("@/lib/db", () => ({
  db: { all: m.all, execute: async () => ({ rows: [] }) },
  get pool() {
    return m.pool;
  },
  isPostgres: () => m.pool !== null,
}));

async function probe(): Promise<{ status: number; body: unknown }> {
  const { GET } = await import("@/app/api/health/route");
  const response = await GET();
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  vi.resetModules();
  vi.doUnmock("@/server/routers");
  m.all.mockReset();
});

describe("/api/health", () => {
  it("is ok when the app loads and the database answers", async () => {
    vi.doMock("@/server/routers", () => ({ appRouter: {} }));
    const { status, body } = await probe();
    expect(status).toBe(200);
    expect(body).toEqual({ status: "ok", version: expect.any(String) });
    expect(m.all).toHaveBeenCalledTimes(1);
  });

  it("is degraded when the app's server code fails to load, on every call", async () => {
    const load = vi.fn(() => {
      throw new Error("a module failed to load");
    });
    vi.doMock("@/server/routers", load);
    const { GET } = await import("@/app/api/health/route");
    for (let call = 0; call < 2; call++) {
      const response = await GET();
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        status: "degraded",
        version: expect.any(String),
      });
    }
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("is degraded when the database doesn't answer", async () => {
    vi.doMock("@/server/routers", () => ({ appRouter: {} }));
    m.all.mockImplementation(() => {
      throw new Error("database is locked");
    });
    const { status, body } = await probe();
    expect(status).toBe(503);
    expect(body).toEqual({ status: "degraded", version: expect.any(String) });
  });
});

describe("/api/health/detailed", () => {
  const secret = "x".repeat(32);
  afterEach(() => {
    m.pool = null;
    vi.unstubAllEnvs();
  });

  async function detailed(): Promise<unknown> {
    vi.stubEnv("CRON_SECRET", secret);
    vi.doMock("@/lib/budget-api", () => ({
      getActiveBudgetApi: async () => "none",
    }));
    vi.doMock("@/lib/db/stored-credentials", () => ({
      readStoredCredentials: vi.fn(),
    }));
    const { GET } = await import("@/app/api/health/detailed/route");
    const response = await GET(
      new NextRequest("http://localhost/api/health/detailed", {
        headers: { authorization: `Bearer ${secret}` },
      }),
    );
    expect(response.status).toBe(200);
    return response.json();
  }

  it("gives the connection pool's counts on PostgreSQL", async () => {
    m.pool = { totalCount: 5, idleCount: 3, waitingCount: 1 };
    expect(await detailed()).toMatchObject({
      database: "connected",
      pool: { total: 5, idle: 3, waiting: 1 },
    });
  });

  it("gives no pool on SQLite, which has none", async () => {
    const body = await detailed();
    expect(body).toMatchObject({ database: "connected" });
    expect(body).not.toHaveProperty("pool");
  });
});
