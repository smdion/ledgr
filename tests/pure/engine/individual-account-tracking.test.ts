/**
 * Contributions spread to each account: the spec-to-account mapping and
 * distributeContributions. The other cases are in individual-account-withdrawals
 * and individual-account-ledger.
 */
import { describe, it, expect } from "vitest";
import {
  makeIndKey,
  specKeyOf,
} from "@/lib/pure/engine/individual-accounts/ledger";
import { distributeContributions } from "@/lib/pure/engine/individual-accounts/contributions";
import { partYearCuts } from "@/lib/pure/engine/contribution-projection";
import { buildSpecToAccountMapping } from "@/lib/pure/engine/individual-accounts/spec-accounts";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type {
  ContributionSpec,
  AccumulationSlot,
} from "@/lib/pure/engine/types";
import {
  makeIndividualAccount,
  makeAccumulationSlot,
  makeContributionSpec,
  paysInto,
  retirementOverflow,
  uncappedAmounts,
} from "../fixtures/engine-fixtures";

describe("buildSpecToAccountMapping", () => {
  const indKey = makeIndKey();

  // One account (performance account 9) and the specs that pay it.
  const part = (
    taxType: IndividualAccountInput["taxType"],
    ownerPersonId?: number,
  ) =>
    makeIndividualAccount({
      name: "IRA",
      category: "ira",
      taxType,
      performanceAccountId: 9,
      ...(ownerPersonId != null ? { ownerPersonId } : {}),
    });
  const ira = (over: Partial<ContributionSpec>) =>
    makeContributionSpec({
      category: "ira",
      taxTreatment: "pre_tax",
      contributionAccountId: 1,
      account: { kind: "performance", performanceAccountId: 9 },
      ...over,
    });
  const join = (spec: ContributionSpec, accounts: IndividualAccountInput[]) =>
    buildSpecToAccountMapping([spec], accounts, indKey).specToAccount.get(
      specKeyOf(spec),
    );

  it("a spec pays its own account's part of its tax type for its person, never another account's", () => {
    const other = makeIndividualAccount({
      name: "IRA",
      category: "ira",
      taxType: "preTax",
      performanceAccountId: 8,
      ownerPersonId: 1,
    });
    const mine = part("preTax", 1);
    expect(join(ira({ personId: 1 }), [other, mine])).toEqual([indKey(mine)]);
  });

  it("an individual spec on an account held whole pays its joint part", () => {
    const whole = part("preTax");
    expect(join(ira({ personId: 1 }), [whole])).toEqual([indKey(whole)]);
  });

  it("a joint spec on an account held in owner parts pays each owner's part of its tax type", () => {
    const ann = part("preTax", 1);
    const bo = part("preTax", 2);
    const annRoth = part("taxFree", 1);
    expect(
      join(ira({ personId: null, ownership: "joint" }), [ann, annRoth, bo]),
    ).toEqual([indKey(ann), indKey(bo)]);
  });

  it("an unlinked spec pays its own contribution account's part", () => {
    const own = {
      ...part("preTax", 1),
      performanceAccountId: undefined,
      contributionAccountId: 1,
      origin: "spec" as const,
    };
    expect(
      join(ira({ personId: 1, account: { kind: "unlinked" } }), [
        part("preTax", 1),
        own,
      ]),
    ).toEqual([indKey(own)]);
  });

  it("a spec whose part the opening state didn't declare throws", () => {
    expect(() =>
      join(ira({ personId: 1, account: { kind: "unlinked" } }), [
        part("preTax", 1),
      ]),
    ).toThrow(/didn't declare/);
  });

  it("refuses two specs with one contribution account", () => {
    const spec = (name: string) =>
      makeContributionSpec({
        name,
        contributionAccountId: 7,
        account: { kind: "unlinked" },
      });
    expect(() =>
      buildSpecToAccountMapping(
        [spec("A"), spec("B")],
        [makeIndividualAccount({ name: "401k", category: "401k" })],
        indKey,
      ),
    ).toThrow(/one contribution account \(7\)/);
  });
});

// ---------------------------------------------------------------------------
// distributeContributions
// ---------------------------------------------------------------------------

describe("distributeContributions", () => {
  const indKey = makeIndKey();
  /** 120,000 of pay in the base year and this one; limits not yet grown. */
  const PAY_120K = {
    projectedSalary: 120000,
    salaryBase: 120000,
    limitGrowthFactor: 1,
  };

  function makeInput(overrides: Record<string, unknown> = {}) {
    const accounts: IndividualAccountInput[] = [
      makeIndividualAccount({
        name: "Trad 401k",
        category: "401k",
        taxType: "preTax",
        ownerName: "Alice",
      }),
      makeIndividualAccount({
        name: "Roth 401k",
        category: "401k",
        taxType: "taxFree",
        ownerName: "Alice",
      }),
    ];
    const indBalance = new Map<string, number>();
    for (const a of accounts) indBalance.set(indKey(a), a.startingBalance ?? 0);
    const indParentCat = new Map<string, string>();

    const specs: ContributionSpec[] = [
      makeContributionSpec({
        category: "401k",
        name: "Trad 401k",
        method: "percent_of_salary",
        value: 0.1,
        salaryFraction: 1,
        baseAnnual: 12000,
        taxTreatment: "pre_tax",
        ownerName: "Alice",
        contributionAccountId: 1,
        account: paysInto(accounts[0]!),
      }),
      makeContributionSpec({
        category: "401k",
        name: "Roth 401k",
        method: "percent_of_salary",
        value: 0.06,
        salaryFraction: 1,
        baseAnnual: 7200,
        taxTreatment: "tax_free",
        ownerName: "Alice",
        contributionAccountId: 2,
        account: paysInto(accounts[1]!),
      }),
    ];

    const specToAccount = new Map<string, readonly string[]>();
    specToAccount.set(specKeyOf(specs[0]!), [indKey(accounts[0]!)]);
    specToAccount.set(specKeyOf(specs[1]!), [indKey(accounts[1]!)]);
    const accountsWithSpecs = new Set([...specToAccount.values()].flat());

    const slots: AccumulationSlot[] = [
      makeAccumulationSlot("401k", {
        employeeContrib: 19200,
        traditionalContrib: 12000,
        rothContrib: 7200,
        employerMatch: 6000,
      }),
    ];

    return {
      slots,
      contributionSpecs: specs,
      cappedAmounts: uncappedAmounts(specs, PAY_120K),
      // The $6,000 match, shared by the two rows' money.
      matchBySpec: [3750, 2250],
      indAccounts: accounts,
      indKey,
      indBalance,
      indParentCat,
      specToAccount,
      accountsWithSpecs,
      specCuts: partYearCuts(specs, 1, { year: 2026, before: 0 }),
      proRate: 1,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 0,
      ...overrides,
    };
  }

  it("distributes roth_traditional slot contribs by tax treatment", () => {
    const input = makeInput();
    const result = distributeContributions(input);

    const tradKey = indKey(input.indAccounts[0]!);
    const rothKey = indKey(input.indAccounts[1]!);

    expect(result.indContributions.get(tradKey)).toBe(12000);
    expect(result.indContributions.get(rothKey)).toBe(7200);
  });

  it("mutates indBal with contributions", () => {
    const input = makeInput();
    const tradKey = indKey(input.indAccounts[0]!);
    const startBal = input.indBalance.get(tradKey) ?? 0;

    distributeContributions(input);

    expect(input.indBalance.get(tradKey)!).toBeGreaterThan(startBal);
  });

  it("puts each row's match in the pre-tax part of its own account", () => {
    const input = makeInput();
    const [trad, roth] = input.indAccounts as [
      IndividualAccountInput,
      IndividualAccountInput,
    ];
    // The Roth account gains the pre-tax part its match goes to.
    const rothPreTax = { ...roth, taxType: "preTax" as const };
    input.indAccounts.push(rothPreTax);
    input.indBalance.set(indKey(rothPreTax), 0);
    const result = distributeContributions(input);

    expect(result.indMatch.get(indKey(trad))).toBe(3750);
    expect(result.indMatch.get(indKey(rothPreTax))).toBe(2250);
    expect(result.indMatch.get(indKey(roth)) ?? 0).toBe(0);
  });

  it("distributes single-bucket category contribs by spec weight", () => {
    const brokA = makeIndividualAccount({
      name: "Brok A",
      category: "brokerage",
      taxType: "afterTax",
      ownerName: "Alice",
      startingBalance: 0,
    });
    const brokB = makeIndividualAccount({
      name: "Brok B",
      category: "brokerage",
      taxType: "afterTax",
      ownerName: "Alice",
      startingBalance: 0,
    });
    const accounts = [brokA, brokB];
    const indBalance = new Map<string, number>();
    for (const a of accounts) indBalance.set(indKey(a), 0);

    const specs: ContributionSpec[] = [
      makeContributionSpec({
        category: "brokerage",
        name: "Brok A",
        contributionAccountId: 1,
        account: paysInto(brokA),
        method: "percent_of_salary",
        value: 0.1,
        salaryFraction: 1,
        baseAnnual: 12000,
        taxTreatment: "after_tax",
        ownerName: "Alice",
      }),
      makeContributionSpec({
        category: "brokerage",
        name: "Brok B",
        method: "percent_of_salary",
        value: 0.05,
        salaryFraction: 1,
        baseAnnual: 6000,
        taxTreatment: "after_tax",
        ownerName: "Alice",
        contributionAccountId: 2,
        account: paysInto(brokB),
      }),
    ];

    const specToAccount = new Map<string, readonly string[]>();
    specToAccount.set(specKeyOf(specs[0]!), [indKey(brokA)]);
    specToAccount.set(specKeyOf(specs[1]!), [indKey(brokB)]);

    const slots: AccumulationSlot[] = [
      makeAccumulationSlot("brokerage", {
        employeeContrib: 18000,
        irsLimit: Infinity,
        effectiveLimit: Infinity,
      }),
    ];

    const result = distributeContributions({
      slots,
      contributionSpecs: specs,
      cappedAmounts: uncappedAmounts(specs, PAY_120K),
      matchBySpec: specs.map(() => 0),
      indAccounts: accounts,
      indKey,
      indBalance,
      indParentCat: new Map(),
      specToAccount,
      accountsWithSpecs: new Set([...specToAccount.values()].flat()),
      specCuts: partYearCuts(specs, 1, { year: 2026, before: 0 }),
      proRate: 1,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 0,
    });

    // 2:1 ratio (12000:6000) → 12000 to A, 6000 to B
    expect(result.indContributions.get(indKey(brokA))).toBe(12000);
    expect(result.indContributions.get(indKey(brokB))).toBe(6000);
  });

  it("distributes overflow to brokerage accounts respecting targetAnnual", () => {
    const brokA = makeIndividualAccount({
      name: "Brok A",
      category: "brokerage",
      taxType: "afterTax",
      startingBalance: 0,
    });
    const accounts = [brokA];
    const indBalance = new Map<string, number>();
    indBalance.set(indKey(brokA), 0);

    const specs: ContributionSpec[] = [
      makeContributionSpec({
        category: "brokerage",
        name: "Brok A",
        contributionAccountId: 1,
        account: paysInto(brokA),
        method: "fixed_per_period",
        value: 500,
        salaryFraction: 1,
        baseAnnual: 6000,
        taxTreatment: "after_tax",
        targetAnnual: 10000,
        allocationPriority: 0,
      }),
    ];

    const specToAccount = new Map<string, readonly string[]>();
    specToAccount.set(specKeyOf(specs[0]!), [indKey(brokA)]);

    const result = distributeContributions({
      // The brokerage slot carries the year's overflow.
      slots: [makeAccumulationSlot("brokerage", { employeeContrib: 5000 })],
      contributionSpecs: specs,
      cappedAmounts: uncappedAmounts(specs, PAY_120K),
      matchBySpec: specs.map(() => 0),
      indAccounts: accounts,
      indKey,
      indBalance,
      indParentCat: new Map(),
      specToAccount,
      accountsWithSpecs: new Set([...specToAccount.values()].flat()),
      specCuts: partYearCuts(specs, 1, { year: 2026, before: 0 }),
      proRate: 1,
      useRealContributions: false,
      overflow: retirementOverflow(5000),
      rampAmount: 0,
    });

    // Overflow of 5000 should go to brokA (room = targetAnnual 10000 - 0 current = 10000, so 5000 fits)
    expect(result.indOverflow.get(indKey(brokA))).toBe(5000);
  });

  it("distributes ramp to brokerage accounts", () => {
    const brokA = makeIndividualAccount({
      name: "Brok A",
      category: "brokerage",
      taxType: "afterTax",
      startingBalance: 50000,
      parentCategory: "Portfolio",
    });
    const accounts = [brokA];
    const indBalance = new Map<string, number>();
    indBalance.set(indKey(brokA), 50000);

    const specs: ContributionSpec[] = [
      makeContributionSpec({
        category: "brokerage",
        name: "Brok A",
        contributionAccountId: 1,
        account: paysInto(brokA),
        taxTreatment: "after_tax",
        baseAnnual: 6000,
      }),
    ];

    const specToAccount = new Map<string, readonly string[]>();
    specToAccount.set(specKeyOf(specs[0]!), [indKey(brokA)]);

    const result = distributeContributions({
      slots: [],
      contributionSpecs: specs,
      cappedAmounts: uncappedAmounts(specs, PAY_120K),
      matchBySpec: specs.map(() => 0),
      indAccounts: accounts,
      indKey,
      indBalance,
      indParentCat: new Map(),
      specToAccount,
      accountsWithSpecs: new Set([...specToAccount.values()].flat()),
      specCuts: partYearCuts(specs, 1, null),
      proRate: 1,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 3000,
    });

    expect(result.indRamp.get(indKey(brokA))).toBe(3000);
  });

  it("gives the ramp to the Portfolio brokerage with specs of its own, not one without, nor a Retirement one", () => {
    const brokerage = (name: string, parentCategory: string) =>
      makeIndividualAccount({
        name,
        category: "brokerage",
        taxType: "afterTax",
        startingBalance: 50000,
        parentCategory,
      });
    const withSpecs = brokerage("Brok A", "Portfolio");
    const withoutSpecs = brokerage("Brok B", "Portfolio");
    const retirement = brokerage("Brok R", "Retirement");
    const accounts = [retirement, withoutSpecs, withSpecs];
    const indBalance = new Map(accounts.map((ia) => [indKey(ia), 50000]));

    const result = distributeContributions({
      slots: [],
      contributionSpecs: [],
      cappedAmounts: [],
      matchBySpec: [],
      indAccounts: accounts,
      indKey,
      indBalance,
      indParentCat: new Map(),
      specToAccount: new Map(),
      accountsWithSpecs: new Set([indKey(withSpecs)]),
      specCuts: [],
      proRate: 1,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 3000,
    });

    expect([...result.indRamp]).toEqual([[indKey(withSpecs), 3000]]);
  });

  it("tracks intentional contributions for brokerage specs", () => {
    const brokA = makeIndividualAccount({
      name: "Brok A",
      category: "brokerage",
      taxType: "afterTax",
      startingBalance: 0,
    });
    const accounts = [brokA];
    const indBalance = new Map<string, number>();
    indBalance.set(indKey(brokA), 0);

    const specs: ContributionSpec[] = [
      makeContributionSpec({
        category: "brokerage",
        name: "Brok A",
        contributionAccountId: 1,
        account: paysInto(brokA),
        method: "percent_of_salary",
        value: 0.05,
        salaryFraction: 1,
        baseAnnual: 6000,
        taxTreatment: "after_tax",
      }),
    ];

    const specToAccount = new Map<string, readonly string[]>();
    specToAccount.set(specKeyOf(specs[0]!), [indKey(brokA)]);

    const result = distributeContributions({
      slots: [],
      contributionSpecs: specs,
      cappedAmounts: uncappedAmounts(specs, PAY_120K),
      matchBySpec: specs.map(() => 0),
      indAccounts: accounts,
      indKey,
      indBalance,
      indParentCat: new Map(),
      specToAccount,
      accountsWithSpecs: new Set([...specToAccount.values()].flat()),
      specCuts: partYearCuts(specs, 1, { year: 2026, before: 0 }),
      proRate: 1,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 0,
    });

    // Intentional = projectedSalary * salaryFraction * value * proRate = 120000 * 1 * 0.05 * 1 = 6000
    expect(result.indIntentional.get(indKey(brokA))).toBe(6000);
  });

  // Pinned-value tests below, ahead of a planned consolidation of this
  // formula with the identical one duplicated in contribution-routing.ts.
  // These cover the 3 branches/inputs not
  // exercised above — proRate scaling, contributionScaling "fixed_amount",
  // and fixedContribScalesWithSalary — so the refactor can be verified to
  // produce byte-identical results for both Step 1 (specRaw) and Step 5
  // (indIntentional).

  it("percent_of_salary scales by proRate (Step 1 + Step 5)", () => {
    const brokA = makeIndividualAccount({
      name: "Brok A",
      category: "brokerage",
      taxType: "afterTax",
      startingBalance: 0,
    });
    const indBalance = new Map<string, number>();
    indBalance.set(indKey(brokA), 0);

    const specs: ContributionSpec[] = [
      makeContributionSpec({
        category: "brokerage",
        name: "Brok A",
        contributionAccountId: 1,
        account: paysInto(brokA),
        method: "percent_of_salary",
        value: 0.05,
        salaryFraction: 1,
        baseAnnual: 6000,
        taxTreatment: "after_tax",
      }),
    ];
    const specToAccount = new Map<string, readonly string[]>();
    specToAccount.set(specKeyOf(specs[0]!), [indKey(brokA)]);

    const result = distributeContributions({
      slots: [],
      contributionSpecs: specs,
      cappedAmounts: uncappedAmounts(specs, PAY_120K),
      matchBySpec: specs.map(() => 0),
      indAccounts: [brokA],
      indKey,
      indBalance,
      indParentCat: new Map(),
      specToAccount,
      accountsWithSpecs: new Set([...specToAccount.values()].flat()),
      specCuts: partYearCuts(specs, 0.5, { year: 2026, before: 0.5 }),
      proRate: 0.5,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 0,
    });

    // 120000 * 1 * 0.05 * 0.5 = 3000
    expect(result.indIntentional.get(indKey(brokA))).toBe(3000);
  });

  it("contributionScaling fixed_amount: baseAnnual × limitGrowthFactor × proRate, salary-independent (Step 5)", () => {
    // Step 5 (indIntentional) only tracks isOverflowTarget categories, i.e.
    // brokerage — use contributionScaling: "fixed_amount" there to isolate
    // that branch (it's checked before the salary-scaling branch).
    const brokA = makeIndividualAccount({
      name: "Brok A",
      category: "brokerage",
      taxType: "afterTax",
      startingBalance: 0,
    });
    const indBalance = new Map<string, number>();
    indBalance.set(indKey(brokA), 0);

    const specs: ContributionSpec[] = [
      makeContributionSpec({
        category: "brokerage",
        name: "Brok A",
        contributionAccountId: 1,
        account: paysInto(brokA),
        method: "fixed_monthly",
        contributionScaling: "fixed_amount",
        baseAnnual: 4000,
        taxTreatment: "after_tax",
      }),
    ];
    const specToAccount = new Map<string, readonly string[]>();
    specToAccount.set(specKeyOf(specs[0]!), [indKey(brokA)]);

    const result = distributeContributions({
      slots: [],
      contributionSpecs: specs,
      // Pay deliberately mismatched with the base year's to prove this
      // branch ignores salary entirely.
      cappedAmounts: uncappedAmounts(specs, {
        projectedSalary: 250000,
        salaryBase: 120000,
        limitGrowthFactor: 1.03,
      }),
      matchBySpec: specs.map(() => 0),
      indAccounts: [brokA],
      indKey,
      indBalance,
      indParentCat: new Map(),
      specToAccount,
      accountsWithSpecs: new Set([...specToAccount.values()].flat()),
      specCuts: partYearCuts(specs, 0.5, null),
      proRate: 0.5,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 0,
    });

    // 4000 * 1.03 * 0.5 = 2060
    expect(result.indIntentional.get(indKey(brokA))).toBe(2060);
  });

  it("fixedContribScalesWithSalary category: baseAnnual × (projectedSalary/currentSalary) × proRate", () => {
    const brokA = makeIndividualAccount({
      name: "Brok A",
      category: "brokerage",
      taxType: "afterTax",
      startingBalance: 0,
    });
    const indBalance = new Map<string, number>();
    indBalance.set(indKey(brokA), 0);

    const specs: ContributionSpec[] = [
      makeContributionSpec({
        category: "brokerage",
        name: "Brok A",
        contributionAccountId: 1,
        account: paysInto(brokA),
        method: "fixed_monthly",
        baseAnnual: 10000,
        taxTreatment: "after_tax",
      }),
    ];
    const specToAccount = new Map<string, readonly string[]>();
    specToAccount.set(specKeyOf(specs[0]!), [indKey(brokA)]);

    const result = distributeContributions({
      slots: [],
      contributionSpecs: specs,
      cappedAmounts: uncappedAmounts(specs, {
        projectedSalary: 130000,
        salaryBase: 120000,
        limitGrowthFactor: 1,
      }),
      matchBySpec: specs.map(() => 0),
      indAccounts: [brokA],
      indKey,
      indBalance,
      indParentCat: new Map(),
      specToAccount,
      accountsWithSpecs: new Set([...specToAccount.values()].flat()),
      specCuts: partYearCuts(specs, 0.5, { year: 2026, before: 0.5 }),
      proRate: 0.5,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 0,
    });

    // 10000 * (130000/120000) * 0.5 = 5416.67
    expect(result.indIntentional.get(indKey(brokA))).toBe(5416.67);
  });

  it("a fixed_dollars row takes its dollars from a short slot first; the scaling row gets the rest", () => {
    const [hsaA, hsaB] = ["HSA A", "HSA B"].map((name) =>
      makeIndividualAccount({
        name,
        category: "hsa",
        taxType: "hsa",
        startingBalance: 0,
      }),
    );
    const specs: ContributionSpec[] = [hsaA!, hsaB!].map((a, i) =>
      makeContributionSpec({
        category: "hsa",
        name: a.name,
        contributionAccountId: i + 1,
        account: paysInto(a),
        method: "fixed_monthly",
        baseAnnual: 3000,
        taxTreatment: "hsa",
        ...(i === 0 ? { contributionScaling: "fixed_dollars" as const } : {}),
      }),
    );
    // Listed scaling row first: the fixed row still claims first.
    specs.reverse();
    const specToAccount = new Map<string, readonly string[]>(
      specs.map((s, i) => [specKeyOf(s), [indKey([hsaB!, hsaA!][i]!)]]),
    );

    const result = distributeContributions({
      slots: [makeAccumulationSlot("hsa", { employeeContrib: 5000 })],
      contributionSpecs: specs,
      cappedAmounts: uncappedAmounts(specs, PAY_120K),
      matchBySpec: specs.map(() => 0),
      indAccounts: [hsaA!, hsaB!],
      indKey,
      indBalance: new Map([
        [indKey(hsaA!), 0],
        [indKey(hsaB!), 0],
      ]),
      indParentCat: new Map(),
      specToAccount,
      accountsWithSpecs: new Set([...specToAccount.values()].flat()),
      specCuts: partYearCuts(specs, 1, { year: 2026, before: 0 }),
      proRate: 1,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 0,
    });

    expect(result.indContributions.get(indKey(hsaA!))).toBe(3000);
    expect(result.indContributions.get(indKey(hsaB!))).toBe(2000);
  });

  it("returns empty maps when no specs or slots", () => {
    const result = distributeContributions({
      slots: [],
      contributionSpecs: [],
      cappedAmounts: [],
      matchBySpec: [],
      indAccounts: [],
      indKey,
      indBalance: new Map(),
      indParentCat: new Map(),
      specToAccount: new Map(),
      accountsWithSpecs: new Set(),
      specCuts: [],
      proRate: 1,
      useRealContributions: false,
      overflow: retirementOverflow(0),
      rampAmount: 0,
    });

    expect(result.indContributions.size).toBe(0);
    expect(result.indMatch.size).toBe(0);
    expect(result.indOverflow.size).toBe(0);
    expect(result.indRamp.size).toBe(0);
    expect(result.indIntentional.size).toBe(0);
  });
});
