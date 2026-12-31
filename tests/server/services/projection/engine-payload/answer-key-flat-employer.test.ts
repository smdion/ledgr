/**
 * Answer key, ENG-34: an employer that pays a set amount a year pays it
 * whether or not the person puts anything in, so a contribution of $0 with
 * employer money is still a contribution. Worked by hand, never read from
 * `src/`. Invented household only, run through the real payload build on a
 * seeded test database.
 *
 * Ann earns $60,000. She puts nothing in her 401(k); her employer puts in
 * $1,800 a year. Bo earns $70,000, puts in 8% and is matched 100% on the
 * first 4% of pay. Each gets a 3% raise a year. The clock and the snapshot
 * are 2026-01-01 and the first check is January 9, so 2026 is a whole year.
 * Employer money grows with its own person's pay (the Projection's note: "Match
 * grows with salary").
 *
 * Worked by hand:
 * - 2026: Ann 1,800; Bo 4% × 70,000 = 2,800.
 * - 2027: Ann 1,800 × 1.03 = 1,854; Bo 2,800 × 1.03 = 2,884.
 * - 2036, after Bo's last year (retires at 50, in 2035): Ann 1,800 × 1.03^10 =
 *   1,800 × 1.343916 = 2,419.05; Bo 0.
 * - Ann alone (single): the same 1,800 and 1,854. With a 10% Retirement Contribution
 *   Cap from 2028, a cap over $0 adds nothing: 0 of her own, and 1,800 × 1.03^2 =
 *   1,909.62 from her employer.
 * - Their HSAs, family coverage: Ann puts in $0 and her employer $1,000. One
 *   family limit covers both, employer money included (IRC § 223(b)(4)(B), (b)(5)).
 *   2026: 8,750 (Rev. Proc. 2025-19) − 1,000 = 7,750, the most Bo can type. In 2027
 *   Bo's amount grows with the limit to 7,750 × 9,000 ÷ 8,750 = 7,971.43, and the
 *   room is 9,000 (Rev. Proc. 2026-24) − 1,000 × 1.03 = 7,970.
 */
import "../../../../routers/setup-mocks";
import { afterAll, beforeAll, describe, it, vi } from "vitest";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { calculateProjection } from "@/lib/pure/engine";
import type { AccumulationOverride } from "@/lib/pure/engine/types";
import { buildDecumulationDefaults } from "@/server/services/projection/projection-run";
import { contributionRouter } from "@/server/routers/contribution";
import { SK_ACTIVE_RETIREMENT_PROFILE_ID } from "@/lib/constants/settings-keys";
import { cents } from "../../../../fixtures/answer-key";
import { seedGrowthRates } from "../../../../helpers/growth-seed";
import {
  createTestCallerFor,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "../../../../routers/setup";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});

const cleanups: (() => void)[] = [];

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
});
afterAll(() => {
  cleanups.forEach((cleanup) => cleanup());
  vi.useRealTimers();
});

type Entry = { contributionValue: string; contributionMethod: string };

/** A person with a job and a 401(k), its row and its entry in the profile. */
async function worker(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  name: string,
  salary: string,
  match: Partial<typeof sqliteSchema.contributionAccounts.$inferInsert>,
  percent: string,
  endDate?: string,
) {
  const personId = await seedPerson(db, name, "1985-06-15");
  const jobId = seedJob(db, personId, {
    annualSalary: salary,
    payWeek: "even",
    anchorPayDate: "2026-01-09",
    startDate: "2015-01-01",
    endDate,
  });
  const account = seedPerformanceAccount(db, {
    ownerPersonId: personId,
    accountLabel: `${name} 401k`,
  });
  const row = seedContributionAccount(db, {
    personId,
    jobId,
    performanceAccountId: account,
    ...match,
  });
  const entry: Entry = {
    contributionValue: percent,
    contributionMethod: "percent_of_salary",
  };
  return { personId, jobId, account, entries: { [row]: entry } };
}

/** The household's Projection. `withBo`: Ann alone files Single. `hsas`: each has one.
 *  `annEnds`: her job's last day. `changes`: the plan's changes by year. */
async function household({
  withBo = true,
  hsas = false,
  annEnds = undefined as string | undefined,
  changes = [] as AccumulationOverride[],
} = {}) {
  const { db, rawDb, cleanup } = await createTestCaller();
  cleanups.push(cleanup);
  const profileId = db
    .insert(sqliteSchema.retirementProfiles)
    .values({ name: "Invented Plan" })
    .returning({ id: sqliteSchema.retirementProfiles.id })
    .get().id;
  db.insert(sqliteSchema.appSettings)
    .values({ key: SK_ACTIVE_RETIREMENT_PROFILE_ID, value: profileId })
    .run();
  const ann = await worker(
    db,
    "Ann",
    "60000",
    { employerMatchType: "fixed_annual", employerMatchValue: "1800" },
    "0",
    annEnds,
  );
  const bo = withBo
    ? await worker(
        db,
        "Bo",
        "70000",
        {
          employerMatchType: "percent_of_contribution",
          employerMatchValue: "100",
          employerMatchRate: "1",
          employerMaxMatchPct: "0.04",
        },
        "8",
      )
    : null;
  const people = [ann, ...(bo ? [bo] : [])];
  const entries: Record<string, Entry> = Object.assign(
    {},
    ...people.map((p) => p.entries),
  );
  const held = people.map((p) => ({ ...p, accountType: "401k" }));
  const hsaOf = new Map<number, number>();
  for (const p of hsas ? people : []) {
    const account = seedPerformanceAccount(db, {
      accountType: "hsa",
      ownerPersonId: p.personId,
      accountLabel: `HSA ${p.personId}`,
    });
    const row = seedContributionAccount(db, {
      personId: p.personId,
      jobId: p.jobId,
      accountType: "hsa",
      taxTreatment: "hsa",
      hsaCoverageType: "family",
      performanceAccountId: account,
      ...(p === ann && {
        employerMatchType: "fixed_annual",
        employerMatchValue: "1000",
      }),
    });
    entries[row] = {
      contributionValue: p === ann ? "0" : "7750",
      contributionMethod: "fixed_annual",
    };
    hsaOf.set(p.personId, account);
    held.push({ ...p, account, accountType: "hsa" });
  }
  seedSnapshot(
    db,
    "2026-01-01",
    held.map((h) => ({
      performanceAccountId: h.account,
      amount: "20000",
      taxType: h.accountType === "hsa" ? "hsa" : "preTax",
      accountType: h.accountType,
      ownerPersonId: h.personId,
    })),
  );
  for (const p of people) {
    db.insert(sqliteSchema.retirementProfilePeople)
      .values({
        profileId,
        personId: p.personId,
        retirementAge: p === bo ? 50 : 65,
        endAge: 95,
        socialSecurityPia: "0",
        ssStartAge: 67,
        salaryAnnualIncrease: "0.03",
      })
      .run();
    db.insert(sqliteSchema.retirementSettings)
      .values({
        profileId,
        personId: p.personId,
        returnAfterRetirement: "0.04",
        annualInflation: "0.03",
        filingStatus: bo ? "MFJ" : "Single",
      })
      .run();
  }
  seedGrowthRates(db, [{ age: 0, rate: 0.05 }]);
  const contributionProfileId = seedContributionProfile(db, {
    contributionActiveFields: { contributionAccounts: entries, deductions: {} },
  });

  const data = await fetchRetirementData(rawDb, { contributionProfileId });
  const payload = (await buildEnginePayload(rawDb, data, {
    asOf: new Date(),
  }))!;
  const { projectionByYear } = calculateProjection({
    ...payload.baseEngineInput,
    decumulationDefaults: buildDecumulationDefaults(
      { ...payload.plan.settings, fiRate: payload.plan.fiRate },
      payload.plan.distributionTaxRates,
    ),
    accumulationOverrides: changes,
    decumulationOverrides: [],
  });
  /** What an account (every account, unless named) took in: `own` saving and `employer` money. */
  const moneyIn = (year: number, account?: number) => {
    const row = projectionByYear.find((y) => y.year === year)!;
    if (row.phase !== "accumulation") throw new Error(`${year} isn't working`);
    const parts = row.individualAccountBalances.filter(
      (a) => account === undefined || a.performanceAccountId === account,
    );
    return {
      own: parts.reduce((sum, a) => sum + a.contribution, 0),
      employer: parts.reduce((sum, a) => sum + a.employerMatch, 0),
    };
  };
  return { ann, bo, hsaOf, moneyIn };
}

describe("answer key: flat employer money on a contribution of $0 (ENG-34)", () => {
  it("engine/ENG-34-flat-couple [ENG-34] Ann's 1,800 goes on beside Bo's match, each with their own pay", async () => {
    const { ann, bo, moneyIn } = await household();
    cents(
      {
        ann2026: moneyIn(2026, ann.account).employer,
        bo2026: moneyIn(2026, bo!.account).employer,
        ann2027: moneyIn(2027, ann.account).employer,
        bo2027: moneyIn(2027, bo!.account).employer,
        annOwn2027: moneyIn(2027, ann.account).own,
      },
      {
        ann2026: 1_800,
        bo2026: 2_800,
        ann2027: 1_854,
        bo2027: 2_884,
        annOwn2027: 0,
      },
    );
  });

  it("engine/ENG-34-flat-stop [ENG-34] Bo stopping work ends Bo's match, not Ann's money", async () => {
    const { ann, bo, moneyIn } = await household();
    cents(
      {
        ann: moneyIn(2036, ann.account).employer,
        bo: moneyIn(2036, bo!.account).employer,
      },
      { ann: 2_419.05, bo: 0 },
    );
  });

  // The checks through June 30 are 13 of 26 in either year (January 9 to June 26, 2026; January 8 to
  // June 25, 2027). 1,854 × 13 ÷ 26 = 927, and 1,800 × 13 ÷ 26 = 900. Then nothing. Bo's match goes on.
  it.each([
    { annEnds: "2027-06-30", ann: [1_800, 927, 0] },
    { annEnds: "2026-06-30", ann: [900, 0, 0] },
  ])(
    "engine/ENG-34-flat-ends [ENG-34] Ann's job ends $annEnds: her money covers its own checks",
    async ({ annEnds, ann: expected }) => {
      const { ann, bo, moneyIn } = await household({ annEnds });
      cents(
        {
          first: moneyIn(2026, ann.account).employer,
          second: moneyIn(2027, ann.account).employer,
          third: moneyIn(2028, ann.account).employer,
          bo2026: moneyIn(2026, bo!.account).employer,
          bo2027: moneyIn(2027, bo!.account).employer,
        },
        {
          first: expected[0]!,
          second: expected[1]!,
          third: expected[2]!,
          bo2026: 2_800,
          bo2027: 2_884,
        },
      );
    },
  );

  it("engine/ENG-34-flat-single [ENG-34] one person gets the same money", async () => {
    const { ann, moneyIn } = await household({ withBo: false });
    cents(
      {
        first: moneyIn(2026, ann.account).employer,
        second: moneyIn(2027, ann.account).employer,
      },
      { first: 1_800, second: 1_854 },
    );
  });

  it("engine/ENG-34-flat-rate [ENG-34] a contribution cap adds nothing to a contribution of $0, and her employer's money goes on", async () => {
    const { ann, moneyIn } = await household({
      withBo: false,
      changes: [{ year: 2028, contributionRate: 0.1 }],
    });
    cents(
      {
        before: moneyIn(2027).own,
        own: moneyIn(2028).own,
        employer: moneyIn(2028, ann.account).employer,
      },
      { before: 0, own: 0, employer: 1_909.62 },
    );
  });

  it("engine/ENG-34-flat-hsa [ENG-34] Ann's employer HSA money takes its room in the family limit every year", async () => {
    const { ann, bo, hsaOf, moneyIn } = await household({ hsas: true });
    const annHsa = hsaOf.get(ann.personId)!;
    const boHsa = hsaOf.get(bo!.personId)!;
    cents(
      {
        ann2026: moneyIn(2026, annHsa).employer,
        bo2026: moneyIn(2026, boHsa).own,
        ann2027: moneyIn(2027, annHsa).employer,
        bo2027: moneyIn(2027, boHsa).own,
      },
      { ann2026: 1_000, bo2026: 7_750, ann2027: 1_030, bo2027: 7_970 },
    );
  });
});
