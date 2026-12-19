/** The built-in mixes as the shipped presets file holds them, checked whole before anything reads
 *  them. The shipped asset class names are the only ones a mix can name. */
import type { BuiltInMix } from "../../config/published-mix";

/** How far a split's shares may sum from 100%. */
const SUM_TOLERANCE = 1e-6;

const isShare = (v: unknown) => typeof v === "number" && v >= 0 && v <= 1;

const isText = (v: unknown) => typeof v === "string" && v !== "";

/** Why a mix's line can't be read, or null: no points, points out of order, or a share of stocks
 *  and TIPS outside 0% to 100%. */
function lineFault({ clock, points }: BuiltInMix["path"]): string | null {
  const clocks: readonly string[] = ["yearsToRetirement", "age"];
  if (!clocks.includes(clock)) return "counts by an unknown clock";
  if (points.length === 0) return "has no points";
  if (points.some((p, i) => i > 0 && !(p.at > points[i - 1]!.at)))
    return "has points out of order";
  return points.some(
    (p) =>
      !Number.isFinite(p.at) ||
      !isShare(p.stocks) ||
      !isShare(p.tips) ||
      !isShare(p.stocks + p.tips),
  )
    ? "has a point outside 0% to 100%"
    : null;
}

/** Calls `fail` unless every preset has one mix: a source, a line, classes the file holds, splits
 *  at 100%, and a limit that is another built-in with no limit of its own. */
export function checkBuiltInMixes(
  mixes: readonly BuiltInMix[],
  presets: ReadonlySet<string>,
  classes: ReadonlySet<string>,
  fail: (why: string) => void,
): void {
  for (const key of presets)
    if (mixes.filter((m) => m.preset === key).length !== 1)
      fail(`${key} has no built-in mix, or more than one`);
  for (const { preset, shortName, source, path } of mixes) {
    if (!presets.has(preset)) fail(`unknown preset ${preset}`);
    const { publisher, product, document, date } = source;
    if (![shortName, publisher, product, document, date].every(isText))
      fail(`${preset}'s source is incomplete`);
    const fault = lineFault(path);
    if (fault) fail(`${preset}'s mix ${fault}`);
    for (const split of [path.stockSplit, path.bondSplit]) {
      const sum = Object.values(split).reduce((s, v) => s + v, 0);
      if (!(Math.abs(sum - 1) <= SUM_TOLERANCE))
        fail(`${preset}'s split sums to ${sum}, not 1`);
    }
    for (const name of [
      ...Object.keys(path.stockSplit),
      ...Object.keys(path.bondSplit),
      path.tipsClass,
    ])
      if (!classes.has(name)) fail(`unknown asset class ${name}`);
    if (path.atMost === undefined) continue;
    const limit = mixes.find((m) => m.preset === path.atMost);
    if (!limit || limit.path.atMost !== undefined)
      fail(`${preset}'s limit ${path.atMost} is not a built-in of its own`);
  }
}
