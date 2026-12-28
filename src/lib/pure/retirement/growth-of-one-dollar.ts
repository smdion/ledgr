/** What $1 invested now grows to in `years` years at `annualReturn`, compounded yearly, in future
 *  dollars. No years left (or fewer): still $1. */
export function growthOfOneDollar(annualReturn: number, years: number): number {
  return Math.pow(1 + annualReturn, Math.max(0, years));
}
