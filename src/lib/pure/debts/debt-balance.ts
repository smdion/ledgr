import { toNumber } from "@/lib/utils/numbers";

/** A debt's two stored balances: entered, and pulled from a budget account. */
type DebtBalances = {
  balance: string;
  balanceAsOf: string;
  apiBalance: string | null;
  apiBalanceDate: string | null;
};

/** A debt's balance now: the pulled one while a budget account feeds it,
 *  else the one entered — with the day it's from. */
export function debtBalance(d: DebtBalances): {
  balance: number;
  asOf: string;
  pulled: boolean;
} {
  return d.apiBalance != null
    ? {
        balance: toNumber(d.apiBalance),
        asOf: d.apiBalanceDate ?? d.balanceAsOf,
        pulled: true,
      }
    : { balance: toNumber(d.balance), asOf: d.balanceAsOf, pulled: false };
}

/** Has the debt's own paid-off date not come by `asOfDate` (YYYY-MM-DD)? For a reader that can't
 *  go by today's balance: a past day, or a debt waiting for a pull to give it one. */
export function unpaidByDate(
  { paidOffDate }: { paidOffDate: string | null },
  asOfDate: string,
): boolean {
  return paidOffDate == null || paidOffDate > asOfDate;
}

/** Is a debt still owed on `asOfDate` (YYYY-MM-DD)? Paid off by its date, or once its balance
 *  is $0, entered or pulled. */
export function isOpenDebt(
  d: DebtBalances & { paidOffDate: string | null },
  asOfDate: string,
): boolean {
  return debtBalance(d).balance > 0 && unpaidByDate(d, asOfDate);
}
