/**
 * The Projection's first year counts what the year still brings on the day of the latest snapshot.
 * With one saved on December 31, that is the rest of the once-a-year amounts all that day, and
 * nothing once the year has ended, though the plan still starts from that snapshot in January.
 *
 * The demo couple plan $7,000 a year for an IRA with $1,750 recorded, and $8,300 for an HSA with
 * $2,075 recorded: $5,250 + $6,225 = $11,475 is still to come. Their paychecks are all paid by then.
 */
import "./setup-mocks";
import "./projection-coverage-mocks";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";
import { DEMO_PROFILES } from "@/lib/demo";
import { performanceRouter } from "@/server/routers/performance";
import { projectionRouter } from "@/server/routers/projection";
import { seedProfile } from "@/server/services/demo/demo-seed";
import { createTestCallerFor } from "./setup";

const createTestCaller = createTestCallerFor({
  performance: performanceRouter,
  projection: projectionRouter,
});

const cleanups: (() => void)[] = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers();
});

/** The demo couple with their snapshot saved on `snapshotDate`, at noon on `today`. */
async function demoCouple(snapshotDate: string, today: string) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 10, 12) });
  const { caller, rawDb, cleanup } = await createTestCaller();
  cleanups.push(cleanup);
  // The demo's own settings and profiles, in place of the test database's.
  await rawDb.delete(schema.appSettings);
  await rawDb.delete(schema.contributionProfiles);
  await rawDb.delete(schema.salaryProfiles);
  await seedProfile(rawDb, DEMO_PROFILES["dual-income-family"]!, new Date());
  await rawDb.update(schema.portfolioSnapshots).set({ snapshotDate });
  vi.setSystemTime(new Date(`${today}T12:00:00`));
  return { caller, rawDb };
}

it.each([
  ["2026-12-30", "2026-12-30", 11_475],
  ["2026-12-31", "2026-12-31", 11_475],
  ["2026-12-31", "2027-01-01", 0],
])(
  "a snapshot of %s, read on %s: %d still goes in",
  async (snapshotDate, today, toCome) => {
    const { caller } = await demoCouple(snapshotDate, today);
    const { result } = await caller.projection.computeProjection({});
    expect(result?.projectionByYear[0]).toMatchObject({
      year: 2026,
      totalEmployee: toCome,
    });
  },
);

describe("closing 2026 records the verdict the Retirement page shows that day, with the Simulation run there", () => {
  it.each([
    ["2026-12-30", "2026-12-30"],
    ["2026-12-31", "2026-12-31"],
    ["2026-12-31", "2027-01-01"],
    ["2026-12-31", "2027-01-05"],
  ])("a snapshot of %s, closed on %s", async (snapshotDate, today) => {
    const { caller, rawDb } = await demoCouple(snapshotDate, today);
    await caller.projection.computeSimulation({});
    const page = await caller.projection.readings.getPlanVerdict();
    await caller.performance.finalizeYear({ year: 2026 });
    const [row] = await rawDb
      .select()
      .from(schema.yearCloseRecords)
      .where(eq(schema.yearCloseRecords.year, 2026));
    expect(page.simulated).toHaveProperty("successRate");
    expect(row!.record!.verdict).toMatchObject({
      status: "recorded",
      kind: page.verdict.kind,
      simulation: {
        successRate:
          "successRate" in page.simulated ? page.simulated.successRate : null,
      },
    });
  });
});
