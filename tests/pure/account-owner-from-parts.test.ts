import { describe, it, expect } from "vitest";
import { accountDisplayName } from "@/lib/utils/account-name";
import { ownerFromParts, partOwnerIds } from "@/lib/utils/part-owners";

/** Q-OWNER-FROM-PARTS: an account's owner is derived from its parts. */
const names = new Map([
  [1, "Alex"],
  [2, "Sam"],
]);
const individual = { ownershipType: "individual", ownerPersonId: 1 };
const joint = { ownershipType: "joint", ownerPersonId: null };

describe("ownerFromParts", () => {
  it("names the one person when every part is theirs", () => {
    expect(
      ownerFromParts(
        [{ ownerPersonId: 2 }, { ownerPersonId: 2 }],
        names,
        joint,
      ),
    ).toBe("Sam");
  });

  it("names every person when the parts belong to different people", () => {
    expect(
      ownerFromParts(
        [{ ownerPersonId: 2 }, { ownerPersonId: 1 }, { ownerPersonId: 2 }],
        names,
        joint,
      ),
    ).toBe("Alex & Sam");
  });

  it("says Joint only when the parts are really joint", () => {
    expect(ownerFromParts([{ ownerPersonId: null }], names, joint)).toBe(
      "Joint",
    );
    // A part with no owner under a person's account is that person's.
    expect(ownerFromParts([{ ownerPersonId: null }], names, individual)).toBe(
      "Alex",
    );
  });

  it("names the people of a mixed account, with Joint only on its joint part", () => {
    expect(
      ownerFromParts(
        [{ ownerPersonId: null }, { ownerPersonId: 2 }, { ownerPersonId: 1 }],
        names,
        joint,
      ),
    ).toBe("Alex & Sam");
  });

  it("reads the account's own owner when it has no parts", () => {
    expect(ownerFromParts([], names, joint)).toBe("Joint");
    expect(ownerFromParts([], names, individual)).toBe("Alex");
    expect(
      ownerFromParts([], names, { ownershipType: "individual" }),
    ).toBeNull();
  });

  it("leaves out an owner who isn't among the people", () => {
    expect(
      ownerFromParts(
        [{ ownerPersonId: 1 }, { ownerPersonId: 9 }],
        names,
        joint,
      ),
    ).toBe("Alex");
    expect(ownerFromParts([{ ownerPersonId: 9 }], names, joint)).toBeNull();
  });
});

describe("partOwnerIds", () => {
  it("lists each distinct owner, a part with none taking a person's account's owner", () => {
    const parts = [{ ownerPersonId: null }, { ownerPersonId: 1 }];
    expect(partOwnerIds(parts, individual)).toEqual([1]);
    expect(partOwnerIds(parts, joint)).toEqual([null, 1]);
    expect(partOwnerIds([], joint)).toEqual([]);
  });
});

describe("accountDisplayName with the owner from its parts", () => {
  const account = {
    accountType: "ira",
    label: null,
    institution: "Acme Invest",
    accountLabel: "Joint IRA (Acme Invest)",
    ownershipType: "joint",
  };

  it("builds the name with the parts' owner over the stored joint label", () => {
    expect(accountDisplayName({ ...account, partsOwner: "Alex & Sam" })).toBe(
      "Alex & Sam IRA (Acme Invest)",
    );
  });

  it("keeps a user-set name, and the stored label when no owner is known", () => {
    expect(
      accountDisplayName({
        ...account,
        displayName: "Our IRA",
        partsOwner: "Alex & Sam",
      }),
    ).toBe("Our IRA");
    expect(accountDisplayName({ ...account, partsOwner: null })).toBe(
      "Joint IRA (Acme Invest)",
    );
  });
});
