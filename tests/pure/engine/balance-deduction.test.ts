/**
 * Direct pins for src/lib/pure/engine/balance-deduction.ts
 * (behavior baseline, v0.10.0): RMD excess reinvestment, depletion tracking
 * and dust cleanup. Until now these ran only inside the engine. Each test
 * PINS CURRENT BEHAVIOR on an invented balance set; the figures are worked
 * by hand from the inputs.
 */
import { describe, expect, it } from "vitest";
import {
  cleanupDust,
  noteHeldParts,
  reinvestExcess,
  reinvestRmdExcess,
  socialSecurityOwners,
  takeBackCredit,
  trackDepletions,
  yearExcess,
} from "@/lib/pure/engine/balance-deduction";
import { makeIndKey } from "@/lib/pure/engine/individual-accounts/ledger";
import type {
  AccountBalances,
  IndividualAccountInput,
  TaxBuckets,
} from "@/lib/pure/accounts/account-balances.types";
import type { ProjectionResult } from "@/lib/pure/engine/types";
import { makeIndividualAccount } from "../fixtures/engine-fixtures";

/** Excess with no known owner: every target part by balance. */
const NO_OWNER = new Map<number, number>();

/** Buckets and per-account balances that agree: 401k 300k/100k, IRA
 *  100k/0, HSA 30k, brokerage 120k with 80k basis. */
function start(): { balances: TaxBuckets; accountBalance: AccountBalances } {
  return {
    balances: {
      preTax: 400000,
      taxFree: 100000,
      hsa: 30000,
      afterTax: 120000,
      afterTaxBasis: 80000,
    },
    accountBalance: {
      "401k": {
        structure: "roth_traditional",
        traditional: 300000,
        roth: 100000,
      },
      "403b": { structure: "roth_traditional", traditional: 0, roth: 0 },
      ira: { structure: "roth_traditional", traditional: 100000, roth: 0 },
      hsa: { structure: "single_bucket", balance: 30000 },
      brokerage: { structure: "basis_tracking", balance: 120000, basis: 80000 },
    },
  };
}

describe("reinvestRmdExcess: what the RMD added past the draw's cost (D1), reinvested by balance or spent", () => {
  // An RMD addition larger than any over-draw below, so the excess is the
  // whole over-draw (D1's bound doesn't bind).
  const RMD_ADDED_ALL = 1_000_000;
  const indKey = makeIndKey();
  const accounts = (): IndividualAccountInput[] => [
    makeIndividualAccount({
      name: "Retirement brokerage A",
      category: "brokerage",
      taxType: "afterTax",
      startingBalance: 30000,
      parentCategory: "Retirement",
    }),
    makeIndividualAccount({
      name: "Retirement brokerage B",
      category: "brokerage",
      taxType: "afterTax",
      startingBalance: 10000,
      parentCategory: "Retirement",
    }),
    makeIndividualAccount({
      name: "Portfolio brokerage",
      category: "brokerage",
      taxType: "afterTax",
      startingBalance: 500000,
      parentCategory: "Portfolio",
    }),
  ];
  const indBalOf = (accts: IndividualAccountInput[]) =>
    new Map(accts.map((ia) => [indKey(ia), ia.startingBalance]));
  /** The RMD's excess with these accounts, their balances and basis (no
   *  Social Security surplus), reinvested or spent. */
  const reinvest = (
    mode: "reinvest" | "spend",
    rmdAdded: number,
    [totalWithdrawal, afterTaxNeed, tax]: [
      withdrawal: number,
      need: number,
      tax: number,
    ],
    accts: IndividualAccountInput[],
    indBal: Map<string, number>,
    basis = new Map<string, number>(),
  ) =>
    reinvestRmdExcess(
      mode,
      {
        rmdAdded,
        totalWithdrawal,
        afterTaxNeed,
        ssSurplus: 0,
        cost: { netCost: tax, taxCost: tax },
        ownerRmd: null,
      },
      { indAccounts: accts, indKey, primaryPersonId: null },
      { indBalance: indBal, brokBasis: basis },
    ).rmd;

  it("returns 0 and changes nothing when the RMD added nothing to the draw", () => {
    const accts = accounts();
    const indBal = indBalOf(accts);
    const excess = reinvest(
      "reinvest",
      0,
      [90000, 50000, 10000],
      accts,
      indBal,
    );
    expect(excess).toBe(0);
    expect(indBal).toEqual(indBalOf(accts));
  });

  it("returns 0 when the withdrawal is exactly need plus tax", () => {
    const accts = accounts();
    expect(
      reinvest(
        "reinvest",
        RMD_ADDED_ALL,
        [60000, 50000, 10000],
        accts,
        indBalOf(accts),
      ),
    ).toBe(0);
  });

  it("reinvest: the excess lands in the Retirement brokerages by balance, as new basis", () => {
    const accts = accounts();
    const indBal = indBalOf(accts);
    const basis = new Map<string, number>();
    // 90,000 drawn - 50,000 need - 10,000 tax = 30,000 excess.
    const excess = reinvest(
      "reinvest",
      RMD_ADDED_ALL,
      [90000, 50000, 10000],
      accts,
      indBal,
      basis,
    );
    expect(excess).toBe(30000);
    // 30,000 by 30k:10k -> 22,500 and 7,500; the Portfolio account untouched.
    expect(indBal.get(indKey(accts[0]!))).toBe(52500);
    expect(indBal.get(indKey(accts[1]!))).toBe(17500);
    expect(indBal.get(indKey(accts[2]!))).toBe(500000);
    expect(basis.get(indKey(accts[0]!))).toBe(22500);
    expect(basis.get(indKey(accts[1]!))).toBe(7500);
  });

  it("reinvest: accounts with no Retirement brokerage part are refused (the opening state declares one)", () => {
    const accts = accounts().slice(2);
    expect(() =>
      reinvest(
        "reinvest",
        RMD_ADDED_ALL,
        [90000, 50000, 10000],
        accts,
        indBalOf(accts),
      ),
    ).toThrow("no Retirement brokerage part");
  });

  it("reinvest: a chosen target account takes it all; rounding remainder goes to the first", () => {
    const accts = accounts();
    accts[1] = { ...accts[1]!, rmdExcessTarget: true };
    const indBal = indBalOf(accts);
    reinvest("reinvest", RMD_ADDED_ALL, [60100, 50000, 0], accts, indBal);
    expect(indBal.get(indKey(accts[0]!))).toBe(30000);
    expect(indBal.get(indKey(accts[1]!))).toBe(20100);
  });

  it("reinvest: three equal targets split 100 as 33.33 x 3 plus a 0.01 remainder on the first", () => {
    const accts = accounts().slice(0, 2);
    accts.push(
      makeIndividualAccount({
        ...accts[1]!,
        name: "Retirement brokerage C",
        performanceAccountId: undefined,
      }),
    );
    accts[0] = { ...accts[0]!, startingBalance: 10000 };
    const indBal = indBalOf(accts);
    reinvest("reinvest", RMD_ADDED_ALL, [100, 0, 0], accts, indBal);
    expect(accts.map((ia) => indBal.get(indKey(ia)))).toEqual([
      10033.34, 10033.33, 10033.33,
    ]);
  });

  it("reinvest: Retirement targets all at $0 -> the first takes it all", () => {
    const accts = accounts().map((ia, i) =>
      i < 2 ? { ...ia, startingBalance: 0 } : ia,
    );
    const indBal = indBalOf(accts);
    reinvest("reinvest", RMD_ADDED_ALL, [1000, 0, 0], accts, indBal);
    expect(indBal.get(indKey(accts[0]!))).toBe(1000);
    expect(indBal.get(indKey(accts[1]!))).toBe(0);
  });

  it("reinvest: a member below $0 in a group holding money keeps its shortfall; the accounts gain the excess, not more", () => {
    const accts = accounts().slice(0, 2);
    const [a, b] = accts.map((ia) => indKey(ia));
    const indBal = new Map([
      [a!, 30000],
      [b!, -1000],
    ]);
    const basis = new Map([
      [a!, 20000],
      [b!, 0],
    ]);
    // 90,000 drawn - 50,000 need - 10,000 tax = 30,000 excess, all to A (B
    // holds nothing). B stays at -1,000: read at $0 and written back as
    // 0 + 0.
    const excess = reinvest(
      "reinvest",
      RMD_ADDED_ALL,
      [90000, 50000, 10000],
      accts,
      indBal,
      basis,
    );
    expect(excess).toBe(30000);
    expect([indBal.get(a!), indBal.get(b!)]).toEqual([60000, -1000]);
    expect([basis.get(a!), basis.get(b!)]).toEqual([50000, 0]);
  });

  it("reinvest: an account below $0 takes in as basis what it gained, not the excess", () => {
    const accts = accounts().slice(0, 2);
    const [a, b] = accts.map((ia) => indKey(ia));
    const indBal = new Map([
      [a!, -10],
      [b!, 0],
    ]);
    const basis = new Map([
      [a!, 0],
      [b!, 0],
    ]);
    // 50,100 drawn − 50,000 need = 100 excess. Neither account holds money,
    // so the first takes it: −10 → 90, which is 90 of new basis.
    const excess = reinvest(
      "reinvest",
      RMD_ADDED_ALL,
      [50100, 50000, 0],
      accts,
      indBal,
      basis,
    );
    expect(excess).toBe(100);
    expect(indBal.get(a!)).toBe(90);
    expect([basis.get(a!), basis.get(b!)]).toEqual([90, 0]);
  });

  it("spend: returns the excess but changes no account", () => {
    const accts = accounts();
    const indBal = indBalOf(accts);
    const excess = reinvest(
      "spend",
      RMD_ADDED_ALL,
      [90000, 50000, 10000],
      accts,
      indBal,
    );
    expect(excess).toBe(30000);
    expect(indBal).toEqual(indBalOf(accts));
  });

  // D1 (owner 2026-11-02; E0 RX1 ruling 2026-11-23): the excess is RMD
  // dollars beyond the need, so it is never more than what the RMD added.
  // The rest of an over-draw (a strategy-fixed draw, a tax term the test
  // doesn't see) isn't RMD money. Worked: the RMD added 0.01 of a year that
  // drew 3,588.66 past need + tax: min(0.01, 3,588.66) = 0.01 reinvested.
  it("D1: an RMD that added $0.01 reinvests $0.01, not the year's $3,588.66 over-draw", () => {
    const accts = accounts();
    const indBal = indBalOf(accts);
    const excess = reinvest(
      "reinvest",
      0.01,
      [63588.66, 50000, 10000],
      accts,
      indBal,
    );
    expect(excess).toBe(0.01);
    expect(
      [indBal.get(indKey(accts[0]!))!, indBal.get(indKey(accts[1]!))!].map(
        (v) => Math.round(v * 100),
      ),
    ).toEqual([3_000_001, 1_000_000]);
  });

  it("D1: an RMD larger than the over-draw reinvests only the over-draw", () => {
    // Added 20,000; drawn 90,000 − need 50,000 − tax 10,000 = 30,000 over:
    // min(20,000, 30,000) = 20,000.
    const accts = accounts();
    expect(
      reinvest("spend", 20000, [90000, 50000, 10000], accts, indBalOf(accts)),
    ).toBe(20000);
  });

  // Social Security 40,000 past the need pays the year's 10,000 tax first;
  // the 30,000 left is the surplus's excess, and the draw's net cost is 0.
  const surplusYear = (rmdAdded: number, totalWithdrawal: number) => ({
    rmdAdded,
    totalWithdrawal,
    afterTaxNeed: 0,
    ssSurplus: 40000,
    cost: { netCost: 0, taxCost: 10000 },
  });

  it("Social Security's surplus past the tax it pays is its own part", () => {
    expect(yearExcess(surplusYear(0, 0))).toEqual({
      rmd: 0,
      socialSecurity: 30000,
    });
  });

  it("a surplus smaller than the tax leaves no Social Security part", () => {
    expect(
      yearExcess({
        rmdAdded: 0,
        totalWithdrawal: 60000,
        afterTaxNeed: 52000,
        ssSurplus: 2000,
        cost: { netCost: 8000, taxCost: 10000 },
      }),
    ).toEqual({ rmd: 0, socialSecurity: 0 });
  });

  it("an RMD drawn past the need beside the surplus: both parts, each whole", () => {
    // The RMD's 20,000 is all past the need (net cost 0); the surplus
    // still pays the 10,000 tax: 30,000 left.
    expect(yearExcess(surplusYear(20000, 20000))).toEqual({
      rmd: 20000,
      socialSecurity: 30000,
    });
  });

  it("reinvestExcess credits the amount by balance and returns it; 0 changes nothing", () => {
    const accts = accounts();
    const indBal = indBalOf(accts);
    // 30,000 by 30k:10k -> 22,500 and 7,500.
    expect(
      reinvestExcess(30000, accts, indBal, indKey, new Map(), NO_OWNER),
    ).toBe(30000);
    expect(indBal.get(indKey(accts[0]!))).toBe(52500);
    expect(indBal.get(indKey(accts[1]!))).toBe(17500);
    const untouched = indBalOf(accts);
    expect(
      reinvestExcess(0, accts, untouched, indKey, new Map(), NO_OWNER),
    ).toBe(0);
    expect(untouched).toEqual(indBalOf(accts));
  });

  it("reinvestExcess: a part two owners' shares land on takes both, and the total is returned", () => {
    const [a, b] = accounts();
    // Person 1 has no part and there is no joint part: their 3,000 lands on
    // both by balance (2,250 and 750); person 2's 1,000 lands on their own B.
    const accts = [
      { ...a!, ownerPersonId: 3 },
      { ...b!, ownerPersonId: 2 },
    ];
    const [ka, kb] = accts.map((ia) => indKey(ia));
    const indBal = indBalOf(accts);
    const owners = new Map([
      [1, 3],
      [2, 1],
    ]);
    expect(reinvestExcess(4000, accts, indBal, indKey, new Map(), owners)).toBe(
      4000,
    );
    expect([indBal.get(ka!), indBal.get(kb!)]).toEqual([32250, 11750]);
  });

  it("takeBackCredit takes from each part by its credit left, basis falling by what each gives", () => {
    const accts = accounts();
    const [a, b] = accts.map((ia) => indKey(ia));
    const indBal = indBalOf(accts);
    const basis = new Map([
      [a!, 20000],
      [b!, 500],
    ]);
    // A took 6,000 to 32,000, then sold 2,000 (4,000 left); B took 2,000 to
    // 13,000, then sold 3,000 (none left). 3,000 all from A; B is untouched.
    const parts = new Map([
      [a!, { credit: 6000, balance: 32000 }],
      [b!, { credit: 2000, balance: 13000 }],
    ]);
    expect(takeBackCredit(3000, parts, indBal, basis)).toBe(3000);
    expect([indBal.get(a!), indBal.get(b!)]).toEqual([27000, 10000]);
    expect([basis.get(a!), basis.get(b!)]).toEqual([17000, 500]);
    // Never more than is left: A holds 27,000 but has 4,000 left.
    const again = indBalOf(accts);
    expect(takeBackCredit(50000, parts, again, new Map())).toBe(4000);
    expect(takeBackCredit(0, new Map(), again, basis)).toBe(0);
  });

  it("socialSecurityOwners: each person's benefit; a household benefit is the primary person's", () => {
    const entries = [
      { personId: 1, amount: 30000 },
      { personId: 2, amount: 0 },
    ];
    expect(socialSecurityOwners(entries, 1)).toEqual(
      new Map([
        [1, 30000],
        [2, 0],
      ]),
    );
    expect(socialSecurityOwners(undefined, 1)).toEqual(new Map([[1, 1]]));
    expect(socialSecurityOwners(undefined, null)).toEqual(new Map());
  });
});

describe("trackDepletions", () => {
  /** The opening parts noted as held, then IRA and HSA emptied. */
  function emptied() {
    const { accountBalance } = start();
    const run = {
      accountBalance,
      partsHeld: new Set<string>(),
      depletionTracked: new Set<string>(),
      accountDepletions: [] as ProjectionResult["accountDepletions"],
    };
    noteHeldParts(accountBalance, run.partsHeld);
    accountBalance.ira = {
      structure: "roth_traditional",
      traditional: 0,
      roth: 0,
    };
    accountBalance.hsa = { structure: "single_bucket", balance: -0.5 };
    return run;
  }

  it("records each part that held money once, at or below 0, with the year and age", () => {
    const run = emptied();
    trackDepletions(run, 2040, 80);
    trackDepletions(run, 2041, 81);
    expect(run.accountDepletions).toEqual(PINNED_DEPLETIONS);
    expect([...run.depletionTracked].sort()).toEqual(["hsa", "ira_trad"]);
  });

  it("a part left with cents is emptied, one left with a dollar isn't", () => {
    const run = emptied();
    run.accountBalance.hsa = { structure: "single_bucket", balance: 0.13 };
    run.accountBalance.ira = {
      structure: "roth_traditional",
      traditional: 1,
      roth: 0,
    };
    trackDepletions(run, 2040, 80);
    expect(run.accountDepletions.map((d) => d.category)).toEqual(["hsa"]);
  });

  it("a part that never held money is never emptied (403(b) and the IRA's Roth side at $0)", () => {
    const run = emptied();
    trackDepletions(run, 2040, 80);
    const named = run.accountDepletions.map(
      (d) => `${d.category}:${d.subType}`,
    );
    expect(named).not.toContain("403b:traditional");
    expect(named).not.toContain("403b:roth");
    expect(named).not.toContain("ira:roth");
  });

  it("a part opened at $0 counts once money reached it, and again empties", () => {
    const run = emptied();
    run.accountBalance["403b"] = {
      structure: "roth_traditional",
      traditional: 0,
      roth: 5000,
    };
    noteHeldParts(run.accountBalance, run.partsHeld);
    run.accountBalance["403b"] = {
      structure: "roth_traditional",
      traditional: 0,
      roth: 0,
    };
    trackDepletions(run, 2042, 82);
    expect(run.accountDepletions).toContainEqual({
      category: "403b",
      subType: "roth",
      depletionYear: 2042,
      depletionAge: 82,
    });
    expect(run.depletionTracked.has("403b_trad")).toBe(false);
  });
});

/** Category order as the config lists it; the second call adds nothing. */
const PINNED_DEPLETIONS: ProjectionResult["accountDepletions"] = [
  {
    category: "ira",
    subType: "traditional",
    depletionYear: 2040,
    depletionAge: 80,
  },
  {
    category: "hsa",
    subType: undefined,
    depletionYear: 2040,
    depletionAge: 80,
  },
];

describe("cleanupDust (pins current behavior)", () => {
  const indKey = makeIndKey();
  const accts = [makeIndividualAccount({ name: "IRA", category: "ira" })];

  it("zeroes every account part when the buckets total under $1", () => {
    const balances: TaxBuckets = {
      preTax: 0.4,
      taxFree: 0.3,
      hsa: 0.2,
      afterTax: 0.09,
      afterTaxBasis: 0.05,
    };
    const indBal = new Map([[indKey(accts[0]!), 0.4]]);
    expect(cleanupDust(balances, accts, indKey, indBal)).toBe(true);
    // The parts are zeroed from the bucket total alone; the settled point
    // after it gives the categories and buckets.
    expect(indBal.get(indKey(accts[0]!))).toBe(0);
  });

  it("leaves everything at exactly $1", () => {
    const balances: TaxBuckets = {
      preTax: 0.5,
      taxFree: 0.5,
      hsa: 0,
      afterTax: 0,
      afterTaxBasis: 0,
    };
    const indBal = new Map([[indKey(accts[0]!), 0.5]]);
    expect(cleanupDust(balances, accts, indKey, indBal)).toBe(false);
    expect(indBal.get(indKey(accts[0]!))).toBe(0.5);
  });
});
