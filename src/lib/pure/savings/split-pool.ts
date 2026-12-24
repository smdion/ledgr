import { roundToCents, sumBy } from "@/lib/utils/math";

/** The pool shared over the funds: in proportion to their amounts, or evenly when none has
 *  one. The last fund takes the cents that rounding leaves, so the funds add up to the pool. */
export function splitPool<Fund extends { amount: number }>(
  funds: readonly Fund[],
  pool: number,
): Fund[] {
  const last = funds.length - 1;
  const total = sumBy(funds, (f) => f.amount);
  if (total === 0) {
    const even = roundToCents(pool / funds.length);
    return funds.map((f, i) => ({
      ...f,
      amount: i === last ? pool - even * last : even,
    }));
  }
  const shared = funds.map((f) => ({
    ...f,
    amount: roundToCents((f.amount / total) * pool),
  }));
  const left = roundToCents(pool - sumBy(shared, (f) => f.amount));
  return shared.map((f, i) =>
    i === last ? { ...f, amount: f.amount + left } : f,
  );
}
