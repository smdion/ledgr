/** RMD smoothing's ceiling: the highest rate smoothing converts up to, its own saved one, else the
 *  year's Bracket Ceiling. A saved conversion rate is no part of it. The engine
 *  (`resolveDecumulationConfig`) and the Bracket Ceiling tip both read it. */
export function rmdSmoothingCeiling(
  saved: number | null | undefined,
  bracketCeiling: number,
): number {
  return saved ?? bracketCeiling;
}
