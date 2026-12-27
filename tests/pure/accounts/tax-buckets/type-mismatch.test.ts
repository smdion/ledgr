import { describe, expect, it } from "vitest";
import { typeMismatchNotes } from "@/lib/pure/accounts/tax-buckets/type-mismatch";
import type { TaxBucketSnapshotAccount } from "@/lib/pure/accounts/tax-buckets/tax-buckets";

const people = [{ id: 1, name: "Alex" }];

const row = (
  overrides: Partial<TaxBucketSnapshotAccount>,
): TaxBucketSnapshotAccount => ({
  portfolioAccountId: 1,
  institution: "Schwab",
  taxType: "afterTax",
  accountType: "brokerage",
  subType: null,
  label: null,
  parentCategory: "Retirement",
  amount: 1000,
  ownerPersonId: 1,
  performanceAccountId: 1,
  displayName: null,
  accountLabel: null,
  ...overrides,
});

const account = (accountType: string, isActive = true) => ({
  id: 1,
  isActive,
  accountType,
  ownerPersonId: 1,
  label: null,
  displayName: "Rainy day",
});

const notes = (
  rows: TaxBucketSnapshotAccount[],
  ...a: Parameters<typeof account>
) => typeMismatchNotes(rows, [account(...a)], people);

describe("typeMismatchNotes", () => {
  it("names an account held in several rows once, by its own name", () => {
    const [note, ...rest] = notes(
      [row({}), row({ portfolioAccountId: 2 })],
      "ira",
    );
    expect(rest).toEqual([]);
    expect(note).toMatch(/^Rainy day has the type IRA, but its balance/);
  });

  it("says nothing when neither type, or both, keep a cost basis", () => {
    expect(notes([row({ accountType: "ira" })], "401k")).toEqual([]);
    expect(notes([row({})], "brokerage")).toEqual([]);
  });

  it("says nothing for a closed account, an empty balance or an unlinked row", () => {
    expect(notes([row({})], "ira", false)).toEqual([]);
    expect(notes([row({ amount: 0 })], "ira")).toEqual([]);
    expect(notes([row({ performanceAccountId: null })], "ira")).toEqual([]);
  });

  it("reads a sub-type row by its account's main row", () => {
    const sub = row({
      portfolioAccountId: 2,
      accountType: "ira",
      subType: "Rollover",
    });
    expect(notes([row({}), sub], "brokerage")).toEqual([]);
  });
});
