/** One tracked account's money so far, shared among the contribution rows that pay into it. */
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";
import type { RowCard } from "./row-pay";

export type AccountMoney = { contributions: number; employerMatch: number };

export const NOTHING: AccountMoney = { contributions: 0, employerMatch: 0 };

/** Whether an account has any money in this year; one with none has no figures to share yet. */
export function hasMoney({ contributions, employerMatch }: AccountMoney) {
  return roundToCents(contributions) !== 0 || roundToCents(employerMatch) !== 0;
}

/** Whether any of an account's money so far is recorded, not only the plan's estimate. */
export const hasRecordedMoney = (account: {
  money: AccountMoney;
  estimated: AccountMoney;
}): boolean =>
  hasMoney({
    contributions:
      account.money.contributions - account.estimated.contributions,
    employerMatch:
      account.money.employerMatch - account.estimated.employerMatch,
  });

/** The person's and the employer's money together. */
export const accountTotal = (m: AccountMoney): number =>
  m.contributions + m.employerMatch;

/** Two sums of money added up. */
export function addMoney(a: AccountMoney, b: AccountMoney): AccountMoney {
  return {
    contributions: a.contributions + b.contributions,
    employerMatch: a.employerMatch + b.employerMatch,
  };
}

/** A card that shows money: a person's or a joint one. */
export type ShownCard = NonNullable<RowCard["card"]>;

/** A row paying into the account, and whose card shows it. */
export type PayingRow = RowCard & { contribId: number; expectedYtd: number };

/** The rows that take the share of one no card shows: the other rows of the person whose ended
 *  job pays it when there are any, else the joint ones. */
function takersOf(unshown: PayingRow, rows: readonly PayingRow[]) {
  const own = rows.filter(
    (r) => r.card === "person" && r.personId === unshown.personId,
  );
  return own.length > 0 ? own : rows.filter((r) => r.card === "joint");
}

/** Each row's share by its expected year to date, or equal shares when every row expects $0.
 *  takersOf's rows divide an unshown share the same way; with none, an ended job's row keeps it
 *  (addPastMoneyLines). Shares add up to the account's money to the cent. */
export function accountMoneyShares(
  actual: AccountMoney,
  rows: readonly PayingRow[],
) {
  const shares = new Map<number, AccountMoney>();
  /** Whose card shows each row's own share: its own, its takers' or the ended job's person's. */
  const onCards = new Map<number, ShownCard>();
  // A row with a share has figures, so its $0 is a real $0; an account with no money gives none.
  if (!hasMoney(actual)) return { shares, onCards };
  for (const r of rows) if (r.card !== null) onCards.set(r.contribId, r.card);
  const expectsMoney = rows.some((r) => r.expectedYtd > 0);
  const ownWeight = (r: PayingRow) => (expectsMoney ? r.expectedYtd : 1);
  const weights = new Map(rows.map((r) => [r, ownWeight(r)]));
  for (const unshown of rows.filter((r) => r.card === null)) {
    const takers = takersOf(unshown, rows);
    const card = takers[0]?.card;
    if (!card) {
      // An ended job's share with no taker has its own line on that person's cards.
      if (unshown.personId !== null && ownWeight(unshown) > 0)
        onCards.set(unshown.contribId, "person");
      continue;
    }
    onCards.set(unshown.contribId, card);
    const takersWeight = sumBy(takers, ownWeight);
    for (const r of takers) {
      const part = safeDivide(ownWeight(r), takersWeight, 1 / takers.length);
      weights.set(r, weights.get(r)! + ownWeight(unshown) * part);
    }
    weights.set(unshown, 0);
  }
  const total = sumBy(rows, (r) => weights.get(r)!);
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
  return { shares, onCards };
}
