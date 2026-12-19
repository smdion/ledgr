import { moneyParent } from "./account-types";

/** Keeps the rows whose stored parent holds the same money as `parentCategory`
 *  (`moneyParent`: a row with no parent is Retirement's). */
export function inMoneyParent(parentCategory: string) {
  return (row: { parentCategory?: string | null }): boolean =>
    moneyParent(row.parentCategory) === moneyParent(parentCategory);
}
