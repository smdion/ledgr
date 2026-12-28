/** Two years' pay side by side: the household's take-home estimate, and each person's salary and
 *  bonus. */
import { YEAR_COMPARE_PAY_ROWS as ROWS } from "@/lib/config/display-labels/year-compare-pay";
import {
  compareMoney,
  type CompareRow,
} from "@/lib/pure/net-worth/year-compare";

type Both<T> = Record<"earlier" | "later", T | null>;
type TakeHome = {
  regular: number;
  bonus: number;
  leftOut: readonly unknown[];
};
type PersonPay = { salary: number; bonus: number };

/** A year whose estimate leaves someone's pay out is never compared: the gap would read as a
 *  raise or a cut. */
export function takeHomeRow({
  earlier,
  later,
}: Both<TakeHome>): CompareRow<"takeHome"> {
  const total = (year: TakeHome | null) => year && year.regular + year.bonus;
  const row = compareMoney("takeHome", ROWS.takeHome, {
    earlier: total(earlier),
    later: total(later),
  });
  const whole = [earlier, later].every((y) => !y || y.leftOut.length === 0);
  return whole ? row : { ...row, change: null, changePercent: null };
}

/** The bonus shows when either year has one. */
export function personPayRows({
  earlier,
  later,
}: Both<PersonPay>): CompareRow[] {
  const row = (name: keyof PersonPay) =>
    compareMoney(name, ROWS[name], {
      earlier: earlier && earlier[name],
      later: later && later[name],
    });
  const bonus = row("bonus");
  return [row("salary"), ...(bonus.earlier || bonus.later ? [bonus] : [])];
}
