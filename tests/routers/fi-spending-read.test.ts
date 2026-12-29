/**
 * The FI target's spending, read once on the server (HH-26, HH-47): the
 * active Retirement Profile's "FI target spending" choice reaches Net
 * Worth's FI target and Relocation's.
 *
 * A made-up household: Alex (single, $2,800/mo budget, FI rate empty = 4%)
 * claims $1,000/mo Social Security. Retirement budget mode with a typed
 * $60,000 Retirement budget: ($60,000 − $12,000) ÷ 4% = $1,200,000. With
 * Sam added at $1,500/mo, both benefits count in full: ($60,000 − $30,000)
 * ÷ 4% = $750,000. At $6,000/mo Social Security covers the Retirement
 * budget: no target (decision H1), not $0. The summary also names the
 * spending, with a note where the Retirement budget can't be read as chosen.
 * Relocation's relocation arm reads its own column, the $33,600 Budget:
 * ($33,600 − $12,000) ÷ 4%.
 */
import "./setup-mocks";
import { describe, it, expect, assert } from "vitest";
import {
  createTestCallerFor,
  seedStandardDataset,
  seedFirstProfileWithRaise,
  adminSession,
  type SeededPersonValues,
} from "./setup";
import { ROUTERS_ON_POSTGRES } from "./postgres-router-db";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "@/lib/db/schema-sqlite";
import { netWorthRouter } from "@/server/routers/net-worth";
import { projectionRouter } from "@/server/routers/projection";
import { performanceRouter } from "@/server/routers/performance";
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import type { FiSpendingBasis } from "@/lib/pure/net-worth/fi-target";

const createTestCaller = createTestCallerFor({
  netWorth: netWorthRouter,
  projection: projectionRouter,
  performance: performanceRouter,
});

type TestDb = BetterSQLite3Database<typeof schema>;

const TODAYS_BUDGET = 2800 * 12;

function settingsRow(
  personId: number,
): typeof schema.retirementSettings.$inferInsert {
  return {
    personId,
    returnAfterRetirement: "0.05",
    annualInflation: "0.03",
    filingStatus: "Single",
  };
}

/** A person's Retirement Profile values with the given Social Security. */
function personValues(socialSecurityPia: string): SeededPersonValues {
  return {
    retirementAge: 65,
    endAge: 90,
    socialSecurityPia,
    ssStartAge: 67,
  };
}

/** Alex's household, the given Social Security, and the profile's choice. */
function seed(
  db: TestDb,
  opts: {
    mode: FiSpendingMode;
    ssMonthly: string;
    partnerSsMonthly?: string;
    /** The profile's typed Retirement budget for a year. */
    typedYearly?: string;
    /** The relocation arm spends that typed amount, as the page sends it unpicked. */
    relocationSpendsTyped?: boolean;
  },
) {
  const { typedYearly = "60000" } = opts;
  const { personId, profileId } = seedStandardDataset(db);
  const values = new Map([[personId, personValues(opts.ssMonthly)]]);
  db.insert(schema.retirementSettings).values(settingsRow(personId)).run();
  if (opts.partnerSsMonthly) {
    const partnerId = db
      .insert(schema.people)
      .values({ name: "Sam", dateOfBirth: "1991-06-15" })
      .returning({ id: schema.people.id })
      .get().id;
    db.insert(schema.retirementSettings).values(settingsRow(partnerId)).run();
    values.set(partnerId, personValues(opts.partnerSsMonthly));
  }
  const retirementProfileId = seedFirstProfileWithRaise(db, "0.02", values);
  db.update(schema.retirementProfiles)
    .set({ fiSpending: opts.mode, retirementBudgetAmount: typedYearly })
    .run();
  db.insert(schema.returnRateTable)
    .values({ age: 30, rateOfReturn: "0.07" })
    .run();
  return { budgetProfileId: profileId, retirementProfileId, personId };
}

async function readFiTargets(opts: Parameters<typeof seed>[1]) {
  const { caller, db, cleanup } = await createTestCaller(adminSession);
  try {
    const { budgetProfileId } = seed(db, opts);
    const summary = await caller.netWorth.computeSummary();
    const projection = await caller.projection.computeRelocationFiProjection({
      currentProfileId: budgetProfileId,
      currentBudgetColumn: 0,
      relocationProfileId: budgetProfileId,
      relocationBudgetColumn: 0,
      relocationYearlyExpense: opts.relocationSpendsTyped
        ? Number(opts.typedYearly)
        : null,
      currentExpenseOverride: null,
      currentContributionProfileId: null,
      relocationExpenseOverride: null,
      relocationContributionProfileId: null,
      yearAdjustments: [],
      largePurchases: [],
      moveYear: null,
    });
    assert(projection && "projectionRows" in projection);
    return {
      netWorth: summary.fiTarget,
      projection: [projection.currentFiTarget, projection.relocationFiTarget],
    };
  } finally {
    cleanup();
  }
}

/** Each reader's FI target: Net Worth's and Relocation's current arm at `target`,
 *  its relocation arm at `relocationTarget`. */
function expectEveryReader(
  read: Awaited<ReturnType<typeof readFiTargets>>,
  target: number | null,
  relocationTarget = target,
) {
  const expectTarget = (
    value: number | null | undefined,
    expected: number | null,
  ) => {
    if (expected === null) expect(value).toBeNull();
    else expect(value).toBeCloseTo(expected, 2);
  };
  expectTarget(read.netWorth, target);
  expectTarget(read.projection[0], target);
  expectTarget(read.projection[1], relocationTarget);
}

describe("the FI target reads the active Retirement Profile's FI target spending", () => {
  it("Today's Budget (the default): the active Budget's yearly expenses ÷ the FI rate, no Social Security", async () => {
    const read = await readFiTargets({
      mode: "todays_budget",
      ssMonthly: "1000",
    });
    expectEveryReader(read, TODAYS_BUDGET / 0.04);
  });

  it("Retirement budget: (Retirement budget − Social Security) ÷ the FI rate", async () => {
    const read = await readFiTargets({
      mode: "retirement_budget",
      ssMonthly: "1000",
    });
    expectEveryReader(
      read,
      (60000 - 12000) / 0.04,
      (TODAYS_BUDGET - 12000) / 0.04,
    );
  });

  it("Retirement budget: a relocation arm on the same typed yearly amount has the same target, to the cent", async () => {
    // $50,000 ÷ 12 isn't whole cents: a monthly amount would be $1 off the target.
    const read = await readFiTargets({
      mode: "retirement_budget",
      ssMonthly: "1000",
      typedYearly: "50000",
      relocationSpendsTyped: true,
    });
    expectEveryReader(read, (50000 - 12000) / 0.04);
    expect(read.projection[1]).toBe(read.projection[0]);
  });

  it("Retirement budget: each person's benefit counts in full (H2)", async () => {
    const read = await readFiTargets({
      mode: "retirement_budget",
      ssMonthly: "1000",
      partnerSsMonthly: "1500",
    });
    expectEveryReader(
      read,
      (60000 - 12000 - 18000) / 0.04,
      (TODAYS_BUDGET - 12000 - 18000) / 0.04,
    );
  });

  it("Retirement budget: Social Security above it leaves no FI target (H1), not $0", async () => {
    const read = await readFiTargets({
      mode: "retirement_budget",
      ssMonthly: "6000",
    });
    expectEveryReader(read, null);
  });
});

/** The summary after `change` runs on Alex's household in the given mode. */
async function readSummary(
  mode: FiSpendingMode,
  change: (db: TestDb, sqlite: { pragma: (s: string) => unknown }) => void,
) {
  const { caller, db, sqlite, cleanup } = await createTestCaller(adminSession);
  try {
    seed(db, { mode, ssMonthly: "1000" });
    change(db, sqlite);
    return await caller.netWorth.computeSummary();
  } finally {
    cleanup();
  }
}

const basis = (fields: Partial<FiSpendingBasis>): FiSpendingBasis => ({
  mode: "retirement_budget",
  noProjection: false,
  budgetIssues: [],
  socialSecurityMark: null,
  ...fields,
});

/** A Retirement budget that reads today's Budget's lines, less Social Security. */
const TODAYS_BUDGET_LESS_SS = (TODAYS_BUDGET - 12000) / 0.04;

describe("Net Worth's summary names the spending its FI target covers, never its amounts", () => {
  it("names Today's Budget mode", async () => {
    const summary = await readSummary("todays_budget", () => {});
    expect(summary.fiSpending).toEqual(basis({ mode: "todays_budget" }));
  });

  it("names Retirement budget mode", async () => {
    const summary = await readSummary("retirement_budget", () => {});
    expect(summary.fiSpending).toEqual(basis({}));
  });

  it("says when the Retirement budget is chosen but no projection runs, so the target covers Today's Budget", async () => {
    const summary = await readSummary("retirement_budget", (db) => {
      db.delete(schema.retirementSettings).run();
    });
    expect(summary.fiSpending).toEqual(
      basis({ mode: "todays_budget", noProjection: true }),
    );
    expect(summary.fiTarget).toBeCloseTo(TODAYS_BUDGET / 0.04, 2);
  });

  it("says the same when the Retirement budget is an empty Budget Profile, not that Social Security covers it", async () => {
    // Also with no growth rate: that is a second thing missing, not this one's answer.
    for (const growthRate of [true, false]) {
      const summary = await readSummary("retirement_budget", (db) => {
        const empty = db
          .insert(schema.budgetProfiles)
          .values({ name: "Later", columnLabels: ["Standard"] })
          .returning({ id: schema.budgetProfiles.id })
          .get();
        db.update(schema.retirementProfiles)
          .set({
            retirementBudgetProfileId: empty.id,
            retirementBudgetAmount: null,
          })
          .run();
        if (!growthRate) db.delete(schema.returnRateTable).run();
      });
      expect(summary.fiSpending).toEqual(
        basis({ mode: "todays_budget", noProjection: true }),
      );
      expect(summary.fiTarget).toBeCloseTo(TODAYS_BUDGET / 0.04, 2);
    }
  });

  it("marks a Social Security amount nobody entered, and moves no figure", async () => {
    const withSocialSecurity = (
      mode: FiSpendingMode,
      socialSecurityPia: string | null,
    ) =>
      readSummary(mode, (db) => {
        db.update(schema.retirementProfilePeople)
          .set({ socialSecurityPia })
          .run();
      });
    const missing = await withSocialSecurity("retirement_budget", null);
    expect(missing.fiSpending).toEqual(
      basis({
        socialSecurityMark:
          "Social Security not entered, so the plan counts no benefit at all. An admin can enter the amount, or 0 for none, on the Retirement page.",
      }),
    );
    const typedZero = await withSocialSecurity("retirement_budget", "0");
    expect(typedZero.fiSpending).toEqual(basis({}));
    expect(missing.fiTarget).toBeCloseTo(60000 / 0.04, 2);
    expect(typedZero.fiTarget).toBe(missing.fiTarget);

    // Today's Budget reads no Social Security, so it has nothing to mark.
    const todays = await withSocialSecurity("todays_budget", null);
    expect(todays.fiSpending).toEqual(basis({ mode: "todays_budget" }));
  });

  it("keeps a typed Retirement budget of $0 as the household's answer", async () => {
    const summary = await readSummary("retirement_budget", (db) => {
      db.update(schema.retirementProfiles)
        .set({ retirementBudgetAmount: "0" })
        .run();
    });
    expect(summary.fiSpending).toEqual(basis({}));
    expect(summary.fiTarget).toBeNull();
  });

  it.skipIf(ROUTERS_ON_POSTGRES)(
    "says when the Retirement budget's picked Budget Profile is gone",
    async () => {
      const summary = await readSummary("retirement_budget", (db, sqlite) => {
        sqlite.pragma("foreign_keys = OFF");
        db.update(schema.retirementProfiles)
          .set({ retirementBudgetProfileId: 999, retirementBudgetAmount: null })
          .run();
      });
      expect(summary.fiSpending).toEqual(
        basis({ budgetIssues: ["profile_gone"] }),
      );
      expect(summary.fiTarget).toBeCloseTo(TODAYS_BUDGET_LESS_SS, 2);
    },
  );

  it.skipIf(ROUTERS_ON_POSTGRES)(
    "says when the Retirement budget's saved amount can't be read",
    async () => {
      const summary = await readSummary("retirement_budget", (db) => {
        db.update(schema.retirementProfiles)
          .set({ retirementBudgetAmount: "abc" })
          .run();
      });
      expect(summary.fiSpending).toEqual(
        basis({ budgetIssues: ["amount_unreadable"] }),
      );
      expect(summary.fiTarget).toBeCloseTo(TODAYS_BUDGET_LESS_SS, 2);
    },
  );
});

/** The FI target pair finalizing 2024 records, after `change`, in the given mode. */
async function finalizedPair(
  mode: FiSpendingMode,
  change: (db: TestDb) => void = () => {},
) {
  const { caller, db, cleanup } = await createTestCaller(adminSession);
  try {
    const { personId } = seed(db, { mode, ssMonthly: "1000" });
    const [account] = db.select().from(schema.performanceAccounts).all();
    assert(account);
    db.insert(schema.accountPerformance)
      .values({
        year: 2024,
        performanceAccountId: account.id,
        institution: "Example Bank",
        accountLabel: "401k",
        beginningBalance: "1000",
        totalContributions: "0",
        yearlyGainLoss: "0",
        endingBalance: "1000",
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .run();
    db.insert(schema.historicalSalaries)
      .values({ personId, year: 2024, salary: "90000" })
      .run();
    change(db);
    await caller.performance.finalizeYear({ year: 2024 });
    const row = db
      .select()
      .from(schema.netWorthAnnual)
      .all()
      .find((r) => r.yearEndDate === "2024-12-31");
    return [Number(row?.fiTarget), row?.fiSpending];
  } finally {
    cleanup();
  }
}

describe("finalize records the FI target Net Worth shows, in the profile's FI target spending", () => {
  it("Retirement budget: records its target and the mode", async () => {
    expect(await finalizedPair("retirement_budget")).toEqual([
      (60000 - 12000) / 0.04,
      "retirement_budget",
    ]);
  });

  it("Retirement budget with no projection to read it: records Today's Budget's target and mode", async () => {
    expect(
      await finalizedPair("retirement_budget", (db) => {
        db.delete(schema.retirementSettings).run();
      }),
    ).toEqual([TODAYS_BUDGET / 0.04, "todays_budget"]);
  });
});
