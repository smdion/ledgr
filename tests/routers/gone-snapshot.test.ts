/**
 * A projection asked to run on a Portfolio Snapshot that names no snapshot
 * (a deleted one, saved as the Retirement page's pick) runs on the latest
 * snapshot and says so, rather than running with no portfolio.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  createTestCallerFor,
  seedFirstProfileWithRaise,
  seedStandardDataset,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { projectionRouter } from "@/server/routers/projection";

const createTestCaller = createTestCallerFor({
  projection: projectionRouter,
});

const GONE_NOTE =
  "The chosen Portfolio Snapshot no longer exists, so this uses the latest snapshot. An admin can choose another on the Retirement page.";

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

describe("a projection on a snapshot that no longer exists", () => {
  let ctx: Ctx;
  let snapId: number;

  beforeAll(async () => {
    ctx = await createTestCaller();
    const ids = seedStandardDataset(ctx.db);
    snapId = ids.snapId;
    ctx.db
      .insert(schema.retirementSettings)
      .values({
        personId: ids.personId,
        returnAfterRetirement: "0.05",
        annualInflation: "0.03",
        filingStatus: "MFJ",
      })
      .run();
    seedFirstProfileWithRaise(ctx.db, "0.02", {
      retirementAge: 65,
      endAge: 90,
      socialSecurityPia: "2500",
      ssStartAge: 67,
    });
  });
  afterAll(() => ctx.cleanup());

  it("runs on the latest snapshot and says so", async () => {
    const goneId = snapId + 1000;
    const latest = await buildEnginePayload(
      ctx.rawDb,
      await fetchRetirementData(ctx.rawDb),
      { asOf: new Date() },
    );
    const gone = await buildEnginePayload(
      ctx.rawDb,
      await fetchRetirementData(ctx.rawDb, { snapshotId: goneId }),
      { asOf: new Date() },
    );
    expect(gone!.accounts.portfolioTotal).toBe(latest!.accounts.portfolioTotal);
    expect(latest!.accounts.portfolioTotal).toBeGreaterThan(0);
    const response = await ctx.caller.projection.computeProjection({
      snapshotId: goneId,
    });
    expect(response.result!.warnings).toContain(GONE_NOTE);
  });

  it("a snapshot that exists runs with no such note", async () => {
    const response = await ctx.caller.projection.computeProjection({
      snapshotId: snapId,
    });
    expect(response.result!.warnings ?? []).not.toContain(GONE_NOTE);
  });
});
