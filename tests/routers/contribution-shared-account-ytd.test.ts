/**
 * One tracked account's money so far this year counts once on Contributions, however many
 * rows pay into it: a person's and a joint row, or rows under both parent categories. Each
 * row holds its share of the one split (splitYtdActuals). Invented households only.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTestCallerFor,
  seedAppSetting,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import type { ContributionMethod } from "@/lib/config/enum-values";
import { isRetirementMoney } from "@/lib/config/account-types";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { householdSavings } from "@/lib/pure/contributions/savings-rate";
import { contributionRouter } from "@/server/routers/contribution";
import { readsOf } from "@/server/data/request-scope";
import {
  liveYearToDate,
  loadLiveContributions,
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
/** Cal's job ended, so no card shows his row. Dee's job has paid no check yet. */
const EARNERS = {
  Ana: { annualSalary: "120000" },
  Ben: { annualSalary: "60000" },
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
  /** Employer dollars a year. */
  employer?: string;
};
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
 *  update. Ledgr's clock reads Mar 7, 2026. */
async function household(rows: Row[], synced = false) {
  const t = await createTestCaller();
  open.push(t);
  const { db } = t;
  const earners = new Map<Payer, { personId: number; jobId: number }>();
  for (const { payer } of rows) {
    if (payer === null || earners.has(payer)) continue;
    const personId = await seedPerson(db, payer, "1988-05-05");
    earners.set(payer, {
      personId,
      jobId: seedJob(db, personId, EARNERS[payer]),
    });
  }
  const performanceAccountId = seedPerformanceAccount(db, {
    institution: "Example Bank",
    accountType: "brokerage",
    accountLabel: "Shared",
    ownershipType: "joint",
    parentCategory: "Portfolio",
  });
  db.insert(sqliteSchema.accountPerformance)
    .values({
      year: 2026,
      institution: "Example Bank",
      accountLabel: "Shared",
      beginningBalance: "10000",
      totalContributions: "3000",
      employerContributions: "600",
      yearlyGainLoss: "0",
      endingBalance: "13000",
      parentCategory: "Portfolio",
      performanceAccountId,
    })
    .run();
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
      jobId: r.noJob ? null : (earnerOf?.jobId ?? null),
      ...(r.employer && {
        employerMatchType: "fixed_annual",
        employerMatchValue: r.employer,
      }),
      ownership: earnerOf ? "individual" : "joint",
      accountType: "brokerage",
      taxTreatment: "after_tax",
      parentCategory: r.parentCategory,
      performanceAccountId,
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
  );
  const account = liveYearToDate(
    live.find((c) => c.performanceAccountId === performanceAccountId)!,
  );
  type View = "ytd" | "blended";
  const personOf = (name: string) =>
    summary.people.find((p) => p.person.name === name)!;
  const savings = (view: View) =>
    householdSavings(summary.people, summary.jointAccountTypes, view, {
      excludeMatch: false,
    });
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
    of: (name: string, view: View) =>
      dollars(personOf(name).accountTypes, view),
    /** A person's total, employer money included. */
    personTotal: (name: string, view: View) =>
      roundToCents(personOf(name).totals.views[view].totalWithMatch),
    /** The household's savings rate, as a percent. */
    rate: (view: View) => roundToCents(savings(view).rate * 100),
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
      card: { ytd: [0, 0], yearEnd: [0, 0] },
      household: { ytd: [3000, 8.67], yearEnd: [7846.15, 4.36] },
    },
    {
      // 21 of 26 checks to come: 5% of $60,000 x 21/26. The 4.19% divides by Dee's whole
      // year's pay, a gap LIM-26 states: pay so far alone gives 13%.
      who: "Dee's payroll row, no check paid yet",
      rows: [payroll("Dee", "5")],
      card: { ytd: [0, 0], yearEnd: [2423.08, 0] },
      household: { ytd: [3000, 4.19], yearEnd: [10269.23, 6.1] },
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
    expect(h.of("Ana", "ytd")).toEqual([1600, 400]);
    expect(h.of("Ana", "ytd")).toEqual(without.of("Ana", "ytd"));
    expect(h.joint("ytd")).toEqual([800, 200]);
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
