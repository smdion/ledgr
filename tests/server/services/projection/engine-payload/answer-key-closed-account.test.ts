/**
 * Answer key, ENG-34: a closed account takes no contributions. Closing an
 * account (its tracked account's `is_active` off, the only close Ledgr
 * stores) stops every contribution that pays into it, from the as-of day on
 * (owner decision Q-CLOSED-CONTRIB-1225). The money it would have received
 * goes nowhere else: no other account, no overflow, no budget line.
 *
 * One invented household, run through the real reads on a seeded test
 * database: the payload build and the Projection, the Budget's linked
 * lines, and the Contributions page.
 *
 * Alex (born 1980, Single, 46 in 2026: no catch-up) holds one $120,000 job
 * and two 401(k)s at it. The old one is closed (its snapshot row is $0, as
 * the snapshot writer saves a closed account); its contribution row is still
 * on, set to a fixed 6,000 a year. The new one is open, 50,000, set to a
 * fixed 10,000 a year. The clock and the snapshot are 2026-01-01, so 2026 is
 * a whole year. 10,000 is under the 2026 401(k) employee limit, 24,500 (IRS
 * Notice 2025-67), so nothing is capped and nothing overflows.
 *
 * Worked by hand:
 * - 2026: the new 401(k) takes 10,000; the closed one takes 0. Every
 *   account together takes 10,000, not 16,000.
 * - 2027: a fixed 401(k) amount follows its limit's path, 24,500 → 25,500
 *   (Notice 2026-66): 10,000 × 25,500 ÷ 24,500 = 10,408.16. The closed one
 *   still takes 0.
 * - Budget: the new 401(k)'s linked line is 10,000 ÷ 12 = 833.33 a month;
 *   the closed one's is 0, marked unavailable.
 * - Contributions page: Alex's 401(k) elections are 10,000.
 * - Alex also has a closed Traditional IRA whose row is still on (3,000 a year): it takes 0,
 *   and Budget doesn't offer its row to link.
 *
 * A job that ended before the as-of day keeps every row, closed or not: the second household
 * below (owner decision Q-CLOSED-PARTYEAR-1225).
 */
import "../../../../routers/setup-mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import type { Db } from "@/lib/db";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { calculateProjection } from "@/lib/pure/engine";
import { buildDecumulationDefaults } from "@/server/services/projection/projection-run";
import { resolveLinkedBudgetItemAmounts } from "@/server/services/budget/linked-items";
import { contributionRouter } from "@/server/routers/contribution";
import { budgetRouter } from "@/server/routers/budget";
import { paycheckRouter } from "@/server/routers/paycheck";
import { SK_ACTIVE_RETIREMENT_PROFILE_ID } from "@/lib/constants/settings-keys";
import { cents } from "../../../../fixtures/answer-key";
import {
  createTestCallerFor,
  seedBudgetItem,
  seedBudgetProfile,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "../../../../routers/setup";

vi.mock("@/lib/budget-api", () => ({
  getActiveBudgetApi: vi.fn().mockResolvedValue("none"),
  cacheGet: vi.fn().mockResolvedValue(null),
  getClientForService: vi.fn().mockResolvedValue(null),
}));

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  budget: budgetRouter,
  paycheck: paycheckRouter,
});

type SqliteDb = BetterSQLite3Database<typeof sqliteSchema>;

let db: SqliteDb;
let appDb: Db;
let caller: Awaited<ReturnType<typeof createTestCaller>>["caller"];
let cleanup: () => void;
let alex = 0;
const ids = {
  closed: 0,
  open: 0,
  closedRow: 0,
  openRow: 0,
  closedIraRow: 0,
  profile: 0,
};

/** An account (a 401(k) unless named) in the 2026-01-01 snapshot. */
function holding(
  label: string,
  amount: number,
  isActive: boolean,
  accountType: "401k" | "ira" = "401k",
): number {
  const perfId = seedPerformanceAccount(db, {
    accountType,
    parentCategory: "Retirement",
    ownerPersonId: alex,
    accountLabel: label,
    isActive,
  });
  const snap =
    db.select().from(sqliteSchema.portfolioSnapshots).get() ??
    db
      .insert(sqliteSchema.portfolioSnapshots)
      .values({ snapshotDate: "2026-01-01" })
      .returning()
      .get();
  db.insert(sqliteSchema.portfolioAccounts)
    .values({
      snapshotId: snap.id,
      performanceAccountId: perfId,
      amount: String(amount),
      taxType: "preTax",
      institution: "Fidelity",
      accountType,
      parentCategory: "Retirement",
      ownerPersonId: alex,
    })
    .run();
  return perfId;
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-01-01T12:00:00Z"));
  const ctx = await createTestCaller();
  db = ctx.db;
  appDb = ctx.rawDb;
  caller = ctx.caller;
  cleanup = ctx.cleanup;
  db.insert(sqliteSchema.returnRateTable)
    .values({ age: 0, rateOfReturn: "0.05" })
    .run();
  const profileId = db
    .insert(sqliteSchema.retirementProfiles)
    .values({ name: "Invented Plan" })
    .returning({ id: sqliteSchema.retirementProfiles.id })
    .get().id;
  db.insert(sqliteSchema.appSettings)
    .values({ key: SK_ACTIVE_RETIREMENT_PROFILE_ID, value: profileId })
    .run();
  alex = db
    .insert(sqliteSchema.people)
    .values({ name: "Alex", dateOfBirth: "1980-06-15", isPrimaryUser: true })
    .returning({ id: sqliteSchema.people.id })
    .get().id;
  db.insert(sqliteSchema.retirementProfilePeople)
    .values({
      profileId,
      personId: alex,
      retirementAge: 65,
      endAge: 95,
      socialSecurityMonthly: "0",
      ssStartAge: 67,
    })
    .run();
  db.insert(sqliteSchema.retirementSettings)
    .values({
      profileId,
      personId: alex,
      returnAfterRetirement: "0.04",
      annualInflation: "0.03",
      filingStatus: "Single",
    })
    .run();
  const jobId = seedJob(db, alex, {
    annualSalary: "120000",
    startDate: "2010-01-01",
  });
  ids.closed = holding("Alex old 401k", 0, false);
  ids.open = holding("Alex new 401k", 50_000, true);
  const row = (performanceAccountId: number) =>
    seedContributionAccount(db, {
      personId: alex,
      jobId,
      accountType: "401k",
      parentCategory: "Retirement",
      taxTreatment: "pre_tax",
      performanceAccountId,
    });
  ids.closedRow = row(ids.closed);
  ids.openRow = row(ids.open);
  // A closed Traditional IRA Alex funds from take-home pay: its row is still on, set to 3,000.
  ids.closedIraRow = seedContributionAccount(db, {
    personId: alex,
    accountType: "ira",
    parentCategory: "Retirement",
    taxTreatment: "pre_tax",
    performanceAccountId: holding("Alex old IRA", 0, false, "ira"),
  });
  const fixed = (v: number) => ({
    contributionValue: String(v),
    contributionMethod: "fixed_annual",
  });
  ids.profile = seedContributionProfile(db, {
    name: "Answer key",
    contributionActiveFields: {
      contributionAccounts: {
        [ids.closedRow]: fixed(6_000),
        [ids.openRow]: fixed(10_000),
        [ids.closedIraRow]: fixed(3_000),
      },
      deductions: {},
    },
  });
});
afterAll(() => {
  cleanup();
  vi.useRealTimers();
});

/** The household's Projection, as a router runs it. */
async function project() {
  const data = await fetchRetirementData(appDb, {
    contributionProfileId: ids.profile,
  });
  const payload = (await buildEnginePayload(appDb, data, {
    asOf: new Date(),
  }))!;
  return calculateProjection({
    ...payload.baseEngineInput,
    decumulationDefaults: buildDecumulationDefaults(
      { ...payload.settings, fiRate: payload.fiRate },
      { withdrawalTaxPreference: {} },
      payload.distributionTaxRates,
    ),
    accumulationOverrides: [],
    decumulationOverrides: [],
  }).projectionByYear;
}

/** A year's contributions: the closed 401(k)'s, the open one's, every account's, and the overflow. */
async function yearContributions(year: number) {
  const y = (await project()).find((r) => r.year === year)!;
  if (y.phase !== "accumulation") throw new Error(`${year} isn't working`);
  const into = (perfId: number) =>
    y.individualAccountBalances
      .filter((a) => a.performanceAccountId === perfId)
      .reduce((s, a) => s + a.contribution + a.employerMatch, 0);
  return {
    closed: into(ids.closed),
    open: into(ids.open),
    everyAccount: y.individualAccountBalances.reduce(
      (s, a) => s + a.contribution + a.employerMatch,
      0,
    ),
    overflow: y.overflowToBrokerage,
  };
}

describe("answer key: a closed account takes no contributions (ENG-34, Q-CLOSED-CONTRIB-1225)", () => {
  it("engine/ENG-34-closed-2026 [ENG-34] the open 401(k) takes 10,000, the closed one 0, nothing goes elsewhere", async () => {
    cents(await yearContributions(2026), {
      closed: 0,
      open: 10_000,
      everyAccount: 10_000,
      overflow: 0,
    });
  });

  it("engine/ENG-34-closed-2027 [ENG-34] a later year: 10,000 × 25,500 ÷ 24,500 = 10,408.16 to the open one, 0 to the closed one", async () => {
    cents(await yearContributions(2027), {
      closed: 0,
      open: 10_408.16,
      everyAccount: 10_408.16,
      overflow: 0,
    });
  });

  it("budget/ENG-34-closed [ENG-34] the closed 401(k)'s linked line is 0 and unavailable; the open one's is 833.33", async () => {
    const budgetProfileId = await seedBudgetProfile(db, "Closed account test");
    const item = (contributionAccountId: number) => ({
      id: seedBudgetItem(db, budgetProfileId, {
        category: "Savings",
        subcategory: `401k ${contributionAccountId}`,
        contributionAccountId,
      }),
      contributionAccountId,
      amounts: [0],
    });
    const [closed, open] = await resolveLinkedBudgetItemAmounts(
      { db: appDb, scope: { asOf: new Date() } },
      [item(ids.closedRow), item(ids.openRow)],
      1,
      { contribProfileId: ids.profile, salaryProfileId: null },
    );
    cents(
      { closed: closed!.amounts[0]!, open: open!.amounts[0]! },
      { closed: 0, open: 833.33 },
    );
    if (closed!.contribStatus?.[0] !== "account_unavailable")
      throw new Error(
        `closed line status: ${String(closed!.contribStatus?.[0])}`,
      );
  });

  it("contributions/ENG-34-closed [ENG-34] the Contributions page counts the open 401(k)'s 10,000 only", async () => {
    const summary = await caller.contribution.computeSummary({
      contributionProfileId: ids.profile,
    });
    const person = summary.people.find((p) => p.person.id === alex)!;
    const the401k = person.accountTypes.find((t) => t.categoryKey === "401k")!;
    cents(
      { elections: the401k.views.projected.employeeContrib },
      {
        elections: 10_000,
      },
    );
  });

  it("names each row into a closed account on the Contributions page", async () => {
    const summary = await caller.contribution.computeSummary({
      contributionProfileId: ids.profile,
    });
    const closedNotes = summary.unknownTypeNotes.filter((n) =>
      n.includes("pays into an account that is closed"),
    );
    expect(closedNotes).toHaveLength(2);
  });

  it("budget/ENG-34-closed-link [ENG-34] Budget doesn't offer the closed IRA's row to link", async () => {
    const offered = await caller.budget.listContributionAccountsForLinking();
    expect(offered.map((o) => o.id)).not.toContain(ids.closedIraRow);
  });
});

/**
 * The same rule part way through a year, as of 2026-07-01, on a second invented household
 * (each person Single, born 1980, no catch-up):
 *
 * - Drew left Old Co on 2026-03-31 and rolled its 401(k) into an IRA, so that 401(k) is
 *   closed. Old Co paid 52,000 a year biweekly from 2026-01-09: Jan 9, 23, Feb 6, 20, Mar 6,
 *   20, six checks of 2,000 = 12,000. Drew put 10% of pay in, 200 a check = 1,200 pre-tax.
 *   Federal wages: 12,000 − 1,200 = 10,800. FICA (a 401(k) deferral isn't exempt): 12,000 ×
 *   7.65% = 918. Evan's job and 401(k) are Drew's, but the 401(k) is still open: closing it
 *   changes nothing about the job's year, federal withholding included.
 * - Blake left a job the same way (the same 1,200 in), then started at New Co on 2026-04-01,
 *   paid biweekly from Apr 3: 20 checks to Dec 25. Blake asks 31,850 a year into its open
 *   401(k), 31,850 × 20 ÷ 26 = 24,500 on those checks. The 2026 limit is 24,500 (IRS Notice
 *   2025-67), so New Co's 401(k) takes 24,500 − 1,200 = 23,300, and 1,200 is over.
 * - Casey holds one job (120,000) and two 401(k)s at it: the old one closed, the new one open
 *   at a fixed 10,000. The match terms sit on the old one's entry: 50% of what goes in, up to
 *   6% of pay. The new one keeps them: 120,000 × min(10,000 ÷ 120,000, 6%) × 50% = 3,600.
 *   A profile whose old-row entry sets no match gives 0.
 */
describe("answer key: a closed account part way through a year (ENG-34, Q-CLOSED-PARTYEAR-1225)", () => {
  let t: Awaited<ReturnType<typeof createTestCaller>>;
  const who = { drew: 0, evan: 0, blake: 0, casey: 0 };
  const profiles = { main: 0, noMatch: 0 };

  beforeAll(async () => {
    vi.setSystemTime(new Date("2026-07-01T12:00:00"));
    t = await createTestCaller();
    const entries: Record<string, Record<string, string>> = {};
    const noMatch: Record<string, Record<string, string>> = {};
    const tenPercent = {
      contributionValue: "10",
      contributionMethod: "percent_of_salary",
    };
    /** A 401(k) at `jobId` paying into a tracked account, open or closed. */
    const plan = (personId: number, jobId: number, isActive: boolean) =>
      seedContributionAccount(t.db, {
        personId,
        jobId,
        performanceAccountId: seedPerformanceAccount(t.db, {
          ownerPersonId: personId,
          accountLabel: `401k ${personId}-${jobId}`,
          isActive,
        }),
      });
    const leaver = async (name: string, closed: boolean) => {
      const id = await seedPerson(t.db, name, "1980-06-15");
      const job = seedJob(t.db, id, {
        employerName: "Old Co",
        annualSalary: "52000",
        payWeek: "even",
        anchorPayDate: "2026-01-09",
        startDate: "2015-01-01",
        endDate: "2026-03-31",
        w4FilingStatus: "Single",
      });
      entries[String(plan(id, job, !closed))] = tenPercent;
      return id;
    };
    who.drew = await leaver("Drew", true);
    who.evan = await leaver("Evan", false);
    who.blake = await leaver("Blake", true);
    const newCo = seedJob(t.db, who.blake, {
      employerName: "New Co",
      annualSalary: "52000",
      payWeek: "even",
      anchorPayDate: "2026-04-03",
      startDate: "2026-04-01",
      w4FilingStatus: "Single",
    });
    entries[String(plan(who.blake, newCo, true))] = {
      contributionValue: "31850",
      contributionMethod: "fixed_annual",
    };
    who.casey = await seedPerson(t.db, "Casey", "1980-06-15");
    const caseyJob = seedJob(t.db, who.casey, { w4FilingStatus: "Single" });
    const oldRow = String(plan(who.casey, caseyJob, false));
    const newRow = String(plan(who.casey, caseyJob, true));
    const terms = {
      employerMatchType: "percent_of_contribution",
      employerMatchRate: "0.5",
      employerMaxMatchPct: "0.06",
    };
    entries[oldRow] = {
      contributionValue: "6000",
      contributionMethod: "fixed_annual",
      ...terms,
    };
    entries[newRow] = {
      contributionValue: "10000",
      contributionMethod: "fixed_annual",
    };
    Object.assign(noMatch, entries, {
      [oldRow]: { ...entries[oldRow], employerMatchType: "none" },
    });
    const profile = (name: string, accounts: typeof entries) =>
      seedContributionProfile(t.db, {
        name,
        contributionActiveFields: {
          contributionAccounts: accounts,
          deductions: {},
        },
      });
    profiles.main = profile("Main", entries);
    profiles.noMatch = profile("No old match", noMatch);
  });
  afterAll(() => t.cleanup());

  it("paycheck/ENG-34-ended-closed [ENG-34] an ended job's closed 401(k) keeps its pre-tax money: federal wages 10,800, withholding as if open", async () => {
    const summary = await t.caller.paycheck.computeSummary({
      contributionProfileId: profiles.main,
    });
    const of = (id: number) => summary.people.find((p) => p.person.id === id)!;
    const [drew, evan] = [of(who.drew), of(who.evan)];
    cents(
      {
        salary: drew.earnings!.salary,
        preTax: drew.earnings!.preTaxFederal,
        federalWages: drew.earnings!.federalWages,
        federalWithheldVsOpen:
          drew.otherJobsWithheld.federal - evan.otherJobsWithheld.federal,
        ficaWithheld: drew.otherJobsWithheld.fica,
      },
      {
        salary: 12_000,
        preTax: 1_200,
        federalWages: 10_800,
        federalWithheldVsOpen: 0,
        ficaWithheld: 918,
      },
    );
  });

  it("contributions/ENG-34-ended-room [ENG-34] the new job's 401(k) takes 24,500 − 1,200 = 23,300", async () => {
    const summary = await t.caller.contribution.computeSummary({
      contributionProfileId: profiles.main,
    });
    const blake = summary.people.find((p) => p.person.id === who.blake)!;
    const newPlan = blake.accountTypes.find(
      (a) => a.categoryKey === "401k" && !a.endedJob,
    )!;
    cents(
      {
        employee: newPlan.views.projected.employeeContrib,
        over: newPlan.overBy,
      },
      { employee: 23_300, over: 1_200 },
    );
  });

  it("contributions/ENG-34-sibling-match [ENG-34] the open 401(k) keeps the match on the closed one's entry: 3,600; none set there gives 0", async () => {
    const match = async (contributionProfileId: number) => {
      const summary = await t.caller.contribution.computeSummary({
        contributionProfileId,
      });
      const casey = summary.people.find((p) => p.person.id === who.casey)!;
      return casey.accountTypes.find((a) => a.categoryKey === "401k")!
        .employerMatch;
    };
    cents(
      { kept: await match(profiles.main), none: await match(profiles.noMatch) },
      { kept: 3_600, none: 0 },
    );
  });
});
