/**
 * A job held now with no entry in the Salary Profile has no pay recorded. Every page shows that as
 * missing, never $0, and names the job where its pay counts as $0 in a total. A salary of $0 that
 * was entered is still $0. Invented household only: Alex's job has pay, Sam's has none.
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import {
  adminSession,
  createTestCallerFor,
  seedJob,
  seedPerson,
  seedSnapshot,
} from "./setup";
import { contributionRouter } from "@/server/routers/contribution";
import { contributionProfileRouter } from "@/server/routers/contribution-profiles";
import { historicalRouter } from "@/server/routers/historical";
import { paycheckRouter } from "@/server/routers/paycheck";
import { salaryProfileRouter } from "@/server/routers/salary-profiles";
import { loadYearGrossToRecord } from "@/server/services/net-worth/year-gross-income";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  contributionProfile: contributionProfileRouter,
  historical: historicalRouter,
  paycheck: paycheckRouter,
  salaryProfile: salaryProfileRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

const thisYear = new Date().getFullYear();

/** Alex (Pay Co, $100,000) and Sam (Quiet Co: no entry, or an entry of `samSalary`). */
async function household<T>(
  run: (ctx: Ctx, ids: { samId: number; profileId: number }) => Promise<T>,
  samSalary?: string,
): Promise<T> {
  const ctx = await createTestCaller(adminSession);
  try {
    const alexId = await seedPerson(ctx.db, "Alex", "1985-03-03");
    const samId = await seedPerson(ctx.db, "Sam", "1986-04-04");
    seedJob(ctx.db, alexId, {
      employerName: "Pay Co",
      annualSalary: "100000",
    });
    if (samSalary === undefined)
      ctx.db
        .insert(schema.jobs)
        .values({
          personId: samId,
          employerName: "Quiet Co",
          startDate: "2020-01-01",
        })
        .run();
    else
      seedJob(ctx.db, samId, {
        employerName: "Quiet Co",
        annualSalary: samSalary,
      });
    seedSnapshot(ctx.db, `${thisYear}-01-02`);
    const profile = ctx.db.select().from(schema.salaryProfiles).get()!;
    return await run(ctx, { samId, profileId: profile.id });
  } finally {
    ctx.cleanup();
  }
}

const quietNotes = (notes: readonly string[]) =>
  notes.filter((n) => n.includes("Quiet Co"));
const NAMED = [
  expect.stringMatching(
    /^The job at Quiet Co has no salary in the Salary Profile ".+", so its pay counts as \$0 here\. Add its salary in Profiles → Salary\.$/,
  ),
];

describe("a job held now with no pay recorded", () => {
  it("Contributions: the person's pay is missing and one note names the job", () =>
    household(async ({ caller }, { samId }) => {
      const summary = await caller.contribution.computeSummary();
      const sam = summary.people.find((p) => p.person.id === samId)!;
      expect(sam.salary).toBeNull();
      expect(sam.totalCompensation).toBeNull();
      expect(quietNotes(summary.unknownTypeNotes)).toEqual(NAMED);
    }));

  it("Paycheck: the person's pay is missing and one note names the job", () =>
    household(async ({ caller }, { samId }) => {
      const summary = await caller.paycheck.computeSummary();
      const sam = summary.people.find((p) => p.person.id === samId)!;
      expect(sam.salary).toBeNull();
      expect(quietNotes(summary.unknownTypeNotes)).toEqual(NAMED);
    }));

  it("Profiles → Salary: no pay for the job, and the total counts the pay recorded", () =>
    household(async ({ caller }, { samId, profileId }) => {
      const view = await caller.salaryProfile.getById({ id: profileId });
      const sam = view!.salaryDetails.find((d) => d.personId === samId)!;
      expect(sam).toMatchObject({
        hasEntry: false,
        effectiveSalary: null,
        estimatedBonus: null,
        formulaBonus: null,
      });
      expect(view!.combinedIncome).toBe(100_000);
    }));

  it("Contribution Profiles: the combined salary is missing, not Alex's alone", () =>
    household(async ({ caller, db }) => {
      db.insert(schema.contributionProfiles)
        .values({ name: "Main", contributionActiveFields: {} })
        .run();
      const list = await caller.contributionProfile.list();
      expect(list.map((p) => p.summary.combinedSalary)).toEqual(
        list.map(() => null),
      );
    }));

  it("Historical: no salary or bonus this year, Alex's still shows, and a note names the job", () =>
    household(async ({ caller }) => {
      const summary = await caller.historical.computeSummary();
      const row = summary.history.find((h) => h.year === thisYear)!;
      expect(row.salaryDetails.Alex?.base).toBe(100_000);
      expect(Object.keys(row.salaryDetails)).toEqual(["Alex"]);
      expect(row.grossIncome).toBe(100_000);
      expect(quietNotes(summary.payNotes)).toEqual(NAMED);
    }));

  it("Historical: a bonus alone is refused, so no $0 salary is recorded", () =>
    household(async ({ caller, db }, { samId }) => {
      await expect(
        caller.historical.upsertSalary({
          personId: samId,
          year: thisYear,
          bonus: 5_000,
        }),
      ).rejects.toThrow(/Quiet Co/);
      expect(db.select().from(schema.historicalSalaries).all()).toEqual([]);
    }));
});

describe("a person's second current job with no pay recorded", () => {
  it("is named on Contributions, which counts every job, not on Paycheck or Historical, which count one", () =>
    household(async ({ caller, db }, { samId }) => {
      db.insert(schema.jobs)
        .values({
          personId: samId,
          employerName: "Side Co",
          startDate: "2022-01-01",
        })
        .run();
      const side = (notes: readonly string[]) =>
        notes.filter((n) => n.includes("Side Co")).length;
      const contribution = await caller.contribution.computeSummary();
      const paycheck = await caller.paycheck.computeSummary();
      const historical = await caller.historical.computeSummary();
      expect(side(contribution.unknownTypeNotes)).toBe(1);
      expect(side(paycheck.unknownTypeNotes)).toBe(0);
      expect(side(historical.payNotes)).toBe(0);
    }, "50000"));
});

describe("recording a year's gross income", () => {
  const record = ({ rawDb }: Ctx) => {
    const asOf = new Date(thisYear, 5, 1);
    return loadEffectiveSalaryProfile(rawDb, null).then((salaries) =>
      loadYearGrossToRecord(rawDb, salaries, asOf),
    );
  };

  it("is refused, naming the job, while one person's job has no pay recorded", () =>
    household(async (ctx) => {
      await expect(record(ctx)).rejects.toThrow(
        /leave out pay that isn't recorded: Quiet Co\./,
      );
    }));

  it("goes ahead once that person's salary for the year is recorded", () =>
    household(async (ctx, { samId }) => {
      await ctx.caller.historical.upsertSalary({
        personId: samId,
        year: thisYear,
        salary: 60_000,
      });
      expect((await record(ctx)).grossIncome).toBe(160_000);
    }));

  it("goes ahead with an entered $0", () =>
    household(async (ctx) => {
      expect((await record(ctx)).grossIncome).toBe(100_000);
    }, "0"));
});

describe("recording a past year's gross income", () => {
  const lastYear = thisYear - 1;
  const record = ({ rawDb }: Ctx) =>
    loadYearGrossToRecord(
      rawDb,
      new Map(),
      new Date(thisYear, 0, 15),
      lastYear,
    );
  const entered = (
    { caller }: Ctx,
    personId: number,
    pay: { salary?: number; bonus?: number },
  ) => caller.historical.upsertSalary({ personId, year: lastYear, ...pay });
  const alexId = ({ db }: Ctx) => db.select().from(schema.people).all()[0]!.id;

  it("is refused, naming each person who held a job that year and has no salary for it", () =>
    household(async (ctx) => {
      await expect(record(ctx)).rejects.toThrow(
        /leave out pay that isn't recorded: Alex, Sam\./,
      );
      await entered(ctx, alexId(ctx), { salary: 100_000 });
      await expect(record(ctx)).rejects.toThrow(
        `${lastYear}'s gross income would leave out pay that isn't recorded: Sam. Record the salary for ${lastYear} on the Historical page ($0 if there was none), then finalize.`,
      );
    }));

  it("goes ahead with an entered $0", () =>
    household(async (ctx, { samId }) => {
      await entered(ctx, alexId(ctx), { salary: 100_000 });
      await entered(ctx, samId, { salary: 0 });
      expect((await record(ctx)).grossIncome).toBe(100_000);
    }));

  it.each([
    ["ended before it", { endDate: `${lastYear - 1}-12-31` }],
    ["started after it", { startDate: `${thisYear}-01-01` }],
  ])("is not held up by a person whose only job %s, or a child", (_, dates) =>
    household(async (ctx, { samId }) => {
      ctx.db
        .update(schema.jobs)
        .set(dates)
        .where(eq(schema.jobs.personId, samId))
        .run();
      await seedPerson(ctx.db, "Robin", "2018-05-05");
      await entered(ctx, alexId(ctx), { salary: 100_000 });
      expect((await record(ctx)).grossIncome).toBe(100_000);
    }),
  );

  it("is refused for a job that ended during the year", () =>
    household(async (ctx, { samId }) => {
      ctx.db
        .update(schema.jobs)
        .set({ endDate: `${lastYear}-01-31` })
        .where(eq(schema.jobs.personId, samId))
        .run();
      await entered(ctx, alexId(ctx), { salary: 100_000 });
      await expect(record(ctx)).rejects.toThrow(/isn't recorded: Sam\./);
    }));

  it("a bonus alone is refused, so no $0 salary is recorded", () =>
    household(async (ctx, { samId }) => {
      await expect(entered(ctx, samId, { bonus: 5_000 })).rejects.toThrow(
        `Sam has no salary recorded for ${lastYear}. Enter the salary first ($0 if there was none), then the bonus.`,
      );
      expect(ctx.db.select().from(schema.historicalSalaries).all()).toEqual([]);
    }));
});

describe("a job whose entered salary is $0", () => {
  it("is $0 on every page, with no note", () =>
    household(async ({ caller }, { samId, profileId }) => {
      const contribution = await caller.contribution.computeSummary();
      const paycheck = await caller.paycheck.computeSummary();
      const view = await caller.salaryProfile.getById({ id: profileId });
      const historical = await caller.historical.computeSummary();
      const of = <P extends { person: { id: number } }>(people: P[]) =>
        people.find((p) => p.person.id === samId)!;
      expect(of(contribution.people).salary).toBe(0);
      expect(of(paycheck.people).salary).toBe(0);
      expect(
        view!.salaryDetails.find((d) => d.personId === samId)!.effectiveSalary,
      ).toBe(0);
      expect(
        historical.history.find((h) => h.year === thisYear)!.salaryDetails.Sam
          ?.base,
      ).toBe(0);
      for (const notes of [
        contribution.unknownTypeNotes,
        paycheck.unknownTypeNotes,
        historical.payNotes,
      ])
        expect(quietNotes(notes)).toEqual([]);
    }, "0"));
});
