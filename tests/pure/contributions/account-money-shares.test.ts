import { describe, expect, it } from "vitest";
import {
  accountMoneyShares,
  type PayingRow,
} from "@/lib/pure/contributions/account-money-shares";

const row = (
  contribId: number,
  expectedYtd: number,
  card: PayingRow["card"],
): PayingRow => ({ contribId, expectedYtd, card });
const employee = (contributions: number, rows: PayingRow[]) =>
  [
    ...accountMoneyShares({ contributions, employerMatch: 0 }, rows).values(),
  ].map((s) => s.contributions);

describe("accountMoneyShares", () => {
  it("shares by expected money, employer money in the same proportion", () => {
    const shares = accountMoneyShares(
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

  it("leaves a person's share as it is with no joint row", () => {
    expect(employee(300, [row(1, 100, "person"), row(2, 200, null)])).toEqual([
      100, 200,
    ]);
  });
});
