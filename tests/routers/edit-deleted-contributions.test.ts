/**
 * An edit of a row deleted meanwhile is refused (NOT_FOUND), never answered as saved: a
 * contribution account's on/off mark, a deduction and an other-pay line.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestCallerFor, seedJob, seedPerson } from "./setup";
import { contributionRouter } from "@/server/routers/contribution";
import { paycheckRouter } from "@/server/routers/paycheck";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  paycheck: paycheckRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const id = 999_999;
const EDITS: Record<
  string,
  (c: Ctx["caller"], jobId: number) => Promise<unknown>
> = {
  "a contribution account turned off": (c) =>
    c.contribution.accounts.setActive({ id, isActive: false }),
  "a deduction": (c, jobId) =>
    c.paycheck.deductions.update({
      id,
      jobId,
      deductionName: "Dental",
      isPretax: true,
      ficaExempt: true,
    }),
  "an other-pay line": (c, jobId) =>
    c.paycheck.earnings.update({
      id,
      jobId,
      earningName: "Stipend",
      isCash: true,
      federalTaxable: true,
      ficaTaxable: true,
    }),
};

describe("a pay or contribution row that's gone", () => {
  let t: Ctx;
  let jobId: number;
  beforeAll(async () => {
    t = await createTestCaller();
    jobId = seedJob(t.db, await seedPerson(t.db, "Alex", "1990-02-10"));
  });
  afterAll(() => t.cleanup());

  it.each(Object.keys(EDITS))("refuses an edit of %s", async (name) => {
    await expect(EDITS[name]!(t.caller, jobId)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
