/** An account typed beside its balance: which tracked account it names, and when it is refused. */
import { describe, expect, it } from "vitest";
import {
  trackedAccountOf,
  typedAccountRefusal,
} from "@/lib/pure/accounts/typed-account";

const tracked = {
  id: 1,
  institution: "Example Funds",
  accountType: "ira",
  subType: null as string | null,
  label: null as string | null,
  ownerPersonId: 1 as number | null,
  parentCategory: "Retirement",
  isActive: true,
};
const typed = {
  institution: "Example Funds",
  accountType: "ira",
  ownerPersonId: 1,
};
const idOf = (...args: Parameters<typeof trackedAccountOf<typeof tracked>>) =>
  trackedAccountOf(...args)?.id;

describe("trackedAccountOf", () => {
  it("matches the institution in any letters and spacing", () => {
    expect(idOf({ ...typed, institution: " example FUNDS " }, [tracked])).toBe(
      1,
    );
  });

  it.each([
    ["institution", { institution: "Example Brokers" }],
    ["type", { accountType: "401k" }],
    ["owner", { ownerPersonId: 2 }],
    ["joint owner", { ownerPersonId: null }],
  ])("another %s is another account", (_, other) => {
    expect(idOf({ ...typed, ...other }, [tracked])).toBeUndefined();
  });

  it("an account with a sub-type or label of its own isn't the one typed", () => {
    expect(
      idOf(typed, [
        { ...tracked, subType: "Rollover" },
        { ...tracked, label: "Old job" },
      ]),
    ).toBeUndefined();
  });

  it("prefers the open account to a closed one of the same name", () => {
    const closed = { ...tracked, id: 2, isActive: false };
    expect(idOf(typed, [closed, tracked])).toBe(1);
    expect(idOf(typed, [closed])).toBe(2);
  });
});

describe("typedAccountRefusal", () => {
  it("refuses a closed account, and a category it doesn't have", () => {
    expect(typedAccountRefusal({}, { ...tracked, isActive: false })).toBe(
      "closed",
    );
    expect(typedAccountRefusal({ parentCategory: "Portfolio" }, tracked)).toBe(
      "category",
    );
    expect(
      typedAccountRefusal({ parentCategory: "Retirement" }, tracked),
    ).toBeNull();
    // No category was asked: the tracked account's own stands.
    expect(typedAccountRefusal({}, tracked)).toBeNull();
  });
});
