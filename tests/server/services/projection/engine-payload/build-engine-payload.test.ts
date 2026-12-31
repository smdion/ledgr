/**
 * buildEnginePayload turns stored rows into the engine's ProjectionInput.
 * These cases cover its household wiring: ages, starting balances, each
 * person's contribution specs and IRS-limit inputs, job dates and notes.
 */
import "../../../../routers/setup-mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import {
  firstRetirementProfileId,
  seedAppSetting,
  seedPerson,
  seedJob,
  seedPerformanceAccount,
  seedFirstProfileWithRaise,
  seedRetirementProfile,
  seedRetirementProfilePerson,
  seedSnapshot,
} from "../../../../routers/setup";
import {
  createTestCaller,
  getSchema,
  markPrimary,
  insertBudgetProfile,
  insertBudgetItem,
  PERSON_VALUES,
  seedRetirementSettings,
  seedContributionAccount,
  seedContributionProfileForAccounts,
} from "./build-engine-payload-helpers";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import type { Db } from "@/lib/db";
import { openingTotals } from "@/lib/pure/accounts/opening-totals";
import { pastTypedBudgetNote } from "@/lib/config/display-labels/retirement-projection";
import { projectionNotCovered } from "@/lib/config/plan-exclusions";

describe("buildEnginePayload — single-person household", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;
  let personId: number;
  let contributionProfileId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;

    personId = await seedPerson(db, "Alex", "1985-06-15");
    await markPrimary(db, personId);
    await seedRetirementSettings(db, personId);
    seedFirstProfileWithRaise(db, null, PERSON_VALUES);
    const jobId = seedJob(db, personId, { annualSalary: "150000" });

    const profileId = await insertBudgetProfile(db, "Main Budget");
    await insertBudgetItem(db, profileId, "Essentials", "Rent", [3000]);

    const perfAcctId = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personId,
    });
    seedSnapshot(db, "2025-06-15", [
      { performanceAccountId: perfAcctId, amount: "250000", taxType: "preTax" },
    ]);
    const contribAcctId = await seedContributionAccount(
      db,
      personId,
      jobId,
      perfAcctId,
    );
    contributionProfileId = await seedContributionProfileForAccounts(db, [
      contribAcctId,
    ]);
  });

  afterAll(() => cleanup());

  it("resolves currentAge and retirementAge from settings", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });

    // Age is derived from dateOfBirth at fetch time — assert it's in the
    // right ballpark rather than hardcoding an exact age that drifts with
    // "today"'s date.
    expect(payload!.household.age).toBeGreaterThanOrEqual(39);
    expect(payload!.household.age).toBeLessThanOrEqual(41);
    expect(payload!.household.planWithdrawalsStartAge).toBe(65);
    expect(
      Object.keys(payload!.baseEngineInput.salaryGrowthRateByPerson),
    ).toEqual([String(payload!.household.primaryPerson.id)]);
  });

  it("a retirement-age what-if moves the whole timeline, not just the year", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const base = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });
    const later = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
      retirementAgeDelta: 2,
    });
    expect(later!.baseEngineInput.withdrawalsStartYear).toBe(
      base!.baseEngineInput.withdrawalsStartYear + 2,
    );
    expect(later!.household.planWithdrawalsStartAge).toBe(
      base!.household.planWithdrawalsStartAge + 2,
    );
    // The saved settings are untouched.
    expect(later!.household.householdPerson.retirementAge).toBe(
      base!.household.householdPerson.retirementAge,
    );
  });

  it("aggregates starting balances from the latest snapshot", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });

    expect(payload!.accounts.portfolioTotal).toBe(250000);
    expect(
      openingTotals(payload!.baseEngineInput.individualAccounts).balances
        .preTax,
    ).toBe(250000);
  });

  it("builds a contribution spec with the seeded personId", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });

    const specs = payload!.baseEngineInput.contributionSpecs;
    expect(specs.length).toBeGreaterThan(0);
    expect(specs[0]?.personId).toBe(personId);
    expect(specs[0]?.category).toBe("401k");
  });
});

describe("buildEnginePayload — two-person household wiring", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;
  let personAId: number;
  let personBId: number;
  let contributionProfileId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;

    // Person A: age ~40. Person B: age ~61 (catch-up eligible territory).
    personAId = await seedPerson(db, "Alex", "1985-01-01");
    personBId = await seedPerson(db, "Sam", "1964-01-01");
    await markPrimary(db, personAId);
    await seedRetirementSettings(db, personAId);
    await seedRetirementSettings(db, personBId);
    seedFirstProfileWithRaise(db, null, PERSON_VALUES);

    const jobAId = seedJob(db, personAId, { annualSalary: "150000" });
    const jobBId = seedJob(db, personBId, { annualSalary: "120000" });

    const profileId = await insertBudgetProfile(db, "Main Budget");
    await insertBudgetItem(db, profileId, "Essentials", "Rent", [3000]);

    const perfAcctA = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personAId,
      accountLabel: "401k A",
    });
    const perfAcctB = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personBId,
      accountLabel: "401k B",
    });
    seedSnapshot(db, "2025-06-15", [
      { performanceAccountId: perfAcctA, amount: "250000", taxType: "preTax" },
      { performanceAccountId: perfAcctB, amount: "400000", taxType: "preTax" },
    ]);
    const contribAcctA = await seedContributionAccount(
      db,
      personAId,
      jobAId,
      perfAcctA,
    );
    const contribAcctB = await seedContributionAccount(
      db,
      personBId,
      jobBId,
      perfAcctB,
    );
    contributionProfileId = await seedContributionProfileForAccounts(db, [
      contribAcctA,
      contribAcctB,
    ]);
  });

  afterAll(() => cleanup());

  it("includes both people in perPersonSettings", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });

    expect(payload!.household.perPersonSettings.length).toBe(2);
    // The plan runs from each person's own dates, never their average.
    const own = payload!.household.perPersonSettings.map(
      (p) => p.birthYear + p.retirementAge,
    );
    expect(payload!.baseEngineInput.withdrawalsStartYear).toBe(
      Math.max(...own),
    );
    // Each person's own raise rate reaches the engine; none typed stays blank, never 0.
    expect(payload!.baseEngineInput.salaryGrowthRateByPerson).toEqual(
      Object.fromEntries(
        payload!.household.perPersonSettings.map((p) => [
          p.personId,
          p.salaryAnnualIncrease === null
            ? null
            : Number(p.salaryAnnualIncrease),
        ]),
      ),
    );
  });

  it("says a household that doesn't fit on one return isn't covered", async () => {
    const notesFiling = async (filingStatus: "Single" | "MFJ") => {
      db.update(sqliteSchema.retirementSettings).set({ filingStatus }).run();
      const data = await fetchRetirementData(appDb, { contributionProfileId });
      const payload = await buildEnginePayload(appDb, data, {
        asOf: new Date(),
      });
      return payload!.baseEngineInput.inputWarnings ?? [];
    };
    const sentence = projectionNotCovered("twoReturns");
    expect(await notesFiling("Single")).toContain(sentence);
    expect((await notesFiling("MFJ")).join()).not.toContain("Not covered");
    // Working years file this year's status, whatever the profile's says.
    seedAppSetting(db, "tax_filing_status", "Single");
    expect(await notesFiling("MFJ")).toContain(sentence);
  });

  it("sends both people's birth years for the IRS-limit caps (H10)", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });

    const people = payload!.baseEngineInput.irsLimitCaps.people;
    expect(people.length).toBe(2);
    expect(people.every((p) => p.birthYear !== null)).toBe(true);
    expect(people.map((p) => p.id).sort()).toEqual(
      [personAId, personBId].sort(),
    );
  });

  it("builds one contribution spec per person, each tagged with its own personId", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });

    const specPersonIds = payload!.baseEngineInput.contributionSpecs
      .map((s) => s.personId)
      .sort();
    expect(specPersonIds).toEqual([personAId, personBId].sort());
  });

  it("aggregates starting balances across both people", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });

    expect(payload!.accounts.portfolioTotal).toBe(650000);
  });
});

describe("buildEnginePayload — an employer match saved below 0", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;
  let contributionProfileId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const personId = await seedPerson(db, "Alex", "1985-06-15");
    await markPrimary(db, personId);
    await seedRetirementSettings(db, personId);
    seedFirstProfileWithRaise(db, null, PERSON_VALUES);
    const jobId = seedJob(db, personId, { annualSalary: "150000" });
    const profileId = await insertBudgetProfile(db, "Main Budget");
    await insertBudgetItem(db, profileId, "Essentials", "Rent", [3000]);
    const perfAcctId = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personId,
    });
    seedSnapshot(db, "2025-06-15", [
      { performanceAccountId: perfAcctId, amount: "250000", taxType: "preTax" },
    ]);
    const contribAcctId = await seedContributionAccount(
      db,
      personId,
      jobId,
      perfAcctId,
      { employerMatchType: "dollar_match", employerMatchValue: "-1500" },
    );
    contributionProfileId = await seedContributionProfileForAccounts(db, [
      contribAcctId,
    ]);
  });

  afterAll(() => cleanup());

  it("reads it as no match, and names the account in the setup notes", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });
    expect(payload!.accounts.employerMatchByCategory["401k"]).toBe(0);
    const notes = (payload!.baseEngineInput.inputWarnings ?? []).filter((w) =>
      w.includes("is below 0, which no employer pays"),
    );
    expect(notes).toHaveLength(1);
    expect(notes[0]).toMatch(
      /^Alex .*'s employer match in the Contribution Profile "Test Contrib Profile"/,
    );
  });
});

describe("buildEnginePayload — job dates bound the years worked", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;
  let personAId: number;
  let personBId: number;
  let contributionProfileId: number;

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-10-28T12:00:00"));
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    personAId = await seedPerson(db, "Alex", "1980-01-01");
    personBId = await seedPerson(db, "Sam", "1990-01-01");
    await markPrimary(db, personAId);
    await seedRetirementSettings(db, personAId);
    await seedRetirementSettings(db, personBId);
    seedFirstProfileWithRaise(db, null, PERSON_VALUES);
    // Alex's job ends in 2030; Sam has no job now and starts one in 2028.
    const jobAId = seedJob(db, personAId, {
      annualSalary: "150000",
      startDate: "2015-01-01",
      endDate: "2030-06-30",
    });
    const jobBId = seedJob(db, personBId, {
      annualSalary: "90000",
      startDate: "2028-03-01",
    });
    const perfA = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personAId,
      accountLabel: "401k A",
    });
    const perfB = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personBId,
      accountLabel: "401k B",
    });
    seedSnapshot(db, "2026-06-15", [
      { performanceAccountId: perfA, amount: "250000", taxType: "preTax" },
    ]);
    contributionProfileId = await seedContributionProfileForAccounts(db, [
      await seedContributionAccount(db, personAId, jobAId, perfA),
      await seedContributionAccount(db, personBId, jobBId, perfB),
    ]);
  });

  afterAll(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("follows a job that ends later and one not started yet, with their years", async () => {
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = (await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    }))!;
    const bei = payload.baseEngineInput;
    expect(
      bei.jobs.map((j) => [j.personId, j.pay, j.startDate, j.endDate]),
    ).toEqual([
      [personAId, 150_000, "2015-01-01", "2030-06-30"],
      [personBId, 90_000, "2028-03-01", null],
    ]);
    // Sam's job, salary and 401(k) are in the projection from the start.
    expect(Object.keys(bei.salaryByPerson).map(Number).sort()).toEqual(
      [personAId, personBId].sort(),
    );
    expect(bei.contributionSpecs.map((s) => s.personId).sort()).toEqual(
      [personAId, personBId].sort(),
    );
  });
});

describe("buildEnginePayload — the one earner isn't the primary person", () => {
  let appDb: Db;
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let cleanup: () => void;
  let contributionProfileId: number;
  let spouseId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    appDb = ctx.rawDb;
    db = ctx.db;
    cleanup = ctx.cleanup;
    const primary = await seedPerson(ctx.db, "Primary", "1985-01-01");
    spouseId = await seedPerson(ctx.db, "Spouse", "1986-01-01");
    await markPrimary(db, primary);
    await seedRetirementSettings(db, primary);
    await seedRetirementSettings(db, spouseId);
    // Each raise rate lives on the person's row in the profile.
    const profileId = await seedRetirementProfile(db);
    await seedRetirementProfilePerson(db, profileId, primary, {
      ...PERSON_VALUES,
      salaryAnnualIncrease: "0",
    });
    await seedRetirementProfilePerson(db, profileId, spouseId, {
      ...PERSON_VALUES,
      salaryAnnualIncrease: "0.05",
    });
    const job = seedJob(ctx.db, spouseId, { annualSalary: "100000" });
    const budget = await insertBudgetProfile(db, "Main Budget");
    await insertBudgetItem(db, budget, "Essentials", "Rent", [3000]);
    const perf = seedPerformanceAccount(ctx.db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: spouseId,
      accountLabel: "401k",
    });
    seedSnapshot(ctx.db, "2025-06-15", [
      { performanceAccountId: perf, amount: "250000", taxType: "preTax" },
    ]);
    const account = await seedContributionAccount(db, spouseId, job, perf);
    contributionProfileId = await seedContributionProfileForAccounts(db, [
      account,
    ]);
  });

  afterAll(() => cleanup());

  it("grows that pay at the earner's own raise, and keeps their overrides, not another profile's", async () => {
    const schema = await getSchema();
    const { id: other } = db
      .insert(sqliteSchema.retirementProfiles)
      .values({ name: "Other", growthChoice: "default" })
      .returning({ id: sqliteSchema.retirementProfiles.id })
      .get();
    const change = { personId: spouseId, projectionYear: 2040 };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
    (db as any)
      .insert(schema.retirementSalaryOverrides)
      .values([
        {
          ...change,
          profileId: firstRetirementProfileId(db),
          overrideSalary: "150000",
        },
        { ...change, profileId: other, overrideSalary: "90000" },
      ])
      .run();
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });
    expect(payload!.baseEngineInput.salaryGrowthRateByPerson).toEqual({
      [spouseId]: 0.05,
    });
    expect(payload!.baseEngineInput.perPersonSalaryOverrides).toEqual([
      { personId: spouseId, year: 2040, value: 150000 },
    ]);
  });
});

describe("each retirement profile stands alone", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const schema = await getSchema();
    const personId = await seedPerson(db, "Jo", "1975-03-03");
    await markPrimary(db, personId);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const anyDb = db as any;
    const [active, other] = ["Active plan", "Other plan"].map(
      (name) =>
        anyDb
          .insert(schema.retirementProfiles)
          .values({ name, growthChoice: "default" })
          .returning({ id: schema.retirementProfiles.id })
          .get().id as number,
    );
    // Jo's only row with an age is in the OTHER profile.
    await seedRetirementSettings(db, personId);
    anyDb.update(schema.retirementSettings).set({ profileId: other }).run();
    anyDb
      .insert(schema.retirementProfilePeople)
      .values({ profileId: other, personId, retirementAge: 50, endAge: 95 })
      .run();
    anyDb
      .insert(schema.appSettings)
      .values({ key: "active_retirement_profile_id", value: active })
      .run();
  });

  afterAll(() => cleanup());

  it("the planned retirement year never comes from another profile's row", async () => {
    const { householdWithdrawalsStart } =
      await import("@/server/services/profiles/retirement-year");
    expect(await householdWithdrawalsStart(appDb, new Date())).toBeNull();
  });
});

describe("the planned retirement year reads each age as the engine does", () => {
  let appDb: Db;
  let cleanup: () => void;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    const db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const schema = await getSchema();
    const alex = await seedPerson(db, "Alex", "1980-01-01");
    await markPrimary(db, alex);
    const sam = await seedPerson(db, "Sam", "1990-01-01");
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const anyDb = db as any;
    const profileId = anyDb
      .insert(schema.retirementProfiles)
      .values({ name: "Plan", growthChoice: "default" })
      .returning({ id: schema.retirementProfiles.id })
      .get().id as number;
    await seedRetirementSettings(db, alex, { profileId });
    // Sam has a settings row but no per-person row: the engine reads the
    // household person's (Alex's) per-person age, 62, for Sam.
    await seedRetirementSettings(db, sam, { profileId });
    anyDb
      .insert(schema.retirementProfilePeople)
      .values({ profileId, personId: alex, retirementAge: 62, endAge: 95 })
      .run();
  });

  afterAll(() => cleanup());

  it("a person with no per-person row is planned at the household age", async () => {
    const { householdWithdrawalsStart } =
      await import("@/server/services/profiles/retirement-year");
    expect(await householdWithdrawalsStart(appDb, new Date())).toBe(1990 + 62);
  });
});

describe("buildEnginePayload — a snapshot row linked to no account", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;
  let snapshotId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    const personId = await seedPerson(db, "Alex", "1985-06-15");
    await markPrimary(db, personId);
    await seedRetirementSettings(db, personId);
    seedFirstProfileWithRaise(db, null, PERSON_VALUES);
    seedJob(db, personId, { annualSalary: "150000" });
    const budgetId = await insertBudgetProfile(db, "Main Budget");
    await insertBudgetItem(db, budgetId, "Essentials", "Rent", [3000]);
    const perfAcctId = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personId,
    });
    snapshotId = seedSnapshot(db, "2025-06-15", [
      { performanceAccountId: perfAcctId, amount: "250000", taxType: "preTax" },
    ]);
  });

  afterAll(() => cleanup());

  const noteOf = async () => {
    const data = await fetchRetirementData(appDb, {});
    const payload = await buildEnginePayload(appDb, data, {
      asOf: new Date(),
    });
    return (payload!.baseEngineInput.inputWarnings ?? []).filter((w) =>
      w.includes("isn't linked to an account"),
    );
  };

  it("puts the unlinked-row note in the projection's input warnings, and none while every row is linked", async () => {
    expect(await noteOf()).toEqual([]);
    const schema = await getSchema();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
    (db as any)
      .insert(schema.portfolioAccounts)
      .values({
        snapshotId,
        performanceAccountId: null,
        amount: "1000",
        taxType: "preTax",
        institution: "Fidelity",
        accountType: "401k",
        ownerPersonId: null,
      })
      .run();
    expect(await noteOf()).toEqual([
      expect.stringMatching(/^1 snapshot row isn't linked to an account/),
    ]);
    // The note is marked as one describing the accounts (Simple leaves it out).
    const data = await fetchRetirementData(appDb, {});
    const input = (await buildEnginePayload(appDb, data, { asOf: new Date() }))!
      .baseEngineInput;
    expect(
      (input.accountNoteAt ?? []).map((i) => input.inputWarnings![i]),
    ).toEqual(await noteOf());
  });
});

describe("buildEnginePayload — a budget figure typed before the projection's first year", () => {
  let db: BetterSQLite3Database<typeof sqliteSchema>;
  let appDb: Db;
  let cleanup: () => void;
  let personId: number;
  let activeProfileId: number;
  let contributionProfileId: number;

  beforeAll(async () => {
    const ctx = await createTestCaller();
    db = ctx.db;
    appDb = ctx.rawDb;
    cleanup = ctx.cleanup;
    personId = await seedPerson(db, "Alex", "1985-06-15");
    await markPrimary(db, personId);
    await seedRetirementSettings(db, personId);
    const schema = await getSchema();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    activeProfileId = (db as any)
      .insert(schema.retirementProfiles)
      .values({ name: "Current Plan", growthChoice: "default" })
      .returning({ id: schema.retirementProfiles.id })
      .get().id;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .update(schema.retirementSettings)
      .set({ profileId: activeProfileId })
      .run();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (db as any)
      .insert(schema.retirementProfilePeople)
      .values({ profileId: activeProfileId, personId, ...PERSON_VALUES })
      .run();
    const jobId = seedJob(db, personId, { annualSalary: "150000" });
    const profileId = await insertBudgetProfile(db, "Main Budget");
    await insertBudgetItem(db, profileId, "Essentials", "Rent", [3000]);
    const perfAcctId = seedPerformanceAccount(db, {
      parentCategory: "Retirement",
      accountType: "401k",
      ownerPersonId: personId,
    });
    seedSnapshot(db, "2025-06-15", [
      { performanceAccountId: perfAcctId, amount: "250000", taxType: "preTax" },
    ]);
    const contribAcctId = await seedContributionAccount(
      db,
      personId,
      jobId,
      perfAcctId,
    );
    contributionProfileId = await seedContributionProfileForAccounts(db, [
      contribAcctId,
    ]);
  });

  afterAll(() => cleanup());

  const warningsWith = async (years: number[]) => {
    const schema = await getSchema();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
    const rawDb = db as any;
    rawDb.delete(schema.retirementBudgetChanges).run();
    for (const projectionYear of years) {
      rawDb
        .insert(schema.retirementBudgetChanges)
        .values({
          profileId: activeProfileId,
          projectionYear,
          overrideMonthlyBudget: "4000",
        })
        .run();
    }
    const data = await fetchRetirementData(appDb, { contributionProfileId });
    const input = (await buildEnginePayload(appDb, data, { asOf: new Date() }))!
      .baseEngineInput;
    return { firstYear: input.asOfDate.getFullYear(), input };
  };

  it("names each such year in one note, and no year at or after the first", async () => {
    const { firstYear, input } = await warningsWith([2030, 2023, 2024, 2025]);
    // The snapshot's day is the projection's "as of", so its first year is 2025.
    expect(firstYear).toBe(2025);
    expect(input.inputWarnings).toContain(
      pastTypedBudgetNote([2023, 2024], 2025),
    );
    expect(
      (input.inputWarnings ?? []).filter((w) => w.includes("2030")),
    ).toEqual([]);
    // Every typed figure still reaches the engine; the note changes nothing it reads.
    expect(input.budgetOverrides.map((o) => o.year).sort()).toEqual([
      2023, 2024, 2025, 2030,
    ]);
  });

  it("adds no note when every typed figure is at or after the first year", async () => {
    const { input } = await warningsWith([2025, 2030]);
    expect(input.inputWarnings ?? []).not.toContainEqual(
      expect.stringContaining("before this projection starts"),
    );
  });
});
