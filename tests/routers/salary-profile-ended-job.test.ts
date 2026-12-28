/**
 * Profiles → Salary opens on the job a person holds, else the next one they start. A person whose
 * only job has ended shows none: its pay isn't in the total, and the picker still lists the job.
 * Invented household: Alex earns $100,000; Sam's $90,000 job ended last year.
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import {
  adminSession,
  createTestCallerFor,
  seedJob,
  seedPerson,
} from "./setup";
import { salaryProfileRouter } from "@/server/routers/salary-profiles";

const createTestCaller = createTestCallerFor({
  salaryProfile: salaryProfileRouter,
});
const thisYear = new Date().getFullYear();

/** The Salary Profile's view with Sam's ended job and, when given, one that starts next year. */
async function profileView(nextSalary?: string) {
  const ctx = await createTestCaller(adminSession);
  try {
    const alexId = await seedPerson(ctx.db, "Alex", "1985-03-03");
    const samId = await seedPerson(ctx.db, "Sam", "1986-04-04");
    seedJob(ctx.db, alexId, {
      employerName: "Pay Co",
      annualSalary: "100000",
    });
    seedJob(ctx.db, samId, {
      employerName: "Past Co",
      annualSalary: "90000",
      startDate: "2015-01-01",
      endDate: `${thisYear - 1}-06-30`,
    });
    if (nextSalary)
      seedJob(ctx.db, samId, {
        employerName: "Next Co",
        annualSalary: nextSalary,
        startDate: `${thisYear + 1}-02-01`,
      });
    const { id } = ctx.db.select().from(schema.salaryProfiles).get()!;
    const view = (await ctx.caller.salaryProfile.getById({ id }))!;
    const sam = view.salaryDetails.find((d) => d.personId === samId)!;
    const [listed] = await ctx.caller.salaryProfile.list();
    return {
      sam,
      combinedIncome: view.combinedIncome,
      salaryTotal: listed!.pinnedSalaryTotal,
    };
  } finally {
    ctx.cleanup();
  }
}

describe("a person whose job has ended, in Profiles → Salary", () => {
  it("shows no job, leaves its pay out of both totals and still lists it", async () => {
    const { sam, combinedIncome, salaryTotal } = await profileView();
    expect(salaryTotal).toBe(100_000);
    expect(sam).toMatchObject({
      jobId: null,
      employerName: null,
      effectiveSalary: null,
    });
    expect(sam.jobOptions.map((j) => j.employerName)).toEqual(["Past Co"]);
    expect(combinedIncome).toBe(100_000);
  });

  it("opens on the next job they start, when there is one", async () => {
    const { sam, combinedIncome, salaryTotal } = await profileView("95000");
    expect(salaryTotal).toBe(195_000);
    expect(sam.employerName).toBe("Next Co");
    expect(combinedIncome).toBe(195_000);
  });
});
