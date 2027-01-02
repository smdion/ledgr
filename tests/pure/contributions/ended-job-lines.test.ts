/** An ended job's money, or a switched-off contribution's, gets its own line beside the current
 *  job's card of the same type, and counts toward that type's one limit. Invented figures only. */
import { describe, expect, it } from "vitest";
import { accountTypeSnapshots } from "@/lib/pure/contributions/account-type-snapshots";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import {
  contributionGroup,
  newGroupEntry,
  type ContributionGroupEntry,
} from "@/lib/pure/contributions/contribution-group";
import { addPastMoneyLines } from "@/lib/pure/contributions/ended-job-lines";

const row = (
  id: number,
  jobId: number,
  extra: Partial<ContributionAccountRow> = {},
): ContributionAccountRow => ({
  capPassed: true,
  id,
  jobId,
  personId: 1,
  accountType: "401k",
  parentCategory: "Retirement",
  subType: null,
  label: null,
  contributionMethod: "percent_of_salary",
  contributionValue: "5",
  taxTreatment: "pre_tax",
  employerMatchType: "none",
  employerMatchValue: null,
  employerMatchRate: null,
  employerMaxMatchPct: null,
  employerMatchTaxTreatment: "pre_tax",
  hsaCoverageType: null,
  isPayrollDeducted: null,
  fromBonus: false,
  ownership: "individual",
  isActive: true,
  performanceAccountId: 10 + id,
  targetAnnual: "9000",
  priorYearContribAmount: "0",
  priorYearContribYear: null,
  ...extra,
});
const money = (contributions: number, employerMatch: number) => ({
  contributions,
  employerMatch,
  known: "recorded" as const,
});

// Job 1 is current and job 2 ended: $2,000 so far in the new 401(k), $1,500 in the old one.
const current = row(1, 1);
const oldTrad = row(2, 2);
const oldRoth = row(3, 2, { taxTreatment: "tax_free" });
const rows = [current, oldTrad, oldRoth];

/** `past`: the rows with money no current contribution takes. */
function cards(
  moneySoFar: Parameters<typeof addPastMoneyLines>[3],
  past = [oldTrad, oldRoth],
  /** The new 401(k)'s money: so far, and this year's in all. */
  { inSoFar, year } = { inSoFar: 2000, year: 6000 },
  limit = 20_000,
) {
  const categoryMap = new Map<string, ContributionGroupEntry>();
  const group = contributionGroup(current, null);
  categoryMap.set(group.groupKey, {
    ...newGroupEntry(group, current),
    employee: year,
    limitMoney: money(year, 0),
    ytd: money(inSoFar, 0),
    blendedEmployee: year,
    jobIds: new Set([1]),
  });
  addPastMoneyLines(categoryMap, past, new Set([2]), moneySoFar, new Map());
  return accountTypeSnapshots(
    [current],
    () => limit,
    categoryMap,
    new Map([[1, 100_000]]),
    false,
    () => 0,
    {
      filingStatus: "Single",
      people: [{ id: 1, birthYear: 1984 }],
      rows,
      personId: 1,
      priorYear: { year: 2025, limits: {}, people: [] },
      taxYear: 2026,
      limits: {},
      soFar: new Map(),
    },
  ).accountTypes;
}

describe("addPastMoneyLines", () => {
  const soFar = new Map([
    [1, money(2000, 0)],
    [2, money(1000, 300)],
    [3, money(500, 0)],
  ]);

  it("is one line for the old plan's Traditional and Roth money, beside the new plan's card", () => {
    const [card, line] = cards(soFar);
    expect(card).toMatchObject({ accountType: "401(k)", targetAnnual: 9000 });
    expect(card!.endedJob).toBeUndefined();
    expect(line).toMatchObject({
      accountType: "401(k) (ended job)",
      employeeContrib: 0,
      targetAnnual: null,
      performanceAccountIds: [12, 13],
      endedJob: true,
    });
    const sides = { preTax: 1000, taxFree: 500, afterTax: 0, hsa: 0 };
    expect(line!.taxSides).toMatchObject({ ytd: sides, blended: sides });
    expect(line!.taxSides.projected).toMatchObject({ preTax: 0, taxFree: 0 });
    const shown = { employeeContrib: 1500, employerMatch: 300 };
    expect(line!.views.ytd).toMatchObject(shown);
    expect(line!.views.blended).toMatchObject(shown);
    expect(line!.views.projected).toMatchObject({ totalContrib: 0 });
    expect(line!.views.blended.pctOfSalaryToMax).toBeNull();
  });

  it("counts toward the type's one limit in every view", () => {
    const [card] = cards(soFar);
    expect(card!.views.ytd.fundingPct).toBeCloseTo(3500 / 20_000, 10);
    expect(card!.views.blended.fundingPct).toBeCloseTo(7500 / 20_000, 10);
    // The $6,000 this year at the new job, and the $1,500 the old one took.
    expect(card!.views.projected.fundingPct).toBeCloseTo(7500 / 20_000, 10);
  });

  it("a 401(k) and an old job's 403(b) share one limit (IRC 402(g)(3)); an IRA has its own", () => {
    // $24,500 at 37. $5,250 is in the 401(k) and $750 is to come. The old school's 403(b) took
    // $2,000 Traditional and $1,000 Roth, and its $400 match counts toward another limit. This
    // year is 6,000 + 3,000, so 15,500 is left; so far 5,250 + 3,000, so 16,250 is.
    const school = { accountType: "403b" as const };
    const past = [
      row(2, 2, school),
      row(3, 2, { ...school, taxTreatment: "tax_free" }),
      row(4, 2, { accountType: "ira", taxTreatment: "tax_free" }),
    ];
    const soFarIn = new Map([
      [1, money(5250, 0)],
      [2, money(2000, 400)],
      [3, money(1000, 0)],
      [4, money(700, 0)],
    ]);
    const shown = cards(
      soFarIn,
      past,
      { inSoFar: 5250, year: 6000 },
      24_500,
    ).map((c) => [
      c.categoryKey,
      c.views.projected.fundingMissing,
      c.views.blended.fundingMissing,
      c.views.ytd.fundingMissing,
      // Each card's own money is still its own.
      c.views.ytd.employeeContrib,
    ]);
    expect(shown).toHaveLength(3);
    expect(shown).toEqual(
      expect.arrayContaining([
        ["401k", 15_500, 15_500, 16_250, 5250],
        ["403b", 15_500, 15_500, 16_250, 3000],
        ["ira", 23_800, 23_800, 23_800, 700],
      ]),
    );
  });

  it("is maxed out on the shared limit, unless any of its money is estimated", () => {
    const old = row(2, 2, { accountType: "403b" });
    const maxed = (known: "recorded" | "estimated") =>
      cards(
        new Map([[2, { ...money(4500, 0), known }]]),
        [old],
        { inSoFar: 20_000, year: 20_000 },
        24_500,
      ).map((c) => c.isMaxedOut);
    expect(maxed("recorded")).toEqual([true, true]);
    expect(maxed("estimated")).toEqual([false, false]);
  });

  it("leaves room for a spouse's money on a shared HSA limit when only the ended job paid one", () => {
    // Under the $8,750 family limit: $2,000 from the ended job, and the spouse's $4,000 a year,
    // $1,500 of it in so far.
    const hsa = row(4, 2, {
      accountType: "hsa",
      taxTreatment: "hsa",
      hsaCoverageType: "family",
      cap: {
        annual: 2000,
        cappedAnnual: 2000,
        overBy: 0,
        othersShare: 4000,
      } as NonNullable<ContributionAccountRow["cap"]>,
    });
    const spouses = { ...hsa, id: 5, personId: 2, jobId: 3 };
    const categoryMap = new Map<string, ContributionGroupEntry>();
    const soFarHsa = new Map([
      [4, money(2000, 0)],
      [5, money(1300, 200)],
    ]);
    addPastMoneyLines(categoryMap, [hsa], new Set([2]), soFarHsa, new Map());
    const [line] = accountTypeSnapshots(
      [],
      () => 8750,
      categoryMap,
      new Map(),
      false,
      () => 0,
      {
        filingStatus: "MFJ",
        people: [
          { id: 1, birthYear: 1984 },
          { id: 2, birthYear: 1985 },
        ],
        rows: [hsa, spouses],
        personId: 1,
        priorYear: { year: 2025, limits: {}, people: [] },
        taxYear: 2026,
        limits: { hsa_family_limit: 8750 },
        soFar: soFarHsa,
      },
    ).accountTypes;
    expect(line!.views.ytd.fundingMissing).toBe(5250);
    expect(line!.views.blended.fundingMissing).toBe(2750);
  });

  it("names a switched-off contribution's line apart from an ended job's", () => {
    // The current job's Roth contribution, switched off after $400 went in.
    const off = row(6, 1, { taxTreatment: "tax_free" });
    const [, ...lines] = cards(
      new Map([...soFar, [6, money(400, 0)] as const]),
      [oldTrad, off],
    );
    expect(lines.map((l) => [l.accountType, l.views.ytd.totalContrib])).toEqual(
      [
        ["401(k) (ended job)", 1300],
        ["401(k) (switched off)", 400],
      ],
    );
  });

  it("has no line for a share of $0 or none", () => {
    expect(cards(new Map([[2, money(0, 0)]]))).toHaveLength(1);
  });
});
