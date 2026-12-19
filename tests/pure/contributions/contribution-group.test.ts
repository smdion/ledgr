/** A contribution group's identity (its label, its own stored parent and its
 *  type key), the name a card shows beside an overflow account's type, and a
 *  spouse's money on a shared limit. */
import { describe, it, expect } from "vitest";
import {
  contributionGroup,
  contributionSubTypeLabel,
  othersOnLimit,
  taxSideOf,
} from "@/lib/pure/contributions/contribution-group";
import { TAX_TREATMENT_VALUES } from "@/lib/config/enum-values";

const row = (o: Partial<Parameters<typeof contributionGroup>[0]>) => ({
  accountType: "brokerage",
  subType: null,
  label: null,
  parentCategory: "Portfolio",
  performanceAccountId: null,
  ...o,
});

describe("taxSideOf", () => {
  it("puts each treatment on its own side", () => {
    expect(TAX_TREATMENT_VALUES.map((t) => [t, taxSideOf(t)])).toEqual(
      expect.arrayContaining([
        ["pre_tax", "preTax"],
        ["tax_free", "taxFree"],
        ["after_tax", "afterTax"],
        ["hsa", "hsa"],
      ]),
    );
  });
});

describe("contributionGroup", () => {
  it("an unnamed brokerage is named by its stored parent, and each parent is its own group", () => {
    const portfolio = contributionGroup(row({}), null);
    const retirement = contributionGroup(
      row({ parentCategory: "Retirement" }),
      null,
    );
    expect(portfolio.label).toBe("Long Term Brokerage");
    expect(retirement.label).toBe("Retirement Brokerage");
    expect(portfolio.groupKey).not.toBe(retirement.groupKey);
  });

  it("the same label under two parents is two groups of one type key", () => {
    const a = contributionGroup(row({ label: "Kids" }), null);
    const b = contributionGroup(
      row({ label: "Kids", parentCategory: "Retirement" }),
      null,
    );
    expect([a.label, b.label]).toEqual(["Kids Brokerage", "Kids Brokerage"]);
    expect([a.parentCategory, b.parentCategory]).toEqual([
      "Portfolio",
      "Retirement",
    ]);
    expect(a.categoryKey).toBe(b.categoryKey);
    expect(a.groupKey).not.toBe(b.groupKey);
  });

  it("rows with the same label, parent and key share a group", () => {
    expect(contributionGroup(row({}), "Taxable").groupKey).toBe(
      contributionGroup(row({ label: "Other" }), "Taxable").groupKey,
    );
  });

  it("rows linked to two accounts of one name are two groups; rows linked to one account share its group", () => {
    const name = "Alex Brokerage (Acme Invest)";
    const first = contributionGroup(row({ performanceAccountId: 1 }), name);
    const second = contributionGroup(row({ performanceAccountId: 2 }), name);
    const firstAgain = contributionGroup(
      row({ performanceAccountId: 1, label: "Kids" }),
      name,
    );
    expect([first.label, second.label]).toEqual([name, name]);
    expect(first.groupKey).not.toBe(second.groupKey);
    expect(firstAgain.groupKey).toBe(first.groupKey);
  });

  it("a linked account's name, then the row's label, come first", () => {
    const retirement = row({ parentCategory: "Retirement", label: "Kids" });
    expect(contributionGroup(retirement, "Vanguard Taxable").label).toBe(
      "Vanguard Taxable",
    );
    expect(contributionGroup(retirement, null).label).toBe("Kids Brokerage");
  });

  it("a sub-type with its own display keeps its label and is keyed by it", () => {
    const espp = contributionGroup(row({ subType: "ESPP" }), "X");
    expect(espp.label).toBe("ESPP");
    expect(espp.categoryKey).toBe("espp");
    const ira = contributionGroup(
      row({
        accountType: "ira",
        subType: "Rollover",
        parentCategory: "Retirement",
      }),
      "X",
    );
    expect(ira.label).toBe("IRA");
    expect(ira.categoryKey).toBe("ira");
  });

  it("a stored type this version doesn't know shows as itself", () => {
    expect(
      contributionGroup(row({ accountType: "future_type" }), "X"),
    ).toMatchObject({ label: "future_type", categoryKey: "future_type" });
  });
});

describe("contributionSubTypeLabel", () => {
  it("names an overflow account's own sub-type label, else its label, else its sub-type", () => {
    expect(contributionSubTypeLabel(row({ subType: "espp" }))).toBe("ESPP");
    expect(
      contributionSubTypeLabel(row({ subType: "ESPP", label: "Kids" })),
    ).toBe("ESPP");
    expect(contributionSubTypeLabel(row({ label: "Kids" }))).toBe("Kids");
    expect(contributionSubTypeLabel(row({ subType: "Other" }))).toBe("Other");
    expect(contributionSubTypeLabel(row({}))).toBeNull();
  });

  it("is null for a type that absorbs no overflow, or one this version doesn't know", () => {
    expect(
      contributionSubTypeLabel(
        row({ accountType: "401k", subType: "Rollover" }),
      ),
    ).toBeNull();
    expect(
      contributionSubTypeLabel(row({ accountType: "529", label: "Kids" })),
    ).toBeNull();
  });
});

describe("othersOnLimit", () => {
  // Made-up figures: the other spouse holds $3,000 of a shared $8,000 family limit.
  const cap = {
    group: "hsa",
    annual: 2000,
    regularAnnual: 2000,
    bonusAnnual: 0,
    cappedAnnual: 2000,
    overBy: 0,
    limit: 8000,
    maxEmployee: 5000,
    othersShare: 3000,
    reason: null,
  };
  const own = { ownership: "individual" as const, cap };
  const joint = { ownership: "joint" as const, cap };

  it("is the cap's share of others, read off the person's own rows", () => {
    expect(othersOnLimit([joint, own])).toBe(3000);
  });

  it("is 0 with only a joint row, or no capped row", () => {
    expect(othersOnLimit([joint])).toBe(0);
    const uncapped = { ownership: "individual" as const, cap: undefined };
    expect(othersOnLimit([uncapped])).toBe(0);
    expect(othersOnLimit([])).toBe(0);
  });
});
