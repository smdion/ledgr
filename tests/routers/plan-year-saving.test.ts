/**
 * The projection response's plan year, by the snapshot's day: the year's
 * return and its whole-year saving stay the same however little of the year
 * is left. One earner on $120,000 saves 20% of pay: $24,000 a year.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTestCallerFor,
  seedActiveContributions,
  seedFirstProfileWithRaise,
  seedStandardDataset,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { projectionRouter } from "@/server/routers/projection";
import { seedGrowthRates } from "../helpers/growth-seed";
import { withCaller } from "../helpers/with-caller";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

const createTestCaller = createTestCallerFor({ projection: projectionRouter });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe("computeProjection's plan year", () => {
  it("is the same on every day of the year, December 16 to 31 included", async () => {
    vi.setSystemTime(new Date("2026-12-31T12:00:00Z"));
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { personId, jobId, perfAcctId } = seedStandardDataset(db);
      db.insert(schema.retirementSettings)
        .values({
          personId,
          returnAfterRetirement: "0.05",
          annualInflation: "0.03",
          withdrawalStrategy: "fixed",
          filingStatus: "MFJ",
        })
        .run();
      seedFirstProfileWithRaise(db, null, { retirementAge: 65, endAge: 90 });
      seedGrowthRates(db, [{ age: 30, rate: 0.07 }]);
      db.insert(schema.contributionAccounts)
        .values({
          accountType: "401k",
          taxTreatment: "pre_tax",
          employerMatchType: "none",
          isActive: true,
          personId,
          jobId,
          performanceAccountId: perfAcctId,
          parentCategory: "Retirement",
        })
        .run();
      seedActiveContributions(db, "20");

      const seen = [];
      for (const day of [
        "2026-01-01",
        "2026-12-12",
        "2026-12-15",
        "2026-12-16",
        "2026-12-26",
        "2026-12-31",
      ]) {
        db.update(schema.portfolioSnapshots).set({ snapshotDate: day }).run();
        const response = await caller.projection.computeProjection({});
        if (!("settings" in response)) throw new Error("no metadata");
        const [first] = response.result!.projectionByYear;
        seen.push({
          day,
          year: first!.year,
          rate: first!.annualizedReturnRate,
          saving: response.planYearSaving,
        });
      }
      expect(seen).toEqual(
        seen.map(({ day }) => ({
          day,
          year: 2026,
          rate: expect.closeTo(0.07, 9),
          saving: { yearly: 24_000, until: 1 },
        })),
      );
    });
  });
});
