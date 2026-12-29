/**
 * One tracked account's money so far this year counts once on Contributions, however many
 * rows pay into it: a person's and a joint row, or rows under both parent categories. Each
 * row holds its share of the one split (splitYtdActuals). Invented households only.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { savingsPace } from "@/lib/pure/savings/savings-pace";
import {
  adminSession,
  createTestCallerFor,
  createViewerSessionWithPermissions,
  seedAppSetting,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  viewerSession,
} from "./setup";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import type {
  ContributionMethod,
  TaxTreatment,
} from "@/lib/config/enum-values";
import { isRetirementMoney } from "@/lib/config/account-types";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { addMoney } from "@/lib/pure/contributions/account-money-shares";
import { savingsRateReadingOf } from "@/lib/pure/contributions/savings-rate-reading";
import { contributionRouter } from "@/server/routers/contribution";
import { readsOf } from "@/server/data/request-scope";
import {
  loadLiveContributions,
  toPaceInput,
} from "@/server/services/investments/live-contributions";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});

const { activeService } = vi.hoisted(() => ({ activeService: vi.fn() }));
vi.mock("@/lib/budget-api", () => ({
  getActiveBudgetApi: activeService,
  cacheGet: vi.fn().mockResolvedValue(null),
  getClientForService: vi.fn().mockResolvedValue(null),
}));

type Payer = keyof typeof EARNERS;
/** Cal has no current job: his ended. Dee's job has paid no check yet. */
const EARNERS = {
  Ana: { annualSalary: "120000" },
  Ben: { annualSalary: "60000" },
  /** Paid Mar 6, the day before Ledgr's clock. */
  Eve: { annualSalary: "120000", anchorPayDate: "2026-01-09" },
  Cal: { annualSalary: "60000", endDate: "2026-02-13" },
  Dee: {
    annualSalary: "60000",
    startDate: "2026-03-05",
    anchorPayDate: "2026-03-13",
  },
};
type Row = {
  /** Whose row it is; null: a joint row the household pays. */
  payer: Payer | null;
  parentCategory: "Retirement" | "Portfolio";
  method: ContributionMethod;
  value: string;
  /** The person's own row, paid by no job. */
  noJob?: true;
  /** Paid by an old job of the person's (OLD_JOBS); their job since then started Feb 16. */
  oldJob?: keyof typeof OLD_JOBS;
  /** Pays into an account of its own, with $1,500 in so far, not the shared one. */
  ownAccount?: true;
  /** Pays into no tracked account, so it has no figures so far. */
  untracked?: true;
  /** After-tax when left out. */
  taxTreatment?: TaxTreatment;
  /** Employer dollars a year. */
  employer?: string;
};
/** Last days: after 3 checks this year, after 1 check, and before this year's first. */
const OLD_JOBS = {
  february: { endDate: "2026-02-13" },
  january: { endDate: "2026-01-16" },
  lastYear: { endDate: "2025-11-28" },
};
const NEW_JOB = { startDate: "2026-02-16" };
const own = (payer: Payer, row: Partial<Row> = {}): Row => ({
  payer,
  parentCategory: "Portfolio",
  method: "fixed_monthly",
  value: "500",
  noJob: true,
  ...row,
});
const payroll = (
  payer: Payer,
  percent: string,
  parentCategory: Row["parentCategory"] = "Portfolio",
): Row => ({
  payer,
  parentCategory,
  method: "percent_of_salary",
  value: percent,
});
const oldPayroll = (
  payer: Payer,
  percent: string,
  parentCategory?: Row["parentCategory"],
  oldJob: Row["oldJob"] = "february",
): Row => ({ ...payroll(payer, percent, parentCategory), oldJob });
const joint = (
  monthly: string,
  parentCategory: Row["parentCategory"] = "Portfolio",
): Row => ({
  payer: null,
  parentCategory,
  method: "fixed_monthly",
  value: monthly,
});

type Caller = Awaited<ReturnType<typeof createTestCaller>>;
const open: Caller[] = [];
afterEach(() => {
  for (const t of open.splice(0)) t.cleanup();
});

/** The earners the rows name, and one shared brokerage every row pays into: $3,000 in so far,
 *  $600 of it employer money. `synced`: a SimpleFIN feed saw $1,000 more since the last
 *  update. Ledgr's clock reads Mar 7, 2026. `session`: who reads the page. */
async function household(
  rows: Row[],
  synced = false,
  session = adminSession,
  /** Each account's Performance rows this year. "both": a second, inactive one holds $1,000 more. */
  performanceRows: "active" | "inactive" | "both" = "active",
  /** People with a job and no contribution of their own. */
  savingNothing: Payer[] = [],
  /** Who also holds a job since Feb 16 with no salary in the Salary Profile. */
  unrecorded?: Payer,
) {
  const t = await createTestCaller(session);
  open.push(t);
  const { db } = t;
  const earners = new Map<
    Payer,
    { personId: number; jobId: number; oldJobIds: Map<Row["oldJob"], number> }
  >();
  for (const payer of [...rows.map((r) => r.payer), ...savingNothing]) {
    if (payer === null || earners.has(payer)) continue;
    const personId = await seedPerson(db, payer, "1988-05-05");
    const oldJobIds = new Map<Row["oldJob"], number>();
    for (const { payer: earner, oldJob } of rows) {
      if (earner !== payer || !oldJob || oldJobIds.has(oldJob)) continue;
      const job = {
        ...EARNERS[payer],
        startDate: "2020-01-01",
        anchorPayDate: null,
        ...OLD_JOBS[oldJob],
      };
      oldJobIds.set(oldJob, seedJob(db, personId, job));
    }
    earners.set(payer, {
      personId,
      oldJobIds,
      jobId: seedJob(db, personId, {
        ...(oldJobIds.size > 0 && NEW_JOB),
        ...EARNERS[payer],
      }),
    });
    if (payer === unrecorded)
      db.insert(sqliteSchema.jobs)
        .values({ personId, employerName: "Quiet Co", ...NEW_JOB })
        .run();
  }
  const trackedAccount = (accountLabel: string, totalContributions: string) => {
    const id = seedPerformanceAccount(db, {
      institution: "Example Bank",
      accountType: "brokerage",
      accountLabel,
      ownershipType: "joint",
      parentCategory: "Portfolio",
    });
    const performanceRow = {
      year: 2026,
      institution: "Example Bank",
      accountLabel,
      beginningBalance: "10000",
      totalContributions,
      employerContributions: "600",
      figuresThrough: synced ? "2026-03-01" : "2026-03-07",
      yearlyGainLoss: "0",
      endingBalance: "13000",
      parentCategory: "Portfolio" as const,
      performanceAccountId: id,
      isActive: performanceRows !== "inactive",
    };
    db.insert(sqliteSchema.accountPerformance).values(performanceRow).run();
    if (performanceRows === "both")
      db.insert(sqliteSchema.accountPerformance)
        .values({
          ...performanceRow,
          accountLabel: `${accountLabel} (closed)`,
          totalContributions: "1000",
          employerContributions: "0",
          isActive: false,
        })
        .run();
    return id;
  };
  const performanceAccountId = trackedAccount("Shared", "3000");
  seedAppSetting(
    db,
    "performance_last_updated",
    synced ? "2026-03-01T12:00:00Z" : "2026-03-07T12:00:00Z",
  );
  if (synced) {
    const feed = db
      .insert(sqliteSchema.simplefinAccounts)
      .values({
        externalAccountId: "shared",
        orgName: "Example Bank",
        accountName: "Shared",
        lastBalance: "14000",
        linkedPerformanceAccountId: performanceAccountId,
      })
      .returning()
      .get().id;
    db.insert(sqliteSchema.investmentTransactions)
      .values({
        simplefinAccountId: feed,
        externalId: "t1",
        posted: "2026-03-05",
        amount: "1000",
        description: "DEPOSIT",
        pending: false,
      })
      .run();
  }
  const contributionAccounts: Record<string, Record<string, string>> = {};
  for (const r of rows) {
    const earnerOf = r.payer === null ? null : earners.get(r.payer);
    const id = seedContributionAccount(db, {
      personId: earnerOf?.personId ?? null,
      jobId: r.noJob
        ? null
        : ((r.oldJob ? earnerOf?.oldJobIds.get(r.oldJob) : earnerOf?.jobId) ??
          null),
      ...(r.employer && {
        employerMatchType: "fixed_annual",
        employerMatchValue: r.employer,
      }),
      ownership: earnerOf ? "individual" : "joint",
      accountType: "brokerage",
      taxTreatment: r.taxTreatment ?? "after_tax",
      parentCategory: r.parentCategory,
      performanceAccountId: r.ownAccount
        ? trackedAccount(`Own ${rows.indexOf(r)}`, "1500")
        : r.untracked
          ? null
          : performanceAccountId,
    });
    contributionAccounts[String(id)] = {
      contributionMethod: r.method,
      contributionValue: r.value,
    };
  }
  const profileId = seedContributionProfile(db, {
    contributionActiveFields: { contributionAccounts },
  });
  const active = { key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: profileId };
  db.insert(sqliteSchema.appSettings)
    .values(active)
    .onConflictDoUpdate({ target: sqliteSchema.appSettings.key, set: active })
    .run();

  const summary = await t.caller.contribution.computeSummary();
  const live = await loadLiveContributions(
    t.rawDb,
    new Date(),
    readsOf(t.rawDb),
    session !== viewerSession,
  );
  const liveAccount = live.accounts.find(
    (c) => c.performanceAccountId === performanceAccountId,
  )!;
  const account = addMoney(liveAccount.recorded, liveAccount.estimated);
  type View = "projected" | "ytd" | "blended";
  const personOf = (name: string) =>
    summary.people.find((p) => p.person.name === name)!;
  const reading = (viewMode: View) =>
    savingsRateReadingOf(
      summary,
      {
        match: "include",
        includePortfolio: true,
        highIncomeLine: 1_000_000,
        bars: null,
      },
      { viewMode },
    );
  const savings = (view: View) => reading(view).withMatch.counted;
  /** Employee and employer dollars on a set of cards. */
  const dollars = (cards: typeof summary.jointAccountTypes, view: View) => [
    roundToCents(sumBy(cards, (a) => a.views[view].employeeContrib)),
    roundToCents(sumBy(cards, (a) => a.views[view].employerMatch)),
  ];
  const under = (parent: Row["parentCategory"], view: View) =>
    dollars(
      [
        ...summary.people.flatMap((p) => p.accountTypes),
        ...summary.jointAccountTypes,
      ].filter(
        (a) =>
          isRetirementMoney(a.parentCategory) === isRetirementMoney(parent),
      ),
      view,
    );
  return {
    account,
    /** A person's pay on their card: the salary and this year's pay. */
    pay: (name: string) => [
      personOf(name).salary,
      personOf(name).totalCompensation,
    ],
    /** What the Dashboard's savings pace reads as recorded for the shared account. */
    paceRecorded: toPaceInput(liveAccount).recorded,
    /** What it expects there at year-end. */
    paceYearEnd: savingsPace([toPaceInput(liveAccount)], 0).total.yearEnd,
    of: (name: string, view: View) =>
      dollars(personOf(name).accountTypes, view),
    /** Each of a person's lines, employer money included. */
    lines: (name: string) =>
      personOf(name).accountTypes.map((a) => ({
        endedJob: a.endedJob !== undefined,
        planned: a.totalContrib,
        soFar: roundToCents(a.views.ytd.totalContrib),
        yearEnd: roundToCents(a.views.blended.totalContrib),
      })),
    /** A person's total, employer money included. */
    personTotal: (name: string, view: View) =>
      roundToCents(personOf(name).totals.views[view].totalWithMatch),
    /** The household's savings rate, as a percent. */
    rate: (view: View) => roundToCents(savings(view).rate * 100),
    /** The rate's split by tax side, as percents of pay. */
    split: (view: View) =>
      savings(view).groups.flatMap((g) =>
        g.lines.map((l) => [l.key, roundToCents(l.share * 100)]),
      ),
    /** A person's own savings rate, joint cards left out, as a percent. */
    personRate: (name: string, view: View) => {
      const { id } = personOf(name).person;
      const own = reading(view).perPerson.find((p) => p.personId === id)!;
      return roundToCents(own.rate * 100);
    },
    /** Why the household's rate reads as it does, and whether a person has no pay yet. */
    verdict: (view: View) => reading(view).verdict.kind,
    noPayYet: (name: string, view: View) => {
      const { id } = personOf(name).person;
      return reading(view).perPerson.find((p) => p.personId === id)!.noPayYet;
    },
    joint: (view: View) => dollars(summary.jointAccountTypes, view),
    under,
    /** Every card's dollars, and what the household totals (the savings rate's) add up to. */
    cards: (view: View) =>
      dollars(
        [
          ...summary.people.flatMap((p) => p.accountTypes),
          ...summary.jointAccountTypes,
        ],
        view,
      ),
    total: (view: View) => roundToCents(savings(view).total),
  };
}

describe.each(["ynab", "actual"])("with %s connected", (service) => {
  it.each([
    { who: "one payroll row and one joint row", rows: [payroll("Ana", "5")] },
    {
      who: "two people's payroll rows and one joint row",
      rows: [payroll("Ana", "5"), payroll("Ben", "5")],
    },
    {
      who: "a payroll row under the other parent category",
      rows: [payroll("Ana", "5", "Retirement")],
    },
    {
      who: "joint rows alone, under both parent categories",
      rows: [joint("500", "Retirement")],
    },
    {
      who: "a row of a job that ended and one joint row",
      rows: [payroll("Cal", "5")],
    },
    {
      who: "a payroll row, another person's own row and one joint row",
      rows: [payroll("Ana", "5"), own("Ben")],
    },
  ])(
    "$who: the account's money so far counts once, manual or synced",
    async ({ rows }) => {
      activeService.mockResolvedValue(service);
      for (const synced of [false, true]) {
        const h = await household([...rows, joint("500")], synced);
        const { contributions, employerMatch } = h.account;
        expect(contributions + employerMatch).toBe(synced ? 4000 : 3000);
        expect(h.cards("ytd")).toEqual([contributions, employerMatch]);
        expect(h.total("ytd")).toBe(contributions + employerMatch);
      }
    },
  );
});

/** [employee, employer] on a card; [dollars, savings rate %] for the household. */
describe("a person's row with no share, beside Ana's paid 5% payroll row", () => {
  it.each([
    {
      who: "Ben's own $500 a month",
      rows: [own("Ben")],
      card: { ytd: [0, 0], yearEnd: [5000, 0] },
      household: { ytd: [3000, 8.67], yearEnd: [12846.15, 7.14] },
    },
    {
      who: "Ben's own $500 a month with $1,200 a year from an employer",
      rows: [own("Ben", { employer: "1200" })],
      card: { ytd: [0, 0], yearEnd: [5000, 1000] },
      household: { ytd: [3000, 8.67], yearEnd: [13846.15, 7.69] },
    },
    {
      who: "Ben's own $6,000 once a year",
      rows: [own("Ben", { method: "fixed_annual", value: "6000" })],
      // The account's $2,400 is $1,246.15 past Ana's 5 checks, so $4,753.85 isn't in yet.
      card: { ytd: [0, 0], yearEnd: [4753.85, 0] },
      household: { ytd: [3000, 8.67], yearEnd: [12600, 7] },
    },
    {
      // No current job: his money counts, over Ana's pay alone.
      who: "Cal's own $500 a month, with no current job",
      rows: [own("Cal")],
      card: { ytd: [0, 0], yearEnd: [5000, 0] },
      household: { ytd: [3000, 13], yearEnd: [12846.15, 10.71] },
    },
    {
      // 21 of 26 checks to come: 5% of $60,000 x 21/26. Dee has no pay so far, so the rate so far
      // is over Ana's alone.
      who: "Dee's payroll row, no check paid yet",
      rows: [payroll("Dee", "5")],
      card: { ytd: [0, 0], yearEnd: [2423.08, 0] },
      household: { ytd: [3000, 13], yearEnd: [10269.23, 6.1] },
    },
  ])(
    "$who: $0 so far, and the rest of the year",
    async ({ rows, card, household: whole }) => {
      const h = await household([payroll("Ana", "5"), ...rows]);
      const name = rows[0]!.payer!;
      const cardTotal = (pair: number[]) => roundToCents(pair[0]! + pair[1]!);
      expect({
        card: { ytd: h.of(name, "ytd"), yearEnd: h.of(name, "blended") },
        person: [h.personTotal(name, "ytd"), h.personTotal(name, "blended")],
        household: {
          ytd: [h.total("ytd"), h.rate("ytd")],
          yearEnd: [h.total("blended"), h.rate("blended")],
        },
      }).toEqual({
        card,
        person: [cardTotal(card.ytd), cardTotal(card.yearEnd)],
        household: whole,
      });
    },
  );

  it("Ana's own row under the other parent: her cards add up to her total", async () => {
    const h = await household([
      payroll("Ana", "5"),
      own("Ana", { parentCategory: "Retirement" }),
    ]);
    expect({
      retirement: [
        h.under("Retirement", "ytd"),
        h.under("Retirement", "blended"),
      ],
      portfolio: h.under("Portfolio", "ytd"),
      total: [h.personTotal("Ana", "ytd"), h.personTotal("Ana", "blended")],
      rate: [h.rate("ytd"), h.rate("blended")],
    }).toEqual({
      retirement: [
        [0, 0],
        [5000, 0],
      ],
      portfolio: [2400, 600],
      total: [3000, 12846.15],
      rate: [13, 10.71],
    });
  });
});

/** Ana's job has paid 5 checks and Ben's old job 3, so their 5% expect 10 to 3: $2,307.69 and
 *  $692.31 of the account's $3,000. Ben's new job has paid 2, $4,615.38, and has 21 to come. His
 *  old job's $6,923.08 of pay counts beside its share. */
describe("the share of Ben's old job", () => {
  it.each([
    {
      who: "his own $500 a month takes it",
      rows: [own("Ben")],
      ben: { ytd: [2400, 600], yearEnd: [7400, 600] },
      household: { ytd: [3000, 26], yearEnd: [8000, 13.33] },
    },
    {
      who: "his own $6,000 once a year takes it",
      rows: [own("Ben", { method: "fixed_annual", value: "6000" })],
      // $3,600 of the $6,000 isn't in yet. $6,600 over $60,000.
      ben: { ytd: [2400, 600], yearEnd: [6000, 600] },
      household: { ytd: [3000, 26], yearEnd: [6600, 11] },
    },
    {
      // 5% of $60,000 x 21/26 to come.
      who: "his new job's 5% takes it",
      rows: [payroll("Ben", "5")],
      ben: { ytd: [2400, 600], yearEnd: [4823.08, 600] },
      household: { ytd: [3000, 26], yearEnd: [5423.08, 9.04] },
    },
    {
      who: "beside Ana's payroll row, his own $500 a month takes it and hers keeps its share",
      rows: [payroll("Ana", "5"), own("Ben")],
      ben: { ytd: [553.85, 138.46], yearEnd: [5553.85, 138.46] },
      household: { ytd: [3000, 8.67], yearEnd: [12846.15, 7.14] },
    },
    {
      // The second old job paid 1 check: 10 to 4.
      who: "a second old job's share goes there too",
      rows: [
        oldPayroll("Ben", "5", "Portfolio", "january"),
        payroll("Ana", "5"),
        own("Ben"),
      ],
      ben: { ytd: [685.71, 171.43], yearEnd: [5685.71, 171.43] },
      household: { ytd: [3000, 8.12], yearEnd: [12846.15, 7.05] },
    },
    {
      who: "a job that ended last year has none",
      lastDay: "lastYear" as const,
      rows: [payroll("Ana", "5"), own("Ben")],
      ben: { ytd: [0, 0], yearEnd: [5000, 0] },
      household: { ytd: [3000, 10.83], yearEnd: [12846.15, 7.42] },
    },
    {
      // Over $34,615.38 of pay so far, and $180,000 at Year-end.
      who: "with no other row of his, it has its own line, and its pay counts",
      rows: [payroll("Ana", "5")],
      ben: { ytd: [553.85, 138.46], yearEnd: [553.85, 138.46] },
      household: { ytd: [3000, 8.67], yearEnd: [7846.15, 4.36] },
    },
    {
      // Its first check is Mar 13, so the pay so far is the old job's alone.
      who: "his current job has paid no check yet",
      payer: "Dee" as const,
      rows: [payroll("Dee", "5")],
      ben: { ytd: [2400, 600], yearEnd: [4823.08, 600] },
      household: { ytd: [3000, 43.33], yearEnd: [5423.08, 9.79] },
    },
  ])("$who", async ({ payer: named, rows, lastDay, ben, household: whole }) => {
    const payer: Payer = named ?? "Ben";
    const h = await household([
      oldPayroll(payer, "5", "Portfolio", lastDay),
      ...rows,
    ]);
    expect({
      ben: { ytd: h.of(payer, "ytd"), yearEnd: h.of(payer, "blended") },
      household: {
        ytd: [h.total("ytd"), h.rate("ytd")],
        yearEnd: [h.total("blended"), h.rate("blended")],
      },
    }).toEqual({ ben, household: whole });
  });

  it("divides among his rows by what each expects, or equally", async () => {
    const byPay = await household([
      oldPayroll("Ben", "5"),
      payroll("Ben", "6"),
      payroll("Ben", "2", "Retirement"),
    ]);
    const equally = await household([
      oldPayroll("Ben", "5"),
      own("Ben"),
      own("Ben", { value: "100", parentCategory: "Retirement" }),
    ]);
    const parts = (h: typeof byPay) => [
      h.under("Portfolio", "ytd"),
      h.under("Retirement", "ytd"),
    ];
    expect({ byPay: parts(byPay), equally: parts(equally) }).toEqual({
      byPay: [
        [1800, 450],
        [600, 150],
      ],
      equally: [
        [1200, 300],
        [1200, 300],
      ],
    });
  });

  it("goes to his row under the other parent category when that is his only one", async () => {
    const h = await household([
      oldPayroll("Ben", "5", "Retirement"),
      own("Ben"),
    ]);
    expect(h.under("Portfolio", "ytd")).toEqual([2400, 600]);
    expect(h.under("Retirement", "ytd")).toEqual([0, 0]);
  });

  it.each([
    { who: "his own $500 a month", row: own("Ben"), left: [5000, 0] },
    {
      // 5% of $60,000 x 21/26 to come.
      who: "his new job's 5%",
      row: payroll("Ben", "5"),
      left: [2423.08, 0],
    },
  ])("goes to $who, not the joint row beside it", async ({ row, left }) => {
    const rows = [oldPayroll("Ben", "5"), row, joint("500")];
    for (const session of [adminSession, viewerSession]) {
      const h = await household(rows, false, session);
      expect({
        ben: [h.of("Ben", "ytd"), h.of("Ben", "blended")],
        joint: [h.joint("ytd"), h.joint("blended")],
      }).toEqual({
        ben: [
          [2400, 600],
          [2400 + left[0]!, 600],
        ],
        joint: [
          [0, 0],
          [5000, 0],
        ],
      });
    }
  });

  it("goes to his own row from both of two old jobs, before the joint row", async () => {
    const h = await household([
      oldPayroll("Ben", "5"),
      oldPayroll("Ben", "5", "Portfolio", "january"),
      own("Ben"),
      joint("500"),
    ]);
    expect(h.of("Ben", "ytd")).toEqual([2400, 600]);
    expect(h.joint("ytd")).toEqual([0, 0]);
  });

  it("stays out of the shared account when the old job paid into another one", async () => {
    // His own row and the joint one expect $0, so they share the $3,000 equally.
    const h = await household([
      { ...oldPayroll("Ben", "5"), ownAccount: true },
      own("Ben"),
      joint("500"),
    ]);
    expect(h.lines("Ben")).toEqual([
      { endedJob: false, planned: 6000, soFar: 1500, yearEnd: 6500 },
      { endedJob: true, planned: 0, soFar: 1500, yearEnd: 1500 },
    ]);
    expect(h.joint("ytd")).toEqual([1200, 300]);
    // $4,500 over $4,615.38 of new pay and $6,923.08 of old.
    expect([h.total("ytd"), h.rate("ytd")]).toEqual([4500, 39]);
  });

  it("has a line in the old account and the shared one when he pays into neither", async () => {
    const h = await household([
      payroll("Ana", "5"),
      oldPayroll("Ben", "5"),
      { ...oldPayroll("Ben", "5"), ownAccount: true },
    ]);
    expect(h.lines("Ben").map((l) => [l.endedJob, l.soFar])).toEqual([
      [true, 692.31],
      [true, 1500],
    ]);
  });

  it("is in the rate of a person with no current job, with its pay", async () => {
    const old = { ...payroll("Cal", "5"), ownAccount: true as const };
    const alone = await household([old]);
    // $1,500 over $6,923.08; the year plans nothing.
    expect(alone.lines("Cal")).toEqual([
      { endedJob: true, planned: 0, soFar: 1500, yearEnd: 1500 },
    ]);
    expect([alone.rate("ytd"), alone.rate("blended")]).toEqual([21.67, 21.67]);
    expect(alone.personRate("Cal", "ytd")).toBe(21.67);
    // Beside Ana: $4,500 over $30,000, and $9,346.15 over $126,923.08.
    const both = await household([payroll("Ana", "5"), old]);
    expect([both.rate("ytd"), both.rate("blended")]).toEqual([15, 7.36]);
  });

  it("keeps its line and pay when his current job has no pay recorded", async () => {
    const old = { ...payroll("Cal", "5"), ownAccount: true as const };
    const h = await household([old], false, adminSession, "active", [], "Cal");
    expect(h.pay("Cal")).toEqual([null, null]);
    expect(h.lines("Cal")).toEqual([
      { endedJob: true, planned: 0, soFar: 1500, yearEnd: 1500 },
    ]);
    expect([h.rate("ytd"), h.personRate("Cal", "ytd")]).toEqual([21.67, 21.67]);
  });

  it("brings its whole pay, with the share on his row and the line of its own", async () => {
    const h = await household([
      oldPayroll("Ben", "5"),
      { ...oldPayroll("Ben", "5"), ownAccount: true },
      payroll("Ben", "5"),
    ]);
    expect([h.total("ytd"), h.rate("ytd")]).toEqual([4500, 39]);
    expect(h.personRate("Ben", "ytd")).toBe(39);
  });

  it("on a joint card, brings its pay to the household's rate and not to his own", async () => {
    // His new job's 5% has an account of its own with $1,500 in: $1,500 over $4,615.38 is his
    // own rate, and $4,500 over $11,538.46 the household's.
    const h = await household([
      oldPayroll("Ben", "5"),
      { ...payroll("Ben", "5"), ownAccount: true },
      joint("500"),
    ]);
    expect(h.joint("ytd")).toEqual([2400, 600]);
    expect([h.personRate("Ben", "ytd"), h.rate("ytd")]).toEqual([32.5, 39]);
  });

  it("counts the pay of a person with no current job when a joint card holds it", async () => {
    const h = await household([
      payroll("Ana", "5"),
      payroll("Cal", "5"),
      joint("500"),
    ]);
    // Ana's $23,076.92 and Cal's $6,923.08; Ana's $120,000 and Cal's $6,923.08.
    expect([h.rate("ytd"), h.rate("blended")]).toEqual([10, 10.12]);
  });
});

/** The account holds $3,000 so far: $2,400 of their own and $600 from the employer. The Dashboard's
 *  savings pace reads the same year-end as the cards. */
describe("a once-a-year amount at year-end", () => {
  const yearly = (value: string, employer?: string) =>
    own("Cal", { method: "fixed_annual", value, employer });
  it.each([
    {
      who: "$6,000 a year: the $3,600 not in yet is still to come",
      rows: [yearly("6000")],
      yearEnd: [6000, 600],
    },
    {
      who: "$2,000 a year: more is in already, so nothing is",
      rows: [yearly("2000")],
      yearEnd: [2400, 600],
    },
    {
      who: "$6,000 with $1,000 a year from an employer: each has its own rest",
      rows: [yearly("6000", "1000")],
      yearEnd: [6000, 1000],
    },
    {
      // Ana's $6,000 a year and the $6,000.
      who: "beside a paycheck's contributions: the two plans added",
      rows: [payroll("Ana", "5"), yearly("6000")],
      yearEnd: [12000, 600],
    },
    {
      // $1,000 of the $2,400 is January's and February's $500, and $5,000 of that is to come.
      who: "$1,400 a year beside $500 a month: it is in, so it isn't counted again",
      rows: [own("Cal"), yearly("1400")],
      yearEnd: [7400, 600],
    },
    {
      who: "$5,000 a year beside $500 a month: $3,600 of it isn't in yet",
      rows: [own("Cal"), yearly("5000")],
      yearEnd: [11000, 600],
    },
    {
      who: "a household's joint $6,000",
      rows: [{ ...joint("6000"), method: "fixed_annual" as const }],
      yearEnd: [6000, 600],
    },
  ])("$who", async ({ rows, yearEnd }) => {
    const h = await household(rows);
    expect(h.cards("ytd")).toEqual([2400, 600]);
    expect(h.cards("blended")).toEqual(yearEnd);
    expect(h.paceYearEnd).toBeCloseTo(yearEnd[0]! + yearEnd[1]!, 2);
  });
});

it("a viewer's stored figures: the checks since the last update count once beside a yearly amount", async () => {
  const rows = [
    payroll("Ana", "5"),
    own("Cal", { method: "fixed_annual", value: "6000" }),
  ];
  const h = await household(rows, false, viewerSession);
  // The two plans, as for a viewer who reads the live figures.
  expect(h.cards("blended")).toEqual([12000, 600]);
});

describe("a person with no current job who pays in on their own", () => {
  it("has a card, and a household with no pay has no rate", async () => {
    const h = await household([own("Cal")]);
    expect(h.lines("Cal")).toEqual([
      { endedJob: false, planned: 6000, soFar: 3000, yearEnd: 8000 },
    ]);
    expect([h.total("ytd"), h.total("blended")]).toEqual([3000, 8000]);
    expect([h.rate("ytd"), h.rate("blended")]).toEqual([0, 0]);
  });

  it("shares an account's money so far with a joint row, as anyone does", async () => {
    const h = await household([own("Cal"), joint("500")]);
    expect(h.of("Cal", "ytd")).toEqual([1200, 300]);
    expect(h.joint("ytd")).toEqual([1200, 300]);
  });

  it("takes their ended job's share before the joint row", async () => {
    const h = await household([payroll("Cal", "5"), own("Cal"), joint("500")]);
    expect(h.of("Cal", "ytd")).toEqual([2400, 600]);
    expect(h.joint("ytd")).toEqual([0, 0]);
    // $3,000, and $8,000 with the joint $5,000, over the ended job's $6,923.08.
    expect([h.rate("ytd"), h.rate("blended")]).toEqual([43.33, 187.78]);
  });

  it.each(["fixed_per_period", "percent_of_salary"] as const)(
    "plans $0 for an amount set as %s: no paycheck takes it",
    async (method) => {
      const h = await household([own("Cal", { method, value: "5" })]);
      expect(h.lines("Cal")).toEqual([
        { endedJob: false, planned: 0, soFar: 3000, yearEnd: 3000 },
      ]);
    },
  );
});

/** The last Performance update stored $3,000. A feed saw $1,000 more on Mar 5, which a viewer
 *  with the permission reads, and which marks March's monthly contribution as made. */
describe("a viewer's joint cards, stored figures or live ones", () => {
  it.each([
    {
      who: "beside Ana's payroll row",
      rows: [payroll("Ana", "5"), joint("500")],
      stored: {
        joint: { ytd: [0, 0], yearEnd: [5000, 0] },
        // Ana's $230.77 on Mar 4 came after the update, and is estimated: $3,230.77 over
        // $23,076.92. Her 21 checks to come are $4,846.15.
        household: { ytd: [3230.77, 14], yearEnd: [13076.92, 10.9] },
      },
      live: { ytd: [0, 0], yearEnd: [4500, 0] },
    },
    {
      who: "beside Ben's old job's row, whose share it takes",
      rows: [payroll("Ana", "5"), oldPayroll("Ben", "5"), joint("500")],
      stored: {
        // 3 of 13 parts of $2,630.77, Ana's estimated $230.77 included, and of $600.
        joint: { ytd: [607.1, 138.46], yearEnd: [5607.1, 138.46] },
        // Over Ana's $23,076.92 and Ben's $4,615.38 of new pay and $6,923.08 of old.
        household: { ytd: [3230.77, 9.33], yearEnd: [13076.92, 7.26] },
      },
      live: { ytd: [784.62, 138.46], yearEnd: [5284.62, 138.46] },
    },
    {
      who: "alone under the two parent categories",
      rows: [joint("500"), joint("100", "Retirement")],
      stored: {
        joint: { ytd: [2400, 600], yearEnd: [8400, 600] },
        household: { ytd: [3000, 0], yearEnd: [9000, 0] },
      },
      live: { ytd: [3400, 600], yearEnd: [8800, 600] },
    },
  ])("$who", async ({ rows, stored, live }) => {
    const limited = await household(rows, true, viewerSession);
    const permitted = await household(
      rows,
      true,
      createViewerSessionWithPermissions(["portfolio"]),
    );
    const jointOf = (h: typeof limited) => ({
      ytd: h.joint("ytd"),
      yearEnd: h.joint("blended"),
    });
    expect({
      stored: {
        joint: jointOf(limited),
        household: {
          ytd: [limited.total("ytd"), limited.rate("ytd")],
          yearEnd: [limited.total("blended"), limited.rate("blended")],
        },
      },
      live: jointOf(permitted),
    }).toEqual({ stored, live });
  });
});

describe("pay so far, before a job's first check this year", () => {
  it("has no rate yet when nobody in the household has been paid", async () => {
    const h = await household([payroll("Dee", "5")]);
    // Year-end: $3,000 in and $2,423.08 to come, over 21 checks of $60,000.
    expect([h.verdict("ytd"), h.verdict("blended")]).toEqual([
      "noPayYet",
      "matchCounted",
    ]);
    expect([h.total("ytd"), h.rate("blended")]).toEqual([3000, 11.19]);
  });

  it("is named for the one person, beside a spouse who has been paid", async () => {
    const h = await household([payroll("Ana", "5"), payroll("Dee", "5")]);
    expect(h.verdict("ytd")).toBe("matchCounted");
    expect([h.noPayYet("Dee", "ytd"), h.noPayYet("Ana", "ytd")]).toEqual([
      true,
      false,
    ]);
    expect(h.noPayYet("Dee", "blended")).toBe(false);
  });

  it("is never said of a household with no job", async () => {
    const h = await household([own("Cal")]);
    expect([h.verdict("ytd"), h.noPayYet("Cal", "ytd")]).toEqual([
      "noPay",
      false,
    ]);
  });

  it("is never said in Projected of someone whose only job has ended", async () => {
    const h = await household([payroll("Cal", "5")]);
    expect([h.verdict("projected"), h.noPayYet("Cal", "projected")]).toEqual([
      "noPay",
      false,
    ]);
    expect(h.verdict("ytd")).toBe("matchCounted");
  });

  it.each([
    // $3,000 over Ana's $23,076.92, then over that and Ben's $11,538.46.
    { who: "Dee, with no check paid yet", name: "Dee" as const, rate: 13 },
    { who: "Ben, with 5 checks paid", name: "Ben" as const, rate: 8.67 },
  ])(
    "counts for someone who saves nothing as for anyone: $who",
    async ({ name, rate }) => {
      const h = await household(
        [payroll("Ana", "5")],
        false,
        adminSession,
        "active",
        [name],
      );
      expect([h.total("ytd"), h.rate("ytd")]).toEqual([3000, rate]);
    },
  );
});

describe("a joint row with no figures yet", () => {
  const nothingIn = { ...joint("500"), untracked: true as const };

  it.each([
    {
      who: "Dee, with no check paid yet",
      rows: [payroll("Ana", "5"), payroll("Dee", "5")],
      // $3,000 over Ana's $23,076.92.
      rate: 13,
    },
    {
      who: "Ben, with 5 checks paid",
      rows: [payroll("Ana", "5"), payroll("Ben", "5")],
      // $3,000 over $34,615.38.
      rate: 8.67,
    },
  ])("has no money so far beside Ana and $who", async ({ rows, rate }) => {
    const h = await household([...rows, nothingIn]);
    expect([h.joint("ytd"), h.joint("blended")]).toEqual([
      [0, 0],
      [6000, 0],
    ]);
    expect([h.total("ytd"), h.rate("ytd")]).toEqual([3000, rate]);
  });

  it("has $0 so far beside another joint account's money", async () => {
    const h = await household([joint("500"), nothingIn]);
    expect([h.joint("ytd"), h.total("ytd")]).toEqual([[2400, 600], 3000]);
  });

  it("counts nothing so far when no card has figures, never the planned year", async () => {
    const h = await household([
      { ...payroll("Ana", "5"), untracked: true },
      nothingIn,
    ]);
    // Beside the shared brokerage, where the money may be: not recorded.
    expect([h.joint("ytd"), h.of("Ana", "ytd")]).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect([h.total("ytd"), h.rate("ytd")]).toEqual([0, 0]);
    expect(h.total("blended")).toBe(12000);
  });
});

describe("a person's own row with no figures yet", () => {
  it.each([
    // $3,000 over Ana's $23,076.92, then over that and Ben's $11,538.46.
    { who: "Dee, with no check paid yet", name: "Dee" as const, rate: 13 },
    { who: "Ben, with 5 checks paid", name: "Ben" as const, rate: 8.67 },
  ])(
    "has no money so far when none of theirs has any: $who",
    async ({ name, rate }) => {
      const nothingIn = { ...payroll(name, "5"), untracked: true as const };
      const h = await household([payroll("Ana", "5"), nothingIn]);
      expect([h.of(name, "ytd"), h.personTotal(name, "ytd")]).toEqual([
        [0, 0],
        0,
      ]);
      expect(h.noPayYet(name, "ytd")).toBe(name === "Dee");
      expect(h.of(name, "blended")).toEqual(h.of(name, "projected"));
      expect([h.total("ytd"), h.rate("ytd")]).toEqual([3000, rate]);
    },
  );

  it.each([
    { where: "another account of Ana's", payer: "Ana" as const },
    { where: "Dee's account, no check paid yet", payer: "Dee" as const },
  ])(
    "puts the rate on the tax side the money is on, none on $where",
    async ({ payer }) => {
      const plan = (p: Payer, taxTreatment: TaxTreatment): Row => ({
        ...payroll(p, "5", "Retirement"),
        taxTreatment,
      });
      const h = await household([
        plan("Ana", "pre_tax"),
        { ...plan(payer, "tax_free"), untracked: true },
      ]);
      // $2,400 of Ana's own and $600 from her employer, over $23,076.92 of pay.
      expect(h.split("ytd")).toEqual([
        ["preTax", 10.4],
        ["match", 2.6],
      ]);
      expect(h.split("projected").map(([key]) => key)).toEqual([
        "preTax",
        "taxFree",
      ]);
    },
  );

  it("has $0 so far beside another of theirs, so the lines add up to the total", async () => {
    const h = await household([
      payroll("Ana", "5"),
      { ...own("Ana", { parentCategory: "Retirement" }), untracked: true },
    ]);
    expect(h.lines("Ana").map((l) => [l.planned, l.soFar])).toEqual([
      [6000, 3000],
      [6000, 0],
    ]);
    expect([h.personTotal("Ana", "ytd"), h.rate("ytd")]).toEqual([3000, 13]);
  });
});

describe("an account with an inactive Performance row", () => {
  it.each([
    {
      who: "a joint row alone, and an active row beside the inactive one",
      performanceRows: "both" as const,
      rows: [joint("500")],
      jointCard: { ytd: [3400, 600], yearEnd: [8400, 600] },
      household: [4000, 9000],
      live: { contributions: 3400, employerMatch: 600 },
    },
    {
      who: "a joint row alone",
      rows: [joint("500")],
      jointCard: { ytd: [2400, 600], yearEnd: [7400, 600] },
      household: [3000, 8000],
    },
    {
      who: "a joint row beside Ana's payroll row",
      rows: [payroll("Ana", "5"), joint("500")],
      jointCard: { ytd: [0, 0], yearEnd: [5000, 0] },
      household: [3000, 12846.15],
    },
    {
      // Updated Mar 1. Eve's Mar 6 check, $230.77, is estimated; her 21 to come are $4,846.15.
      who: "a joint row beside Eve's payroll row, with a feed and a check since the last update",
      synced: true,
      rows: [payroll("Eve", "5"), joint("500")],
      jointCard: { ytd: [0, 0], yearEnd: [5000, 0] },
      household: [3230.77, 13076.92],
      estimated: 230.77,
    },
  ])(
    "$who: every viewer reads the money in it, not the planned year",
    async ({
      rows,
      synced = false,
      performanceRows = "inactive" as const,
      jointCard,
      household: totals,
      live = { contributions: 2400, employerMatch: 600 },
      estimated = 0,
    }) => {
      const read = async (session: typeof adminSession) => {
        const h = await household(rows, synced, session, performanceRows);
        return {
          joint: { ytd: h.joint("ytd"), yearEnd: h.joint("blended") },
          household: [h.total("ytd"), h.total("blended")],
          live: h.account,
          paceRecorded: h.paceRecorded,
        };
      };
      const expected = {
        joint: jointCard,
        household: totals,
        live: { ...live, contributions: live.contributions + estimated },
        paceRecorded: live.contributions + live.employerMatch,
      };
      const portfolio = createViewerSessionWithPermissions(["portfolio"]);
      expect({
        withPortfolio: await read(portfolio),
        without: await read(viewerSession),
      }).toEqual({ withPortfolio: expected, without: expected });
    },
  );
});

describe("a shared account's money so far", () => {
  it("goes to the payroll row when the other row is a joint row with no job", async () => {
    const h = await household([payroll("Ana", "5"), joint("500")]);
    expect(h.of("Ana", "ytd")).toEqual([2400, 600]);
    expect(h.joint("ytd")).toEqual([0, 0]);
    // Year-End: what is in, plus each row's own rest of the year (the joint row's 10 months).
    const alone = await household([payroll("Ana", "5")]);
    expect(h.of("Ana", "blended")).toEqual(alone.of("Ana", "blended"));
    expect(h.joint("blended")).toEqual([5000, 0]);
  });

  it("splits by expected pay between two people, and leaves the joint row none", async () => {
    // 5% of $120,000 and of $60,000 over the same checks: 2 to 1.
    const h = await household([
      payroll("Ana", "5"),
      payroll("Ben", "5"),
      joint("500"),
    ]);
    expect(h.of("Ana", "ytd")).toEqual([1600, 400]);
    expect(h.of("Ben", "ytd")).toEqual([800, 200]);
    expect(h.joint("ytd")).toEqual([0, 0]);
  });

  it("splits evenly between joint rows under the two parent categories", async () => {
    const h = await household([joint("500"), joint("100", "Retirement")]);
    expect(h.under("Portfolio", "ytd")).toEqual([1200, 300]);
    expect(h.under("Retirement", "ytd")).toEqual([1200, 300]);
    expect(h.under("Portfolio", "blended")).toEqual([6200, 300]);
    expect(h.under("Retirement", "blended")).toEqual([2200, 300]);
  });

  it("puts an ended job's share, which no card shows, on the joint row", async () => {
    const h = await household([
      payroll("Ana", "5"),
      payroll("Cal", "5"),
      joint("500"),
    ]);
    const without = await household([payroll("Ana", "5"), payroll("Cal", "5")]);
    // Ana's job has paid 5 checks and Cal's 3: 10 to 3.
    expect(h.of("Ana", "ytd")).toEqual([1846.15, 461.54]);
    expect(h.of("Ana", "ytd")).toEqual(without.of("Ana", "ytd"));
    expect(h.joint("ytd")).toEqual([553.85, 138.46]);
  });

  it("splits one person's rows under the two parent categories by expected pay", async () => {
    const h = await household([
      payroll("Ana", "6"),
      payroll("Ana", "2", "Retirement"),
    ]);
    expect(h.under("Portfolio", "ytd")).toEqual([1800, 450]);
    expect(h.under("Retirement", "ytd")).toEqual([600, 150]);
  });

  it("is the joint row's whole when no other row pays into the account", async () => {
    const h = await household([joint("500")]);
    expect(h.joint("ytd")).toEqual([2400, 600]);
    expect(h.joint("blended")).toEqual([7400, 600]);
  });
});
