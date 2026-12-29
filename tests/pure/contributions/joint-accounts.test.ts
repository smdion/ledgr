/**
 * The household's joint rows: their employer money is grouped as the
 * Projection groups it, and rows that share a group are one card whose money
 * is every row's, as the joint totals count it. Invented households only.
 */
import { describe, expect, it } from "vitest";
import {
  contributionGroup,
  newGroupEntry,
} from "@/lib/pure/contributions/contribution-group";
import {
  type AccountMoney,
  accountMoneyShares,
  NOTHING,
} from "@/lib/pure/contributions/account-money-shares";
import { markedSoFar } from "@/lib/pure/contributions/money-so-far";
import { jointAccountRows } from "@/lib/pure/contributions/joint-accounts";
import { jointGroupSnapshot } from "@/lib/pure/contributions/joint-group-snapshot";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";
import { payCalendarDay, payCalendarDayOf } from "@/lib/utils/date";

const single = { filingStatus: "Single" as const, people: [] };

/** A household joint brokerage row, $`monthly` a month, with a flat employer
 *  contribution of $600 a year. */
const jointRow = (
  id: number,
  monthly: number,
  performanceAccountId: number | null = null,
  employerMatchType: "fixed_annual" | "none" = "fixed_annual",
): ContributionAccountRow => ({
  id,
  jobId: null,
  personId: null,
  performanceAccountId,
  accountType: "brokerage",
  parentCategory: "Portfolio",
  subType: null,
  label: null,
  contributionMethod: "fixed_monthly",
  contributionValue: String(monthly),
  taxTreatment: "after_tax",
  employerMatchType,
  employerMatchValue: "600",
  employerMatchRate: null,
  employerMaxMatchPct: null,
  employerMatchTaxTreatment: "pre_tax",
  hsaCoverageType: null,
  isPayrollDeducted: false,
  ownership: "joint",
  fromBonus: undefined,
  capPassed: true,
  isActive: true,
  targetAnnual: null,
  allocationPriority: 0,
  priorYearContribAmount: "0",
  priorYearContribYear: null,
});

const accountNames = new Map([
  [11, "Brokerage One"],
  [12, "Brokerage Two"],
]);

/** Every row's share of what its account holds, $0 with nothing in. */
const soFarOf = (
  rows: ContributionAccountRow[],
  shares: ReadonlyMap<number, AccountMoney> = new Map(),
) =>
  new Map(
    rows.map((r) => [r.id, markedSoFar(shares.get(r.id) ?? NOTHING, NOTHING)]),
  );

function jointMatches(rows: ContributionAccountRow[], names = accountNames) {
  const out: AccountTypeSnapshot[] = [];
  jointAccountRows(
    rows,
    [],
    names,
    payCalendarDayOf("2026-03-01"),
    soFarOf(rows),
    new Map(),
    new Map(),
    {},
    out,
    single,
  );
  return out.map((a) => [a.employerMatch, a.employerMatchAvailable]);
}

describe("jointAccountRows: a joint account's employer money", () => {
  it("is counted once for unlinked joint rows of one type, on their one card", () => {
    // One match group (no job, no person, no tracked account): $600 a year once.
    expect(jointMatches([jointRow(1, 100), jointRow(2, 300)])).toEqual([
      [600, 600],
    ]);
  });

  it("is the group's whole $600 when only one of its rows carries match terms", () => {
    expect(
      jointMatches([jointRow(1, 100), jointRow(2, 300, null, "none")]),
    ).toEqual([[600, 600]]);
  });

  it("is each account's own when the rows pay into different tracked accounts", () => {
    expect(jointMatches([jointRow(1, 100, 11), jointRow(2, 300, 12)])).toEqual([
      [600, 600],
      [600, 600],
    ]);
  });

  it("shares one card for tracked accounts with no name, as contributionGroup groups them", () => {
    // No name to tell them apart: both read as an unnamed brokerage of their parent.
    const rows = [jointRow(1, 100, 11), jointRow(2, 300, 12)];
    expect(jointMatches(rows, new Map())).toEqual([[1200, 1200]]);
  });
});

const job = (id: number, personId: number) => ({
  id,
  personId,
  payPeriod: "biweekly",
  startDate: "2020-01-01",
  endDate: null,
  isSpeculative: false,
});
const jobs = [job(1, 1), job(2, 2)];
const asOf = payCalendarDay(new Date(2026, 5, 15));

const row = (
  id: number,
  value: number,
  extra: Partial<ContributionAccountRow> = {},
): ContributionAccountRow => ({
  capPassed: true,
  id,
  personId: null,
  jobId: null,
  accountType: "brokerage",
  parentCategory: "Portfolio",
  subType: null,
  label: null,
  contributionMethod: "fixed_annual",
  contributionValue: String(value),
  taxTreatment: "after_tax",
  employerMatchType: "none",
  employerMatchValue: null,
  employerMatchRate: null,
  employerMaxMatchPct: null,
  employerMatchTaxTreatment: "pre_tax",
  hsaCoverageType: null,
  isPayrollDeducted: null,
  fromBonus: false,
  ownership: "joint",
  isActive: true,
  performanceAccountId: 7,
  targetAnnual: null,
  allocationPriority: 0,
  priorYearContribAmount: "0",
  priorYearContribYear: null,
  ...extra,
});

const limits = { hsa_individual_limit: 4400, hsa_family_limit: 8750 };
const live = { contributions: 1000, employerMatch: 0 };
function snapshots(
  rows: ContributionAccountRow[],
  actual?: typeof live,
): AccountTypeSnapshot[] {
  const out: AccountTypeSnapshot[] = [];
  const paying = rows
    .filter((r) => r.performanceAccountId === 7)
    .map((r) => ({
      contribId: r.id,
      expectedYtd: 0,
      card: "joint" as const,
      personId: null,
    }));
  jointAccountRows(
    rows,
    jobs,
    new Map([[7, "Shared Brokerage"]]),
    asOf,
    soFarOf(rows, actual && accountMoneyShares(actual, paying).shares),
    new Map(),
    // Six months of a monthly amount are to come on Jun 15. No schedule brings a once-a-year one,
    // and only an account with money in has a share still to come.
    new Map(
      (actual ? paying : []).map(({ contribId }) => [
        contribId,
        rows.find((r) => r.id === contribId)!.contributionMethod ===
        "fixed_monthly"
          ? 1 / 2
          : 0,
      ]),
    ),
    limits,
    out,
    single,
  );
  return out;
}

describe("jointGroupSnapshot: the card's limit is each of its accounts' own", () => {
  // The cap pass holds each joint IRA to one owner's 7,500, and a couple's to 15,000 in all.
  const ira = (
    id: number,
    performanceAccountId: number | null,
    householdLimit = 15_000,
  ): ContributionAccountRow =>
    row(id, 5_000, {
      accountType: "ira",
      performanceAccountId,
      cap: {
        group: "ira",
        annual: 5_000,
        cappedAnnual: 5_000,
        moneyIn: 0,
        overBy: 0,
        limit: 7_500,
        householdLimit,
        maxEmployee: 7_500,
        othersShare: 0,
        reason: null,
      },
    });
  const limitOf = (...rows: ContributionAccountRow[]) => {
    const first = rows[0]!;
    const group = contributionGroup(first, null);
    const entry = newGroupEntry(group, first, true);
    return jointGroupSnapshot(group.groupKey, { entry, rows }, () => null)
      .limit;
  };

  it("one account's Traditional and Roth rows share 7,500", () => {
    expect(limitOf(ira(1, 7), ira(2, 7))).toBe(7_500);
  });

  it("two accounts, tracked or not, on one card: 15,000", () => {
    expect(limitOf(ira(1, 7), ira(2, 8))).toBe(15_000);
    expect(limitOf(ira(1, null), ira(2, null))).toBe(15_000);
  });

  it("three accounts stay within the household's 15,000", () => {
    expect(limitOf(ira(1, 7), ira(2, 8), ira(3, 9))).toBe(15_000);
  });

  it("the tax data lacks the limit: missing, where a type with no limit has $0", () => {
    const sized = ira(1, 7);
    const { householdLimit: _, ...cap } = sized.cap!;
    expect(
      limitOf({
        ...sized,
        cap: { ...cap, limit: null, reason: "no-limit-data" },
      }),
    ).toBeNull();
    expect(limitOf(row(1, 5_000, { accountType: "brokerage" }))).toBe(0);
  });
});

describe("jointAccountRows: joint rows that share a group are one card", () => {
  const a = row(1, 3000, { targetAnnual: "6000", allocationPriority: 2 });
  const b = row(2, 2000, { targetAnnual: "9000", allocationPriority: 5 });

  it("adds two rows linked to one account into one card, as the total counts them", () => {
    const out = snapshots([a, b]);
    expect(out.map((s) => s.groupKey)).toHaveLength(1);
    const [card] = out;
    expect(card!.accountType).toBe("Shared Brokerage");
    expect(card!.employeeContrib).toBe(5000);
    expect(card!.totalContrib).toBe(5000);
    expect(card!.taxSides.projected.afterTax).toBe(5000);
    expect(card!.nonPayrollContrib).toBe(5000);
    expect(card!.views.projected.employeeContrib).toBe(5000);
    expect(card!.performanceAccountIds).toEqual([7]);
    // The group's settings are its first row's, as a person's groups read them.
    expect(card!.targetAnnual).toBe(6000);
    expect(card!.allocationPriority).toBe(2);
  });

  it("counts the account's money so far once, however many rows pay into it", () => {
    const monthly = { contributionMethod: "fixed_monthly" as const };
    const ma = row(1, 250, monthly);
    const mb = row(2, 200, monthly);
    const [card] = snapshots([ma, mb], live);
    const [onlyA] = snapshots([ma], live);
    const [onlyB] = snapshots([mb], live);
    // Each row alone is the account's 1000 so far plus its own rest of the year.
    expect(onlyA!.views.blended.employeeContrib).toBeGreaterThan(1000);
    expect(card!.views.ytd.employeeContrib).toBe(1000);
    expect(card!.views.blended.employeeContrib).toBeCloseTo(
      onlyA!.views.blended.employeeContrib +
        onlyB!.views.blended.employeeContrib -
        1000,
      2,
    );
  });

  it("a row with no figures adds its planned year to the year's end and nothing so far", () => {
    const hsa = (id: number, value: number, performanceAccountId: number) =>
      row(id, value, {
        accountType: "hsa",
        parentCategory: "Retirement",
        taxTreatment: "hsa",
        contributionMethod: "fixed_monthly",
        performanceAccountId,
      });
    const liveRow = hsa(6, 300, 7);
    const otherRow = hsa(7, 100, 8);
    const [card] = snapshots([liveRow, otherRow], live);
    const [alone] = snapshots([liveRow], live);
    const [other] = snapshots([otherRow], live);
    for (const view of ["projected", "blended"] as const)
      expect(card!.views[view].employeeContrib).toBeCloseTo(
        alone!.views[view].employeeContrib + other!.views[view].employeeContrib,
        2,
      );
    expect(card!.views.ytd.employeeContrib).toBe(1000);
    expect(card!.performanceAccountIds).toEqual([7, 8]);
  });

  it("a group with no money in is $0 so far, and its whole year at Year-end", () => {
    const [card] = snapshots([a, b]);
    expect(card!.views.ytd.totalContrib).toBe(0);
    expect(card!.views.blended).toEqual(card!.views.projected);
    expect(card!.views.blended.employeeContrib).toBe(5000);
  });

  it("a card's limit coverage is its rows' combined: Family if any row's is", () => {
    const group = contributionGroup(a, "Shared HSA");
    const entry = newGroupEntry(group, a, true);
    const self = row(8, 100, {
      accountType: "hsa",
      hsaCoverageType: "self_only",
    });
    const family = row(9, 100, {
      accountType: "hsa",
      hsaCoverageType: "family",
    });
    const card = jointGroupSnapshot(
      "k",
      { entry, rows: [self, family] },
      (r) => r.hsaCoverageType,
    );
    expect(card.limitCoverage).toBe("family");
  });

  it("never shows more match received than is available, as a person's card", () => {
    const entry = newGroupEntry(contributionGroup(a, "Shared"), a, true);
    const card = jointGroupSnapshot(
      "k",
      {
        entry: { ...entry, employee: 3000, match: 600, matchAvailable: 500 },
        rows: [a],
      },
      () => null,
    );
    expect([card.employerMatch, card.employerMatchAvailable]).toEqual([
      600, 600,
    ]);
    expect(card.totalContrib).toBe(3600);
    expect([card.currentPctOfSalary, card.fullMatchPctOfSalary]).toEqual([
      null,
      null,
    ]);
  });

  it("a group of one row reads as that row alone", () => {
    const [card] = snapshots([a], live);
    expect(card!.employeeContrib).toBe(3000);
    expect(card!.views.ytd.employeeContrib).toBe(1000);
    expect(card!.targetAnnual).toBe(6000);
  });

  it("keeps rows under different parents apart: money never crosses parents", () => {
    const retirement = row(3, 1500, { parentCategory: "Retirement" });
    const out = snapshots([a, b, retirement]);
    expect(out.map((s) => [s.parentCategory, s.employeeContrib])).toEqual([
      ["Portfolio", 5000],
      ["Retirement", 1500],
    ]);
  });

  it("adds two unlinked joint HSA rows into one HSA card", () => {
    const hsa = (id: number, value: number) =>
      row(id, value, {
        accountType: "hsa",
        parentCategory: "Retirement",
        taxTreatment: "hsa",
        performanceAccountId: null,
        hsaCoverageType: "family",
      });
    const out = snapshots([hsa(4, 1000), hsa(5, 500)]);
    expect(out).toHaveLength(1);
    expect(out[0]!.employeeContrib).toBe(1500);
    expect(out[0]!.taxSides.projected.hsa).toBe(1500);
    expect(out[0]!.limitCoverage).toBe("family");
  });
});
