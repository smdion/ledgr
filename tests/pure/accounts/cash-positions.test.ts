import { describe, it, expect } from "vitest";
import {
  currentCashClass,
  hsaCashBuffers,
  resolveHsaCashBuffer,
  judgeCashDrag,
  judgeHsaCash,
  type CashAccountInput,
} from "@/lib/pure/accounts/cash-positions";
import { recommendationsFromCash } from "@/lib/pure/advice/recommendations-cash";
import type { CompositionBucket } from "@/lib/config/enum-values";
import type { ValuedHolding } from "@/lib/pure/investments/fund-facts";

const mix = (over: Partial<Record<CompositionBucket, number>>) => ({
  us_equity: 0,
  intl_equity: 0,
  us_bond: 0,
  intl_bond: 0,
  tips: 0,
  cash: 0,
  other: 0,
  ...over,
});
const fund = (
  value: number,
  buckets: Partial<Record<CompositionBucket, number>>,
): ValuedHolding => ({
  value,
  facts: {
    expenseRatio: null,
    composition: {
      buckets: mix(buckets),
      coverage: 1,
      asOf: "2026-01-01",
      fromUser: false,
    },
    stale: false,
  },
});
const account = (over: Partial<CashAccountInput>): CashAccountInput => ({
  simplefinAccountId: 1,
  label: "Brokerage",
  accountType: "brokerage",
  taxType: null,
  ownerPersonId: 1,
  holdings: [],
  uninvestedCash: null,
  ...over,
});
const cashClass = {
  targetShare: 0.02,
  buckets: ["cash"] as CompositionBucket[],
};

describe("judgeCashDrag", () => {
  it("flags cash past the band, sized to the target", () => {
    const f = judgeCashDrag({
      accounts: [
        account({
          holdings: [fund(90_000, { us_equity: 1 }), fund(5_000, { cash: 1 })],
          uninvestedCash: 5_000,
        }),
      ],
      cashClass,
      excludeTraditionalIra: false,
    });
    // 10k of 100k = 10% vs 2% target → 8k to invest.
    expect(f).toHaveLength(1);
    expect(f[0]!.excess).toBeCloseTo(8_000, 2);
  });

  it("inside the band, no current glide path, or an HSA: nothing", () => {
    const within = account({
      holdings: [fund(95_000, { us_equity: 1 }), fund(5_000, { cash: 1 })],
    }); // 5% vs 2%: 3 points, under the 5-point band
    expect(
      judgeCashDrag({
        accounts: [within],
        cashClass,
        excludeTraditionalIra: false,
      }),
    ).toEqual([]);
    const heavy = account({ holdings: [fund(50_000, { cash: 1 })] });
    expect(
      judgeCashDrag({
        accounts: [heavy],
        cashClass: null,
        excludeTraditionalIra: false,
      }),
    ).toEqual([]);
    expect(
      judgeCashDrag({
        accounts: [
          account({
            accountType: "hsa",
            holdings: [fund(50_000, { cash: 1 })],
          }),
        ],
        cashClass,
        excludeTraditionalIra: false,
      }),
    ).toEqual([]);
  });

  it("a traditional IRA is skipped only while a backdoor is the plan", () => {
    const ira = account({
      accountType: "ira",
      taxType: "preTax",
      holdings: [fund(7_000, { cash: 1 })],
    });
    expect(
      judgeCashDrag({
        accounts: [ira],
        cashClass,
        excludeTraditionalIra: true,
      }),
    ).toEqual([]);
    expect(
      judgeCashDrag({
        accounts: [ira],
        cashClass,
        excludeTraditionalIra: false,
      }),
    ).toHaveLength(1);
  });
});

describe("judgeCashDrag — the whole portfolio against the target", () => {
  const stocks = (value: number) => fund(value, { us_equity: 1 });
  const unknownFund = (value: number): ValuedHolding => ({
    value,
    facts: { expenseRatio: null, composition: null, stale: false },
  });
  const judge = (
    accounts: CashAccountInput[],
    over: Partial<Parameters<typeof judgeCashDrag>[0]> = {},
  ) =>
    judgeCashDrag({
      accounts,
      cashClass: { targetShare: 0.1, buckets: ["cash"] },
      excludeTraditionalIra: false,
      ...over,
    }).map((f) => [f.simplefinAccountId, Math.round(f.excess), f.value]);

  it("the target cash held in one account is on target", () => {
    expect(
      judge([
        account({ simplefinAccountId: 1, uninvestedCash: 10_000 }),
        account({ simplefinAccountId: 2, holdings: [stocks(90_000)] }),
      ]),
    ).toEqual([]);
  });

  it("a fund with no known mix counts in the portfolio's value", () => {
    expect(
      judge([
        account({ holdings: [unknownFund(90_000)], uninvestedCash: 10_000 }),
      ]),
    ).toEqual([]);
  });

  it("names the account with the most cash first, then the next for the rest", () => {
    // 50k cash of 200k, target 20k: 30k to invest.
    const small = account({
      simplefinAccountId: 1,
      holdings: [stocks(80_000)],
      uninvestedCash: 20_000,
    });
    const large = (cash: number) =>
      account({
        simplefinAccountId: 2,
        holdings: [stocks(100_000 - cash)],
        uninvestedCash: cash,
      });
    expect(judge([small, large(30_000)])).toEqual([[2, 30_000, 100_000]]);
    // At a 5% target (10k), 40k: 30k from the larger, 10k from the next.
    expect(
      judge([small, large(30_000)], {
        cashClass: { targetShare: 0.05, buckets: ["cash"] },
      }),
    ).toEqual([
      [2, 30_000, 100_000],
      [1, 10_000, 100_000],
    ]);
  });

  it("cash inside a mixed fund counts in the share, but is never named as idle", () => {
    // 130k cash of 2M is 6.5%, so 110k is over a 1% target; only 100k can be moved.
    const targetDate = account({
      simplefinAccountId: 1,
      accountType: "401k",
      holdings: [fund(1_000_000, { us_equity: 0.97, cash: 0.03 })],
    });
    const brokerage = account({
      simplefinAccountId: 2,
      holdings: [stocks(900_000), fund(60_000, { cash: 1 })],
      uninvestedCash: 40_000,
    });
    expect(
      judge([targetDate, brokerage], {
        cashClass: { targetShare: 0.01, buckets: ["cash"] },
      }),
    ).toEqual([[2, 100_000, 1_000_000]]);
  });

  it("an HSA's cash is judged by its own buffer: it counts in the value, not as cash", () => {
    const hsa = account({
      simplefinAccountId: 3,
      accountType: "hsa",
      holdings: [stocks(16_000)],
      uninvestedCash: 4_000,
    });
    const taxable = (cash: number) =>
      account({ holdings: [stocks(80_000 - cash)], uninvestedCash: cash });
    expect(judge([hsa, taxable(10_000)])).toEqual([]);
    expect(judge([hsa, taxable(30_000)])).toEqual([[1, 20_000, 80_000]]);
  });

  it("cash waiting in a traditional IRA for a backdoor isn't counted as cash", () => {
    const ira = account({
      simplefinAccountId: 4,
      accountType: "ira",
      taxType: "preTax",
      uninvestedCash: 7_000,
    });
    const taxable = account({
      holdings: [stocks(83_000)],
      uninvestedCash: 10_000,
    });
    expect(judge([ira, taxable], { excludeTraditionalIra: true })).toEqual([]);
    expect(judge([ira, taxable])).toEqual([[1, 7_000, 93_000]]);
  });
});

describe("judgeCashDrag — dollar floor", () => {
  it("a near-empty all-cash account (an emptied IRA) is not worth an item", () => {
    const judge = (cash: number) =>
      judgeCashDrag({
        accounts: [account({ uninvestedCash: cash })],
        cashClass,
        excludeTraditionalIra: false,
      });
    expect(judge(0.4)).toEqual([]);
    expect(judge(90)).toEqual([]);
    expect(judge(1_000)).toHaveLength(1);
  });
});

describe("judgeCashDrag — whole-account IRA link", () => {
  it("an IRA with no tax type (whole-account link) is skipped while a backdoor is the plan", () => {
    const ira = account({
      accountType: "ira",
      taxType: null,
      holdings: [fund(7_000, { cash: 1 })],
    });
    expect(
      judgeCashDrag({
        accounts: [ira],
        cashClass,
        excludeTraditionalIra: true,
      }),
    ).toEqual([]);
  });
});

describe("hsaCashBuffers", () => {
  it("the HDHP minimum deductible for the coverage; unknown coverage → null", () => {
    expect(
      hsaCashBuffers({
        people: [
          { personId: 1, hsaCoverageType: "family" },
          { personId: 2, hsaCoverageType: "self_only" },
          { personId: 3, hsaCoverageType: null },
        ],
        limits: {
          hdhp_min_deductible_self: 1500,
          hdhp_min_deductible_family: 3000,
        },
      }),
    ).toEqual([
      { personId: 1, buffer: 3000 },
      { personId: 2, buffer: 1500 },
      { personId: 3, buffer: null },
    ]);
  });
});

describe("judgeHsaCash", () => {
  const hsa = account({
    accountType: "hsa",
    ownerPersonId: 1,
    holdings: [fund(4_000, { us_equity: 1 })],
    uninvestedCash: 6_000,
  });
  it("cash above the owner's deductible buffer", () => {
    const f = judgeHsaCash({
      accounts: [hsa],
      bufferSetting: null,
      defaultBuffers: [{ personId: 1, buffer: 3_000 }],
    });
    expect(f).toEqual([
      expect.objectContaining({ excess: 3_000, buffer: 3_000, value: 10_000 }),
    ]);
  });

  it("a fund with no known mix counts in the value the smallest move is measured on", () => {
    const unknownFund: ValuedHolding = {
      value: 194_000,
      facts: { expenseRatio: null, composition: null, stale: false },
    };
    // $6,000 cash is $500 over the buffer: 5% of the known $10,000, 0.25% of $200,000.
    const judge = (holdings: ValuedHolding[]) =>
      judgeHsaCash({
        accounts: [{ ...hsa, holdings }],
        bufferSetting: 5_500,
        defaultBuffers: [],
      });
    expect(judge([fund(4_000, { us_equity: 1 })])).toHaveLength(1);
    expect(judge([unknownFund])).toEqual([]);
  });

  it("the household setting wins; no coverage and no setting → nothing", () => {
    expect(
      judgeHsaCash({
        accounts: [hsa],
        bufferSetting: 5_500,
        defaultBuffers: [],
      })[0]!.excess,
    ).toBe(500);
    expect(
      judgeHsaCash({
        accounts: [hsa],
        bufferSetting: null,
        defaultBuffers: [{ personId: 1, buffer: null }],
      }),
    ).toEqual([]);
  });
});

describe("recommendationsFromCash", () => {
  it("maps findings to investing items with one-time dollars", () => {
    const r = recommendationsFromCash({
      drag: [
        {
          simplefinAccountId: 4,
          label: "Taxable",
          excess: 8000,
          value: 100000,
        },
      ],
      hsa: [
        {
          simplefinAccountId: 5,
          label: "HSA",
          excess: 3000,
          value: 10000,
          buffer: 3000,
        },
      ],
    });
    expect(r.map((x) => [x.id, x.area, x.impact])).toEqual([
      ["cashDrag:4", "investing", { kind: "oneTime", amount: 8000 }],
      ["hsaCash:5", "investing", { kind: "oneTime", amount: 3000 }],
    ]);
  });
});

describe("resolveHsaCashBuffer / currentCashClass", () => {
  it("the setting wins, else the owner's default, else unknown", () => {
    const d = [{ personId: 1, buffer: 3000 }];
    expect(resolveHsaCashBuffer(500, d, 1)).toBe(500);
    expect(resolveHsaCashBuffer(null, d, 1)).toBe(3000);
    expect(resolveHsaCashBuffer(null, d, 2)).toBeNull();
    expect(resolveHsaCashBuffer(null, d, null)).toBeNull();
  });
  it("the cash class from the target mix, whenever it gives cash a target", () => {
    const overview = (targetPct: number | null) => ({
      allocation: {
        categories: [{ bucket: "cash" as const, assetClassId: 9 }],
        rows: [{ assetClassId: 9, buckets: ["cash" as const], targetPct }],
      },
    });
    expect(currentCashClass(overview(0.03))).toEqual({
      targetShare: 0.03,
      buckets: ["cash"],
    });
    expect(currentCashClass(overview(null))).toBeNull();
  });
});
