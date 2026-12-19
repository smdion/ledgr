/**
 * The server's day after a restore, an import or Reset all data: the zone of the
 * setting the database then holds, with no restart. A restore that failed after
 * its write was stored counts as stored; one rolled back leaves today's zone.
 */
import "./setup-mocks";
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { eq, and } from "drizzle-orm";
import { adminSession, createTestCallerFor, seedPerson } from "./setup";
import { createCallerFactory, createTRPCRouter } from "@/server/trpc";
import * as schema from "@/lib/db/schema-sqlite";
import { versionRouter } from "@/server/routers/version";
import { applyHouseholdTimeZone } from "@/server/data/household-timezone";
import { exportBackup } from "@/lib/db/backup/version-logic";
import { reconcileReferenceData } from "@/lib/db/migrate/reference-data";
import { POST } from "@/app/api/versions/import/route";
import { ROUTERS_ON_POSTGRES } from "./postgres-router-db";

vi.mock("@/lib/db/migrate/reference-data", async (original) => {
  const actual =
    await original<typeof import("@/lib/db/migrate/reference-data")>();
  return {
    ...actual,
    reconcileReferenceData: vi.fn(actual.reconcileReferenceData),
  };
});

const createTestCaller = createTestCallerFor({ version: versionRouter });
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const THEN = "Pacific/Auckland";
const NOW = "America/Chicago";
const KEY = "household_timezone";
const original = process.env.TZ;

/** Saves `zone` and runs the server in it, as Settings does; null: none saved. */
function setZone(ctx: Ctx, zone: string | null) {
  ctx.db
    .delete(schema.appSettings)
    .where(eq(schema.appSettings.key, KEY))
    .run();
  if (zone !== null)
    ctx.db.insert(schema.appSettings).values({ key: KEY, value: zone }).run();
  applyHouseholdTimeZone(zone);
}

const savedZone = (ctx: Ctx) =>
  ctx.db
    .select()
    .from(schema.appSettings)
    .all()
    .find((s) => s.key === KEY)?.value;

/** Imports `backup` through the route, as `next dev`'s admin with no demo open.
 *  Gives back what the route answered. */
async function importFile(backup: unknown): Promise<unknown> {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("ALLOW_DEV_MODE", "true");
  vi.mocked(cookies).mockResolvedValueOnce({ get: () => undefined } as never);
  const body = new FormData();
  body.append("file", new File([JSON.stringify(backup)], "backup.json"));
  await POST(
    new Request("http://localhost/api/versions/import", {
      method: "POST",
      body,
    }),
  );
  return vi.mocked(NextResponse.json).mock.lastCall?.[0];
}

describe("the household's time zone after its setting is replaced", () => {
  let ctx: Ctx;
  beforeEach(async () => {
    ctx = await createTestCaller();
    await seedPerson(ctx.db, "Robin");
  });
  afterEach(() => {
    ctx.cleanup();
    vi.unstubAllEnvs();
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });

  /** A version saved in `zone`, then the household moved to NOW. */
  async function versionIn(zone: string | null) {
    setZone(ctx, zone);
    const { id } = await ctx.caller.version.create({ name: "before" });
    setZone(ctx, NOW);
    return id;
  }

  it("a restore applies the version's zone", async () => {
    const id = await versionIn(THEN);
    await ctx.caller.version.restore({ id });
    expect(savedZone(ctx)).toBe(THEN);
    expect(process.env.TZ).toBe(THEN);
  });

  it("a restore of a version with no zone goes back to the container's", async () => {
    const id = await versionIn(null);
    await ctx.caller.version.restore({ id });
    expect(savedZone(ctx)).toBeUndefined();
    expect(process.env.TZ).toBe(original);
  });

  it("a restore that fails after its write is stored still applies the zone", async () => {
    const id = await versionIn(THEN);
    vi.mocked(reconcileReferenceData).mockRejectedValueOnce(new Error("late"));
    await expect(ctx.caller.version.restore({ id })).rejects.toThrow("late");
    expect(savedZone(ctx)).toBe(THEN);
    expect(process.env.TZ).toBe(THEN);
  });

  it("a restore that is rolled back keeps today's zone", async () => {
    const id = await versionIn(THEN);
    // A goal's link twice: its second insert fails, after the settings are written.
    const put = (tableName: string, data: object[]) =>
      ctx.db
        .update(schema.stateVersionTables)
        .set({ data: data as never })
        .where(
          and(
            eq(schema.stateVersionTables.versionId, id),
            eq(schema.stateVersionTables.tableName, tableName),
          ),
        )
        .run();
    const goal = { id: 1, savings_goal_id: 1, service: "ynab" };
    const link = { ...goal, category_id: "example" };
    put("savings_goals", [{ id: 1, name: "Example" }]);
    put("savings_goal_category_links", [link, link]);
    await expect(ctx.caller.version.restore({ id })).rejects.toThrow(
      /savings_goal_category_links/,
    );
    expect(savedZone(ctx)).toBe(NOW);
    expect(process.env.TZ).toBe(NOW);
  });

  it("an import applies the backup's zone", async () => {
    setZone(ctx, THEN);
    const backup = await exportBackup(ctx.rawDb, { asAdmin: true });
    setZone(ctx, NOW);
    expect(await importFile(backup)).toMatchObject({ ok: true });
    expect(savedZone(ctx)).toBe(THEN);
    expect(process.env.TZ).toBe(THEN);
  });

  it("an import that is rolled back keeps today's zone", async () => {
    setZone(ctx, THEN);
    const backup = await exportBackup(ctx.rawDb, { asAdmin: true });
    setZone(ctx, NOW);
    const person = backup.tables["people"]![0];
    const answer = await importFile({
      ...backup,
      tables: { ...backup.tables, people: [person, person] },
    });
    expect(answer).toEqual({
      error: "An internal error occurred during import",
    });
    expect(savedZone(ctx)).toBe(NOW);
    expect(process.env.TZ).toBe(NOW);
  });

  it("Reset all data keeps the setting and the zone", async () => {
    setZone(ctx, NOW);
    await ctx.caller.version.resetAllData({ confirmation: "delete" });
    expect(savedZone(ctx)).toBe(NOW);
    expect(process.env.TZ).toBe(NOW);
  });

  // On PostgreSQL a demo session needs its demo schema.
  it.skipIf(ROUTERS_ON_POSTGRES)(
    "a restore in a demo leaves the server in the household's zone",
    async () => {
      const id = await versionIn(THEN);
      const demo = createCallerFactory(
        createTRPCRouter({ version: versionRouter }),
      )({
        db: ctx.rawDb,
        session: adminSession,
        source: { kind: "demo", profile: "single-income" },
      });
      await demo.version.restore({ id });
      expect(savedZone(ctx)).toBe(THEN);
      expect(process.env.TZ).toBe(NOW);
    },
  );
});
