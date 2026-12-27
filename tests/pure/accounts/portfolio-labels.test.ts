/** A snapshot part's or contribution row's account name: its own person first,
 *  else the account's owner from its parts. */
import { describe, it, expect } from "vitest";
import { portfolioAccountLabel } from "@/lib/pure/accounts/portfolio-labels";

const ira = {
  accountType: "ira",
  subType: null,
  label: null,
  institution: "Acme Invest",
};
const people = new Map([
  [1, "Alex"],
  [2, "Sam"],
]);
const tracked = (o: {
  ownershipType: string;
  ownerPersonId: number | null;
  partsOwner?: string | null;
}) => ({
  label: null,
  displayName: null,
  accountLabel: "Stored Name IRA (Acme Invest)",
  ...o,
});

describe("portfolioAccountLabel", () => {
  it("names a row's own person, even under a joint account or one named by its parts", () => {
    const joint = tracked({
      ownershipType: "joint",
      ownerPersonId: null,
      partsOwner: "Alex & Sam",
    });
    expect(portfolioAccountLabel(ira, joint, 2, people)).toBe(
      "Sam IRA (Acme Invest)",
    );
  });

  it("names a row with no person under a person's account by that person, not the stored name", () => {
    const own = tracked({ ownershipType: "individual", ownerPersonId: 1 });
    expect(portfolioAccountLabel(ira, own, null, people)).toBe(
      "Alex IRA (Acme Invest)",
    );
  });

  it("names a row with no person under a joint account Joint", () => {
    const joint = tracked({ ownershipType: "joint", ownerPersonId: null });
    expect(portfolioAccountLabel(ira, joint, null, people)).toBe(
      "Joint IRA (Acme Invest)",
    );
  });

  it("names a row with no person by the account's owner from its parts when the caller read it", () => {
    const joint = tracked({
      ownershipType: "joint",
      ownerPersonId: null,
      partsOwner: "Alex & Sam",
    });
    expect(portfolioAccountLabel(ira, joint, null, people)).toBe(
      "Alex & Sam IRA (Acme Invest)",
    );
  });

  it("keeps the stored name when no owner is known, and a set display name always", () => {
    const unknown = tracked({
      ownershipType: "individual",
      ownerPersonId: null,
    });
    expect(portfolioAccountLabel(ira, unknown, null, people)).toBe(
      "Stored Name IRA (Acme Invest)",
    );
    expect(
      portfolioAccountLabel(
        ira,
        { ...unknown, displayName: "Rainy Day" },
        1,
        people,
      ),
    ).toBe("Rainy Day");
  });
});
