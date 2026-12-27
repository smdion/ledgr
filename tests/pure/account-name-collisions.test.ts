/**
 * Two accounts that differ only by their label never share a name, on the
 * server or where a page builds the name again from a row the server sent.
 */
import { describe, expect, it } from "vitest";
import { performanceAccountRows } from "@/lib/pure/investments/performance-account-rows";
import { portfolioAccountLabel } from "@/lib/pure/accounts/portfolio-labels";
import { accountDisplayName } from "@/lib/utils/account-name";
import { household, perfLookups } from "../helpers/performance-household";

const joint = (label: string, displayName: string | null = null) => ({
  accountType: "brokerage",
  subType: null,
  label,
  displayName,
  institution: "Acme",
  ownershipType: "joint" as const,
  partsOwner: "Joint",
});

/** The names a page builds from the Performance rows of two joint accounts. */
function rowNames(
  first: ReturnType<typeof joint>,
  second: ReturnType<typeof joint>,
): string[] {
  const { accounts } = household();
  const row = accounts[0]!;
  const template = perfLookups.get(row.performanceAccountId!)!;
  const lookups = new Map(
    [first, second].map((a, i) => [i + 1, { ...template, ...a, id: i + 1 }]),
  );
  const { accountRows } = performanceAccountRows(
    [1, 2].map((id) => ({ ...row, id, performanceAccountId: id })),
    lookups,
    [],
    new Map(),
    new Map(),
    new Map(),
  );
  return accountRows.map((r) =>
    accountDisplayName({ ...r, accountType: r.accountType }),
  );
}

describe("two joint accounts of one type and institution", () => {
  it("keep their labels on the Performance rows", () => {
    expect(rowNames(joint("Long Term"), joint("Retirement"))).toEqual([
      "Joint Long Term Brokerage (Acme)",
      "Joint Retirement Brokerage (Acme)",
    ]);
  });

  it("keep their own names on the Performance rows", () => {
    expect(
      rowNames(joint("Long Term", "House fund"), joint("Retirement")),
    ).toEqual(["House fund", "Joint Retirement Brokerage (Acme)"]);
  });

  it("take the tracked account's label when the snapshot row has none", () => {
    const name = (label: string) =>
      portfolioAccountLabel(
        {
          accountType: "brokerage",
          subType: null,
          label: null,
          institution: "Acme Invest",
        },
        { ...joint(label), accountLabel: null },
        null,
        new Map(),
      );
    expect([name("Long Term"), name("Retirement")]).toEqual([
      "Joint Long Term Brokerage (Acme Invest)",
      "Joint Retirement Brokerage (Acme Invest)",
    ]);
  });
});
