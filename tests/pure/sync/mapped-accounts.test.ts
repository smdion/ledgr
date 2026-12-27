/** A saved budget-app mapping stays its account's when the account's name changes. */
import { describe, expect, it } from "vitest";
import {
  linkedByRemote,
  mappedAccounts,
  mappedName,
  mappingLocalId,
} from "@/lib/utils/mapped-accounts";

const account = (localId: string, label: string, formerLabel?: string) => ({
  localId,
  label,
  formerLabel,
  balance: 100,
});

const labels = (
  mapping: Parameters<typeof mappedAccounts>[0],
  accounts: ReturnType<typeof account>[],
) => mappedAccounts(mapping, accounts).map((a) => a.label);

describe("mappedAccounts", () => {
  const one = account(
    "performance:1",
    "Joint Rollover IRA (Acme)",
    "Joint IRA (Acme)",
  );
  const two = account("performance:2", "Joint New IRA (Acme)");

  it("finds an account by id, whatever name the mapping was saved under", () => {
    for (const localName of [
      "Joint Rollover IRA (Acme)",
      "Joint IRA (Acme)",
      "Joint Old IRA (Acme)",
      // Another account's name today: the id still decides.
      "Joint New IRA (Acme)",
    ]) {
      const mapping = { localId: "performance:1", localName };
      expect(labels(mapping, [one, two])).toEqual([one.label]);
      expect(mappedName(mapping, [one, two])).toBe(one.label);
    }
  });

  it("reads the typed id when a mapping has no localId", () => {
    const mapping = { localName: "Joint Old IRA", performanceAccountId: 1 };
    expect(labels(mapping, [one, two])).toEqual([one.label]);
    expect(
      [
        mapping,
        { localName: "Car", assetId: 5 },
        { localName: "Car loan", debtId: 4 },
        { localName: "Home", loanId: 1, loanMapType: "loanBalance" as const },
        { localName: "Home", loanId: 1 },
      ].map(mappingLocalId),
    ).toEqual([
      "performance:1",
      "asset:5",
      "debt:4",
      "mortgage:1:loanBalance",
      undefined,
    ]);
  });

  it.each([
    ["a paid-off debt", "debt:4", "debt:9"],
    ["an inactive loan", "mortgage:1:loanBalance", "mortgage:2:loanBalance"],
  ])(
    "%s's mapping doesn't stand for an open one of the same name",
    (_what, closed, open) => {
      const mapping = { localId: closed, localName: "Car loan" };
      expect(mappedAccounts(mapping, [account(open, "Car loan")])).toEqual([]);
    },
  );

  describe("two owners' parts of one account", () => {
    const alex = account(
      "performance:1",
      "Alex Rollover IRA (Acme)",
      "Alex IRA (Acme)",
    );
    const sam = account(
      "performance:1",
      "Sam Rollover IRA (Acme)",
      "Sam IRA (Acme)",
    );

    it("are told apart by the name now, or the one before the label", () => {
      for (const localName of [sam.label, "Sam IRA (Acme)"])
        expect(
          labels({ localId: "performance:1", localName }, [alex, sam]),
        ).toEqual([sam.label]);
    });

    it("are both mapped, under the saved name, when it fits neither", () => {
      const mapping = {
        localId: "performance:1",
        localName: "Sam Old IRA (Acme)",
      };
      expect(labels(mapping, [alex, sam])).toEqual([alex.label, sam.label]);
      expect(mappedName(mapping, [alex, sam])).toBe("Sam Old IRA (Acme)");
    });

    it("are told apart by the saved owner, whatever the name; an owner with no part has none", () => {
      const parts = [
        { ...alex, ownerPersonId: 1 },
        { ...sam, ownerPersonId: null },
      ];
      const of = (ownerPersonId: number | null) =>
        labels(
          { localId: "performance:1", localName: alex.label, ownerPersonId },
          parts,
        );
      expect([of(1), of(null), of(3)]).toEqual([[alex.label], [sam.label], []]);
    });
  });

  it("linkedByRemote gives each budget account its accounts, each once", () => {
    const link = (id: number, remoteAccountId: string) => ({
      localId: `performance:${id}`,
      localName: "x",
      remoteAccountId,
    });
    const linked = linkedByRemote(
      [link(1, "a"), link(2, "b"), link(1, "a"), link(2, "a"), link(9, "c")],
      [one, two],
    );
    expect(
      [...linked].map(([remote, l]) => [remote, l.mappings.length, l.accounts]),
    ).toEqual([
      ["a", 3, [one, two]],
      ["b", 1, [two]],
      ["c", 1, []],
    ]);
  });

  it("finds nothing for an account no longer held, even under a name another has", () => {
    const mapping = { localId: "performance:9", localName: two.label };
    expect(mappedAccounts(mapping, [one, two])).toEqual([]);
    expect(mappedName(mapping, [one, two])).toBe(two.label);
  });

  it("finds an asset's row of a later year by name, among assets only", () => {
    const asset = account("asset:9", "Car");
    const debt = account("debt:4", "Car");
    const mapping = { localId: "asset:5", localName: "Car" };
    expect(mappedAccounts(mapping, [debt, asset])).toEqual([asset]);
  });

  it("finds by name alone when the mapping has no id", () => {
    expect(mappingLocalId({ localName: "Car" })).toBeUndefined();
    expect(labels({ localName: "Car" }, [account("asset:9", "Car")])).toEqual([
      "Car",
    ]);
  });

  it("keeps the Cash bucket apart from an asset of that name", () => {
    expect(
      mappedAccounts({ localId: "cash", localName: "Cash" }, [
        account("asset:3", "Cash"),
      ]),
    ).toEqual([]);
  });
});
