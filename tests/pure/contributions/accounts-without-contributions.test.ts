import { describe, it, expect } from "vitest";
import { accountsWithoutContributions } from "@/lib/pure/contributions/accounts-without-contributions";

const base = {
  isActive: true,
  accountType: "401k",
  subType: null,
  label: null,
  institution: "Fictional Bank",
  displayName: null as string | null,
  accountLabel: null,
  ownershipType: "individual",
  ownerPersonId: 1 as number | null,
  parentCategory: "Retirement",
  displayOrder: 0,
};

const account = (id: number, overrides: Partial<typeof base> = {}) => ({
  ...base,
  id,
  displayName: `Account ${id}`,
  ...overrides,
});

const names = new Map([[1, "Avery"]]);

describe("accountsWithoutContributions", () => {
  it("lists an active account no spec pays, with its data", () => {
    const listed = accountsWithoutContributions(
      [account(5, { accountType: "hsa" })],
      [],
      {},
      names,
    );
    expect(listed).toEqual([
      {
        performanceAccountId: 5,
        accountDisplayName: "Account 5",
        category: "hsa",
        taxType: "hsa",
        parentCategory: "Retirement",
        accountOwnerPersonIds: [1],
      },
    ]);
  });

  it("leaves out a paid account, an inactive one and an unknown type", () => {
    const listed = accountsWithoutContributions(
      [
        account(1),
        account(2, { isActive: false }),
        account(3, { accountType: "not_a_type" }),
      ],
      [{ performanceAccountIds: [1] }],
      {},
      names,
    );
    expect(listed).toEqual([]);
  });

  it("a Roth/Traditional account names a tax type only when its parts hold one", () => {
    const listed = accountsWithoutContributions(
      [account(1), account(2), account(3)],
      [],
      {
        "401k": [
          { taxType: "taxFree", performanceAccountIds: [1, 2] },
          { taxType: "preTax", performanceAccountIds: [2] },
        ],
      },
      names,
    );
    expect(listed.map((a) => [a.performanceAccountId, a.taxType])).toEqual([
      [1, "taxFree"],
      [2, null],
      [3, null],
    ]);
  });

  it("a joint account has no owner; no stored parent is Retirement money", () => {
    const [joint] = accountsWithoutContributions(
      [account(1, { ownerPersonId: null, parentCategory: "" })],
      [],
      {},
      names,
    );
    expect(joint!.accountOwnerPersonIds).toEqual([]);
    expect(joint!.parentCategory).toBe("Retirement");
  });

  it("lists in display order, then id", () => {
    const listed = accountsWithoutContributions(
      [
        account(3, { displayOrder: 1 }),
        account(2, { displayOrder: 0 }),
        account(1, { displayOrder: 1 }),
      ],
      [],
      {},
      names,
    );
    expect(listed.map((a) => a.performanceAccountId)).toEqual([2, 1, 3]);
  });
});
