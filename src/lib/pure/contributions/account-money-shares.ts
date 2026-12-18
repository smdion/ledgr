/** One tracked account's money so far, shared among the contribution rows that pay into it. */
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";
import type { RowCard } from "./row-pay";

export type AccountMoney = { contributions: number; employerMatch: number };

/** Whether an account has any money in this year; one with none has no figures to share yet. */
export function hasMoney({ contributions, employerMatch }: AccountMoney) {
  return roundToCents(contributions) !== 0 || roundToCents(employerMatch) !== 0;
}

/** Two sums of money so far added up; null (no figures) only when both are. */
export function addMoney(
  a: AccountMoney | null,
  b: AccountMoney | null | undefined,
): AccountMoney | null {
  if (!a || !b) return a ?? b ?? null;
  return {
    contributions: a.contributions + b.contributions,
    employerMatch: a.employerMatch + b.employerMatch,
  };
}

/** A row paying into the account, and whose card shows it. */
export type PayingRow = RowCard & { contribId: number; expectedYtd: number };

/** The rows that take the share of one no card shows: the joint ones when there are any, else
 *  the other rows of the person whose ended job pays it. */
function takersOf(unshown: PayingRow, rows: readonly PayingRow[]) {
  const joint = rows.filter((r) => r.card === "joint");
  if (joint.length > 0) return joint;
  return rows.filter(
    (r) => r.card === "person" && r.personId === unshown.personId,
  );
}

/** Each row's share by its expected year to date, or equal shares when every row expects $0.
 *  takersOf's rows divide an unshown share the same way; with none, no card shows it. Shares
 *  add up to the account's money to the cent. */
export function accountMoneyShares(
  actual: AccountMoney,
  rows: readonly PayingRow[],
): Map<number, AccountMoney> {
  // A row with a share has figures, so its $0 is a real $0; an account with no money gives none.
  if (!hasMoney(actual)) return new Map();
  const expectsMoney = rows.some((r) => r.expectedYtd > 0);
  const ownWeight = (r: PayingRow) => (expectsMoney ? r.expectedYtd : 1);
  const weights = new Map(rows.map((r) => [r, ownWeight(r)]));
  for (const unshown of rows.filter((r) => r.card === null)) {
    const takers = takersOf(unshown, rows);
    if (takers.length === 0) continue;
    const takersWeight = sumBy(takers, ownWeight);
    for (const r of takers) {
      const part = safeDivide(ownWeight(r), takersWeight, 1 / takers.length);
      weights.set(r, weights.get(r)! + ownWeight(unshown) * part);
    }
    weights.set(unshown, 0);
  }
  const total = sumBy(rows, (r) => weights.get(r)!);
  const shares = new Map<number, AccountMoney>();
  let before = 0;
  for (const row of rows) {
    const after = before + weights.get(row)!;
    // The cents between two running amounts, so no cent is lost or added across the rows.
    const part = (amount: number) =>
      roundToCents(
        roundToCents((amount * after) / total) -
          roundToCents((amount * before) / total),
      );
    shares.set(row.contribId, {
      contributions: part(actual.contributions),
      employerMatch: part(actual.employerMatch),
    });
    before = after;
  }
  return shares;
}
