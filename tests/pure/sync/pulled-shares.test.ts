import { describe, expect, it } from "vitest";
import { pulledShares, unclearPulls } from "@/lib/pure/sync/pulled-shares";

const part = (id: number, ownerPersonId: number | null, balance: number) => ({
  localId: `performance:${id}`,
  label: `Account ${id}`,
  ownerPersonId,
  balance,
});
const link = (
  id: number,
  ownerPersonId: number | null,
  remoteAccountId: string,
  syncDirection: "pull" | "push" | "both" = "pull",
) => ({
  localId: `performance:${id}`,
  localName: `Account ${id}`,
  performanceAccountId: id,
  ownerPersonId,
  remoteAccountId,
  syncDirection,
});

describe("pulledShares", () => {
  const alex = part(1, 1, 30_000);
  const sam = part(1, 2, 20_000);
  const own = part(2, 1, 50_000);
  const parts = [alex, sam, own];
  const shares = (
    links: ReturnType<typeof link>[],
    balances: Record<string, number>,
    held = parts,
  ) => {
    const byPart = pulledShares(links, held, new Map(Object.entries(balances)));
    return held.map((p) => byPart.get(p));
  };

  it("one part takes its budget account's whole balance", () => {
    expect(shares([link(1, 2, "a")], { a: 21_000 })).toEqual([
      undefined,
      21_000,
      undefined,
    ]);
  });

  it("the parts on one budget account share its balance, in proportion", () => {
    expect(
      shares([link(1, 1, "a"), link(1, 2, "a"), link(2, 1, "a")], {
        a: 50_000,
      }),
    ).toEqual([15_000, 10_000, 25_000]);
  });

  it("a part that only pushes to a budget account another part pulls from takes its share", () => {
    expect(
      shares([link(1, 1, "a"), link(1, 2, "a", "push")], { a: 40_000 }),
    ).toEqual([24_000, 16_000, undefined]);
  });

  it("a part two budget accounts pull into takes neither, nor do the parts beside it", () => {
    expect(
      shares(
        [link(1, 1, "a"), link(1, 1, "b"), link(1, 2, "b"), link(2, 1, "c")],
        { a: 31_000, b: 52_000, c: 60_000 },
      ),
    ).toEqual([undefined, undefined, 60_000]);
  });

  it("a second budget account with no known balance still makes the part unclear", () => {
    expect(shares([link(1, 1, "a"), link(1, 1, "b")], { a: 31_000 })).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("a link whose owner has no part gives nothing while another part is linked nowhere", () => {
    // Owner 9 has no part; Sam's is linked nowhere, so the $50,000 can hold it.
    const links = [link(1, 1, "a"), link(1, 9, "a")];
    expect(shares(links, { a: 50_000 })).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    // With Sam's part linked there too, owner 9's link is only a leftover.
    expect(shares([...links, link(1, 2, "a")], { a: 40_000 })).toEqual([
      24_000,
      16_000,
      undefined,
    ]);
  });

  it("a budget account the part only pushes to doesn't make its pull unclear", () => {
    expect(
      shares([link(1, 1, "a"), link(1, 1, "b", "push")], {
        a: 31_000,
        b: 9_000,
      }),
    ).toEqual([31_000, undefined, undefined]);
  });

  it("takes nothing when no link pulls, or the balance isn't known", () => {
    expect(shares([link(1, 1, "a", "push")], { a: 5 })).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    expect(shares([link(1, 1, "a")], {})).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("parts that hold nothing have no proportion to share by; one alone takes it all", () => {
    const empty = [part(1, 1, 0), part(1, 2, 0)];
    expect(
      shares([link(1, 1, "a"), link(1, 2, "a")], { a: 5_000 }, empty),
    ).toEqual([undefined, undefined]);
    expect(shares([link(1, 1, "a")], { a: 5_000 }, empty)).toEqual([
      5_000,
      undefined,
    ]);
  });
});

describe("unclearPulls", () => {
  const parts = [part(1, 1, 30_000), part(1, 2, 20_000)];

  it("names a pull link that leaves it unclear whose money it is", () => {
    // One account under two budget accounts, saved without the part's owner.
    const links = ["a", "b"].map((remoteAccountId) => ({
      localName: "Account 1",
      performanceAccountId: 1,
      remoteAccountId,
      syncDirection: "pull" as const,
    }));
    expect(unclearPulls(links, parts)).toEqual(["Account 1"]);
  });

  it("names nothing for clear links, or for links that only push", () => {
    expect(unclearPulls([link(1, 1, "a")], parts)).toEqual([]);
    expect(
      unclearPulls([link(1, 1, "a", "push"), link(1, 1, "b", "push")], parts),
    ).toEqual([]);
  });
});
