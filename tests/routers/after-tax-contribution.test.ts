/**
 * jobs.setAfterTaxContribution, and the room the contribution summary then
 * shows. One earner on $120,000 puts 20% ($24,000) in the 401(k), no match:
 * 2026's 72,000 less 24,000 leaves 48,000 for after-tax money.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createTestCallerFor,
  seedActiveContributions,
  seedStandardDataset,
  viewerSession,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { contributionRouter } from "@/server/routers/contribution";
import { jobsProcedures } from "@/server/routers/jobs";
import { withCaller } from "../helpers/with-caller";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

const createTestCaller = createTestCallerFor({
  ...jobsProcedures,
  contribution: contributionRouter,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-08-03T12:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

describe("jobs.setAfterTaxContribution", () => {
  it("takes the amount off the room this year, tells 0 from not entered, and lapses next year", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { personId, jobId, perfAcctId } = seedStandardDataset(db);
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
      const plan = async () => {
        const { afterTaxPlans } = await caller.contribution.computeSummary({});
        expect(afterTaxPlans).toHaveLength(1);
        return afterTaxPlans[0];
      };
      const save = (amount: string | null) =>
        caller.jobs.setAfterTaxContribution({ id: jobId, amount });

      expect(await plan()).toMatchObject({
        jobId,
        afterTax: null,
        room: 48_000,
      });
      expect(await save("10000.00")).toMatchObject({
        afterTaxContributionAmount: "10000",
        afterTaxContributionYear: 2026,
      });
      expect(await plan()).toMatchObject({ afterTax: 10_000, room: 38_000 });
      await save("0");
      expect(await plan()).toMatchObject({ afterTax: 0, room: 48_000 });
      expect(await save(null)).toMatchObject({
        afterTaxContributionAmount: null,
        afterTaxContributionYear: null,
      });
      expect(await plan()).toMatchObject({ afterTax: null, room: 48_000 });

      // A job started this July: this year's pay there is the limit, and 20%
      // of that pay is deferred, so 80% of it is left.
      db.update(schema.jobs).set({ startDate: "2026-07-01" }).run();
      const started = await plan();
      expect(started!.limit).toBeLessThan(72_000);
      expect(started!.room).toBeCloseTo(started!.limit! * 0.8, 2);

      await save("10000.00");
      vi.setSystemTime(new Date("2027-01-04T12:00:00Z"));
      expect(await plan()).toMatchObject({ afterTax: null });
    });
  });

  it("refuses a negative or oversized amount, a job that's gone, and anyone but an admin", async () => {
    await withCaller(createTestCaller, async ({ caller, db }) => {
      const { jobId } = seedStandardDataset(db);
      for (const amount of ["-1", "1000000000000"])
        await expect(
          caller.jobs.setAfterTaxContribution({ id: jobId, amount }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(
        caller.jobs.setAfterTaxContribution({ id: 9_999, amount: "1" }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
    });
    await withCaller(
      () => createTestCaller(viewerSession),
      async ({ caller }) => {
        await expect(
          caller.jobs.setAfterTaxContribution({ id: 1, amount: "1" }),
        ).rejects.toMatchObject({ code: "FORBIDDEN" });
      },
    );
  });
});
