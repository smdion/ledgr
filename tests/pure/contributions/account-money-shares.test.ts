import { describe, expect, it } from "vitest";
import {
  accountMoneyShares,
  addMoney,
  hasMoney,
  type PayingRow,
} from "@/lib/pure/contributions/account-money-shares";

/** Person rows are person 1's; a row no card shows is of an ended job of `endedJobOf`, if any. */
const row = (
  contribId: number,
  expectedYtd: number,
  card: PayingRow["card"],
  endedJobOf: number | null = null,
): PayingRow => {
  const ids = { contribId, expectedYtd };
  if (card === "person") return { ...ids, card, personId: 1 };
  if (card === "joint") return { ...ids, card, personId: null };
  return { ...ids, card, personId: endedJobOf };
};
const employee = (contributions: number, rows: PayingRow[]) =>
  [
    ...accountMoneyShares(
      { contributions, employerMatch: 0 },
      rows,
    ).shares.values(),
  ].map((s) => s.contributions);

const money = (contributions: number, employerMatch = 0) => ({
  contributions,
  employerMatch,
});

describe("hasMoney", () => {
  it("is false only at $0 of both, to the cent", () => {
    expect(hasMoney(money(0))).toBe(false);
    expect(hasMoney(money(0.1 + 0.2 - 0.3))).toBe(false);
    expect(hasMoney(money(0, 600))).toBe(true);
    expect(hasMoney(money(-500))).toBe(true);
  });
});

describe("addMoney", () => {
  it("keeps no figures apart from $0", () => {
    expect(addMoney(null, undefined)).toBeNull();
    expect(addMoney(null, money(0))).toEqual(money(0));
    expect(addMoney(money(0), null)).toEqual(money(0));
    expect(addMoney(money(100, 20), money(50, 5))).toEqual(money(150, 25));
  });
});

describe("accountMoneyShares", () => {
  it("shares by expected money, employer money in the same proportion", () => {
    const { shares } = accountMoneyShares(
      { contributions: 900, employerMatch: 300 },
      [row(1, 200, "person"), row(2, 100, "person"), row(3, 0, "joint")],
    );
    expect([...shares]).toEqual([
      [1, { contributions: 600, employerMatch: 200 }],
      [2, { contributions: 300, employerMatch: 100 }],
      [3, { contributions: 0, employerMatch: 0 }],
    ]);
  });

  it("adds up to the account's cents when equal shares don't divide", () => {
    const joint = [1, 2, 3].map((id) => row(id, 0, "joint"));
    expect(employee(1000, joint)).toEqual([333.33, 333.34, 333.33]);
    expect(employee(0.01, joint).reduce((a, b) => a + b, 0)).toBe(0.01);
  });

  it("gives the shares no card shows to the joint rows, equally", () => {
    const rows = [
      row(1, 100, "person"),
      row(2, 200, null),
      row(3, 0, "joint"),
      row(4, 0, "joint"),
    ];
    expect(employee(300, rows)).toEqual([100, 0, 100, 100]);
  });

  it("gives them to the joint row too when no row expects money", () => {
    const rows = [row(1, 0, "person"), row(2, 0, null), row(3, 0, "joint")];
    expect(employee(300, rows)).toEqual([100, 0, 200]);
  });

  it("gives an ended job's share to the person's other rows, by what each expects", () => {
    const rows = [
      row(1, 30, "person"),
      row(2, 10, "person"),
      row(3, 40, null, 1),
    ];
    expect(employee(800, rows)).toEqual([600, 200, 0]);
  });

  it("divides it equally when the person's other rows expect $0", () => {
    const rows = [
      row(1, 0, "person"),
      row(2, 0, "person"),
      row(3, 40, null, 1),
    ];
    expect(employee(800, rows)).toEqual([400, 400, 0]);
  });

  it("gives an ended job's share to the person's other row before the joint row", () => {
    const rows = [row(1, 0, "person"), row(2, 40, null, 1), row(3, 0, "joint")];
    expect(employee(800, rows)).toEqual([800, 0, 0]);
  });

  it("gives it to the joint row when only another person has a row there", () => {
    const rows = [
      row(1, 40, "person"),
      row(2, 40, null, 2),
      row(3, 0, "joint"),
    ];
    expect(employee(800, rows)).toEqual([400, 0, 400]);
  });

  it("says whose card shows each row's own share: its own, its taker's, a line's or none", () => {
    const onCards = (contributions: number, rows: PayingRow[]) =>
      Object.fromEntries(
        accountMoneyShares(money(contributions), rows).onCards,
      );
    const own = row(1, 0, "person");
    expect(onCards(800, [own, row(2, 40, null, 1)])).toEqual({
      1: "person",
      2: "person",
    });
    expect(
      onCards(800, [own, row(2, 40, null, 2), row(3, 0, "joint")]),
    ).toEqual({ 1: "person", 2: "joint", 3: "joint" });
    // No taker: a line of its own on person 2's cards, unless it has no share.
    const other = row(1, 10, "person");
    expect(onCards(800, [own, row(2, 40, null, 2)])).toEqual({
      1: "person",
      2: "person",
    });
    expect(onCards(800, [other, row(2, 0, null, 2)])).toEqual({ 1: "person" });
    expect(onCards(800, [own, row(2, 40, null)])).toEqual({ 1: "person" });
    expect(onCards(0, [own, row(2, 40, null, 1)])).toEqual({});
  });

  it("leaves the share on its own row beside another person's, or for a job that hasn't ended", () => {
    for (const endedJobOf of [2, null])
      expect(
        employee(300, [row(1, 100, "person"), row(2, 200, null, endedJobOf)]),
      ).toEqual([100, 200]);
  });
});
