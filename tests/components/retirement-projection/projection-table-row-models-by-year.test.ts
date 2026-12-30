/* eslint-disable no-restricted-syntax -- as unknown as casts build years with only the fields the view models read */
/**
 * The projection table's view models with a deflator that reads the year, so a
 * figure in another year's dollars shows. The cases: an account held in parts,
 * a run with no account rows, lump sums, and amounts hidden in privacy mode.
 * `deflate` divides by the years since 2025: 2035 by 10, 2036 by 11.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { IndividualAccountYearBalance } from "@/lib/pure/accounts/account-balances.types";
import type {
  EngineAccumulationYear,
  EngineDecumulationYear,
} from "@/lib/pure/engine/types";
import type { LumpSum } from "@/lib/pure/engine/types/year-overrides";
import { getAccountTypeConfig } from "@/lib/config/account-types";
import { taxTypeLabel } from "@/lib/config/display-labels";
import { MASKED_AMOUNT_PATTERN } from "@/lib/utils/format";
import { setPrivacyMode } from "@/lib/utils/privacy-mode";
import type { ProjectionState } from "@/components/retirement-projection/projection-table-types";
import type { TooltipData } from "@/components/retirement-projection/types";
import { balanceItems } from "@/components/retirement-projection/table/balance-tooltip.model";
import { columnYear } from "@/components/retirement-projection/table/column-year.model";
import { computeAccountSplits } from "@/components/retirement-projection/table/projection-columns";
import { proRateShown } from "@/components/retirement-projection/table/contribution-total.model";
import { displaySalary } from "@/components/retirement-projection/table/projection-table-accum-row.model";
import {
  taxTypeMovedItems,
  totalWithdrawalTooltip,
} from "@/components/retirement-projection/table/projection-table-decum-balances.model";
import {
  categoryCellText,
  categoryWithdrawalItems,
  slotDebugLine,
  taxTypeCellText,
  totalWithdrawalItems,
} from "@/components/retirement-projection/table/projection-table-decum-row.model";
import {
  categoryWithdrawalTooltip,
  taxTypeLumpSumTooltip,
  taxTypeWithdrawalTooltip,
} from "@/components/retirement-projection/table/projection-table-decum-withdrawals.model";
import { totalWithdrawalText } from "@/components/retirement-projection/table/withdrawal-total.model";
import { unmetNeedNotice } from "@/components/retirement-projection/table/year-notices.model";
import { sliceTotalsOfRows } from "../../fixtures/year-slices";

const YEAR = 2035;
// A flow of 2035 divides by 10; a balance closing 2035 by 11, as 2036's flows.
const deflate: ProjectionState["deflate"] = (v, year, at) =>
  v / (year - 2025 + (at === "end" ? 1 : 0));
const renderTooltip = ((data: TooltipData) =>
  data) as unknown as ProjectionState["renderTooltip"];
const moneyOf = (node: unknown) =>
  node as Extract<TooltipData, { kind: "money" }>;
const noNote = () => ({});

type Row = IndividualAccountYearBalance;
/** One part of an account that paid `withdrawal` this year. */
const drawnRow = (over: Partial<Row>, withdrawal: number): Row =>
  ({
    accountKey: "acct:1",
    name: "Alex 401k",
    ownerName: "Alex",
    ownerPersonId: 1,
    category: "401k",
    taxType: "preTax",
    parentCategory: "Retirement",
    balance: 0,
    contribution: 0,
    employerMatch: 0,
    growth: 0,
    draw: { withdrawal },
    ...over,
  }) as unknown as Row;

/** Alex's one 401(k), held as a Traditional and a Roth part. */
const parts = [
  drawnRow({ balance: 80000, growth: 4000 }, 3000),
  drawnRow({ taxType: "taxFree", balance: 20000, growth: 1000 }, 1000),
];

const yearOf = (
  rows: Row[],
  over: Partial<EngineDecumulationYear> = {},
): EngineDecumulationYear =>
  ({
    year: YEAR,
    phase: "decumulation",
    returnRate: 0.05,
    totalWithdrawal: 4000,
    retirementBalance: 100000,
    projectedExpenses: 4000,
    targetWithdrawal: 4000,
    taxCost: 0,
    ssIncome: 0,
    rmdAmount: 0,
    rmdExcessAmount: 0,
    reinvested: { rmd: 0, socialSecurity: 0 },
    individualAccountBalances: rows,
    sliceTotals: sliceTotalsOfRows(rows),
    ...over,
  }) as unknown as EngineDecumulationYear;

const slot = {
  category: "401k",
  withdrawal: 4000,
  traditionalWithdrawal: 3000,
  rothWithdrawal: 1000,
} as unknown as EngineDecumulationYear["slots"][number];

const lines = (items: { amount: number }[] | undefined) =>
  items?.map((i) => i.amount);

afterEach(() => setPrivacyMode(false));

describe("an account held in parts", () => {
  it("names whose account was drawn when only one of the category's two was", () => {
    const year = yearOf([
      drawnRow({ name: "Sam IRA", ownerName: "Sam", ownerPersonId: 2 }, 0),
      drawnRow({ name: "Alex IRA", balance: 1000 }, 4000),
    ]);
    const items = categoryWithdrawalItems(
      4000,
      [...year.individualAccountBalances],
      getAccountTypeConfig("ira"),
      slot,
      year,
      deflate,
      noNote,
    );
    expect(items.map((i) => i.label)).toEqual(["Alex IRA"]);
  });

  it("names whose account was drawn when only one of the tax type's two was", () => {
    const sam = { ownerName: "Sam", ownerPersonId: 2 };
    const labels = (held: Row[]) =>
      moneyOf(
        taxTypeWithdrawalTooltip(
          "preTax",
          [],
          held,
          deflate,
          yearOf(held),
          noNote,
          [],
          renderTooltip,
          4000,
        ),
      ).items?.map((i) => i.label);
    const drawn = drawnRow({ name: "Rollover", balance: 1000 }, 4000);
    expect(
      labels([drawnRow({ name: "Pension plan", ...sam }, 0), drawn]),
    ).toEqual(["Alex — Rollover"]);
    // The only account of its tax type: its type is enough.
    expect(labels([drawn])).toEqual([
      getAccountTypeConfig("401k").displayLabel,
    ]);
  });

  it("lists each part's draw on its own line, Traditional before Roth, in the row's year", () => {
    const year = yearOf([parts[1]!, parts[0]!]);
    const total = totalWithdrawalItems(year, "all", [], deflate, noNote);
    expect(total.map((i) => [i.label, i.amount])).toEqual([
      ["Alex 401k", 300],
      ["Alex 401k", 100],
    ]);
    expect(total[0]!.taxType).not.toBe(total[1]!.taxType);
    expect(
      lines(
        categoryWithdrawalItems(
          4000,
          [...year.individualAccountBalances],
          getAccountTypeConfig("401k"),
          slot,
          year,
          deflate,
          noNote,
        ),
      ),
    ).toEqual([300, 100]);
  });

  it("gives each tax type only its own part's draw", () => {
    const year = yearOf(parts);
    const draws = (bucket: "preTax" | "taxFree", row: Row) =>
      lines(
        moneyOf(
          taxTypeWithdrawalTooltip(
            bucket,
            [],
            [row],
            deflate,
            year,
            noNote,
            [],
            renderTooltip,
            row.draw!.withdrawal,
          ),
        ).items,
      );
    expect(draws("preTax", parts[0]!)).toEqual([300]);
    expect(draws("taxFree", parts[1]!)).toEqual([100]);
    const [held] = balanceItems(
      computeAccountSplits([parts[0]!]),
      year.year,
      deflate,
    );
    expect(lines(held!.sub)).toEqual([400, 300]);
    expect(taxTypeMovedItems("preTax", year, [], deflate)).toEqual([]);
  });

  it("changes a column by both parts, each balance by the date it closes", () => {
    const year = yearOf(parts);
    const column = columnYear({
      yearRow: year,
      personFilter: 1,
      keep: () => true,
      deflate,
      balance: 110000,
      prev: { balance: 99000, year: YEAR - 1 },
    });
    // 110,000 / 11 less 99,000 / 10: last year's close has this year's flows' prices.
    expect(column.displayChange).toBeCloseTo(100, 9);
    expect(column.startBalance).toBe(9900);
    expect(column.displayWithdrawal).toBe(400);
  });
});

describe("a run with no account rows", () => {
  const year = yearOf([], { sliceTotals: sliceTotalsOfRows(parts) });

  it("lists the withdrawal total by part, in the row's year", () => {
    const items = totalWithdrawalItems(year, "all", [], deflate, noNote);
    expect(items.map((i) => [i.label, i.amount])).toEqual([
      [taxTypeLabel("preTax"), 300],
      [taxTypeLabel("taxFree"), 100],
    ]);
  });

  it("lists a category's Traditional and Roth totals from its slot", () => {
    const tooltip = moneyOf(
      categoryWithdrawalTooltip(
        new Map([["401k", slot]]),
        "401k",
        4000,
        [],
        year,
        deflate,
        noNote,
        [],
        renderTooltip,
        5000,
        110000,
      ),
    );
    expect(tooltip.items?.map((i) => [i.taxType, i.amount])).toEqual([
      ["traditional", 300],
      ["roth", 100],
    ]);
    expect(tooltip.withdrawals).toBeUndefined();
    expect(tooltip.growth).toEqual({ amount: 500 });
    expect(tooltip.balance).toBe(10000);
  });

  it("shows one withdrawn figure when the slot has no split to list", () => {
    const tooltip = moneyOf(
      categoryWithdrawalTooltip(
        new Map(),
        "401k",
        4000,
        [],
        year,
        deflate,
        noNote,
        [],
        renderTooltip,
        0,
        100000,
      ),
    );
    expect(tooltip.items).toBeUndefined();
    expect(tooltip.withdrawals).toEqual({ amount: 400 });
  });

  it("lists a tax type's draws by category", () => {
    const tooltip = moneyOf(
      taxTypeWithdrawalTooltip(
        "preTax",
        [],
        [],
        deflate,
        year,
        noNote,
        [
          { cat: "401k", withdrawal: 2000 },
          { cat: "ira", withdrawal: 1000 },
        ],
        renderTooltip,
        3000,
      ),
    );
    expect(lines(tooltip.items)).toEqual([200, 100]);
    expect(tooltip.total).toEqual({ label: "Net", amount: -300, prefix: "-" });
  });
});

describe("lump sums", () => {
  const gift: LumpSum = {
    amount: 5000,
    targetAccount: "brokerage",
    label: "Gift",
  };
  const year = yearOf(parts);

  it("add a line in the row's year to each tooltip they land in", () => {
    const total = totalWithdrawalItems(year, "all", [gift], deflate, noNote);
    expect(lines(total)).toEqual([300, 100, 500]);
    expect(total[2]).toMatchObject({ prefix: "+" });
    expect(total[2]!.label).toMatch(/^Gift → /);

    const brokerage = moneyOf(
      categoryWithdrawalTooltip(
        new Map(),
        "brokerage",
        0,
        [],
        year,
        deflate,
        noNote,
        [gift],
        renderTooltip,
        0,
        0,
      ),
    );
    expect(brokerage.header).toMatch(/ Activity$/);
    expect(lines(brokerage.items)).toEqual([500]);

    const afterTax = taxTypeMovedItems("afterTax", year, [gift], deflate);
    expect(lines(afterTax)).toEqual([500]);
    const only = (bucket: "afterTax" | "preTax") =>
      taxTypeLumpSumTooltip([gift], bucket, renderTooltip, deflate, year);
    expect(lines(moneyOf(only("afterTax")).items)).toEqual([500]);
    expect(only("preTax")).toBeUndefined();
  });

  it("what they paid of the year's spending is a line of its own, before what landed", () => {
    const paid = yearOf(parts, { lumpSumToSpending: 2000 });
    const total = totalWithdrawalItems(paid, "all", [gift], deflate, noNote);
    expect(lines(total)).toEqual([300, 100, 200, 500]);
    expect(total[2]).toEqual({
      label: "Lump sum → this year's spending",
      amount: 200,
      color: "emerald",
    });
  });

  it("net against the draw in every cell, in the row's year", () => {
    expect(categoryCellText([gift], "brokerage", 2000, deflate, year)).toBe(
      "+$300.00",
    );
    expect(categoryCellText([gift], "brokerage", 6000, deflate, year)).toBe(
      "-$100.00",
    );
    expect(categoryCellText([gift], "401k", 2000, deflate, year)).toBe(
      "-$200.00",
    );
    expect(taxTypeCellText([gift], "afterTax", 0, deflate, year)).toBe(
      "+$500.00",
    );
    expect(totalWithdrawalText(deflate, 5000, 4000, year)).toBe("+$100.00");
    expect(totalWithdrawalText(deflate, 5000, 6000, year)).toBe("-$100.00");
    expect(totalWithdrawalText(deflate, 5000, 0, year)).toBe("+$500.00");
  });

  it("read in a later year are worth less", () => {
    const later = yearOf(parts, { year: YEAR + 1 });
    expect(
      lines(totalWithdrawalItems(later, "all", [gift], deflate, noNote)),
    ).toEqual([3000 / 11, 1000 / 11, 5000 / 11]);
  });
});

describe("the household's lines in a retirement year", () => {
  it("are all in the row's year: Social Security, RMD, shortfall, tax", () => {
    const year = yearOf(parts, {
      taxCost: 600,
      ssIncome: 2000,
      rmdAmount: 3000,
      rmdExcessAmount: 700,
      rmdShortfallAmount: 200,
      reinvested: { rmd: 700, socialSecurity: 0 },
      unmetNeedMaterial: true,
      unmetNeed: 900,
      nonRetirementShortfall: 500,
    } as Partial<EngineDecumulationYear>);
    const tooltip = moneyOf(
      totalWithdrawalTooltip(
        year,
        "all",
        year,
        [],
        deflate,
        noNote,
        undefined,
        undefined,
        false,
        renderTooltip,
        false,
        undefined,
        undefined,
      ),
    );
    expect(tooltip.meta).toBe("Incl. SS income — $200.00/yr");
    expect(tooltip.rmd).toMatchObject({
      amount: 300,
      shortfallAmount: 20,
      excessAmount: 70,
    });
    expect(lines(tooltip.reinvested)).toEqual([70]);
    expect(tooltip.shortfall).toEqual({
      amount: 90,
      nonRetirementAmount: 50,
    });
    expect(tooltip.withdrawals).toEqual({ amount: 400, taxCost: 60 });
    expect(unmetNeedNotice(year, deflate)).toContain("$90.00 of this year's");
  });
});

describe("a working year", () => {
  it("shows its salary and pro-rated saving in the row's year", () => {
    const saved = drawnRow({ contribution: 6000 }, 0);
    const year = {
      year: YEAR,
      phase: "accumulation",
      proRateFraction: 0.5,
      projectedSalary: 90000,
      individualAccountBalances: [saved],
      sliceTotals: sliceTotalsOfRows([saved]),
    } as unknown as EngineAccumulationYear;
    const specs = [
      { accountOwnerPersonIds: [1], baseAnnual: 12000 },
    ] as unknown as ProjectionState["contribSpecs"];
    expect(displaySalary(year, "all", deflate)).toBe("$9,000.00");
    expect(proRateShown(year, "all", specs, deflate)).toEqual({
      months: 6,
      annualAmount: 1200,
      proRatedAmount: 600,
    });
  });
});

describe("privacy mode", () => {
  it("hides every amount the view models write as text", () => {
    const year = yearOf(parts, { ssIncome: 2000 });
    setPrivacyMode(true);
    const amount = MASKED_AMOUNT_PATTERN.source.slice(1, -1);
    const masked = (text: string | undefined, around = (a: string) => a) =>
      expect(text).toMatch(new RegExp(`^${around(amount)}$`));
    masked(totalWithdrawalText(deflate, 0, 4000, year), (a) => `-${a}`);
    masked(categoryCellText([], "401k", 4000, deflate, year), (a) => `-${a}`);
    masked(taxTypeCellText([], "preTax", 3000, deflate, year), (a) => `-${a}`);
    masked(
      slotDebugLine(slot, deflate, YEAR),
      (a) => ` 401k: -${a} \\(trad ${a}, roth ${a}\\)`,
    );
    const tooltip = moneyOf(
      totalWithdrawalTooltip(
        year,
        "all",
        year,
        [],
        deflate,
        noNote,
        undefined,
        undefined,
        false,
        renderTooltip,
        false,
        undefined,
        undefined,
      ),
    );
    masked(tooltip.meta, (a) => `Incl. SS income — ${a}/yr`);
  });
});
