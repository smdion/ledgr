/** One tracked account's money so far, shared among the contribution rows that pay into it. */
import { roundToCents, sumBy } from "@/lib/utils/math";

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

/** A row paying into the account. `card`: whose card shows it; null when none does (its job
 *  ended, or its person has no current job with pay). */
export type PayingRow = {
  contribId: number;
  expectedYtd: number;
  card: "person" | "joint" | null;
};

/** Each row's share by its expected year to date, or equal shares when every row expects $0.
 *  The joint rows, when there are any, take the shares no card shows, equally. Shares add up
 *  to the account's money to the cent. */
export function accountMoneyShares(
  actual: AccountMoney,
  rows: readonly PayingRow[],
): Map<number, AccountMoney> {
  // A row with a share has figures, so its $0 is a real $0; an account with no money gives none.
  if (!hasMoney(actual)) return new Map();
  const expectsMoney = rows.some((r) => r.expectedYtd > 0);
  const ownWeight = (r: PayingRow) => (expectsMoney ? r.expectedYtd : 1);
  const jointRows = rows.filter((r) => r.card === "joint").length;
  const unshown = sumBy(
    rows.filter((r) => r.card === null),
    ownWeight,
  );
  const weightOf = (r: PayingRow) => {
    if (jointRows === 0 || r.card === "person") return ownWeight(r);
    return r.card === "joint" ? ownWeight(r) + unshown / jointRows : 0;
  };
  const total = sumBy(rows, weightOf);
  const shares = new Map<number, AccountMoney>();
  let before = 0;
  for (const row of rows) {
    const after = before + weightOf(row);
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
