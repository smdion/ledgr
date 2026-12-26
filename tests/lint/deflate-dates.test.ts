/**
 * A balance put in Today's $ says it closes its year: `deflate(balance, year, "end")`
 * (`yearsToFigure`, lib/pure/simulation/dollars.ts). Left out, the figure reads as a flow, up to a
 * year's inflation too high, and nothing else fails. So every call whose value is named as a
 * balance says "end" or is listed below with its reason. A balance under another name (`val`,
 * `gap`) is not seen here: review finds it.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const SRC = path.resolve(__dirname, "../../src");

/** Balances priced with the flow they are part of, so the sum they sit in holds in both dollar
 *  views: `<file>: <value>`. */
const PRICED_WITH_THEIR_FLOW = [
  // Last year's close over the IRS divisor: it equals the RMD beside it.
  "lib/pure/advice/report/withdrawal-strategy-narrative.ts: p.priorYearEndTradBalance!",
  "lib/pure/advice/report/withdrawal-strategy-narrative.ts: yearRow.priorYearEndTradBalance",
  // Year 0 opens today: the start is the close less the year's own flows.
  "components/retirement-projection/table/column-year.model.ts: balance - splitContribution - splitGrowth + splitWithdrawal",
  // The debug line's balances before the draw, beside that year's draws.
  "components/retirement-projection/table/projection-table-decum-row.tsx: (balance as unknown as Record<string, number>).traditional ?? 0",
  "components/retirement-projection/table/projection-table-decum-row.tsx: (balance as unknown as Record<string, number>).roth ?? 0",
];

const NAMES_A_BALANCE = /balance|\browTotal\(|\bbal\b|\bbVal\b/i;

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

/** Each deflate call's arguments, split at its own commas. */
function deflateCalls(code: string): string[][] {
  return [
    ...code.matchAll(/\b(?:deflate|toDisplay|fmt)\((?!value|v\b|amount:)/g),
  ].map((match) => {
    const args = [""];
    let depth = 0;
    for (let i = match.index + match[0].length; i < code.length; i++) {
      const char = code[i]!;
      if (char === ")" && depth === 0) break;
      if ("([{".includes(char)) depth++;
      if (")]}".includes(char)) depth--;
      if (char === "," && depth === 0) args.push("");
      else args[args.length - 1] += char;
    }
    return args
      .map((arg) => arg.replace(/\s+/g, " ").trim())
      .filter((arg) => arg !== "");
  });
}

/** The value of each call in `code` that deflates a balance to a year
 *  without saying "end". */
function undatedBalances(code: string): string[] {
  return deflateCalls(code)
    .filter(
      ([value, year, at]) =>
        year !== undefined && NAMES_A_BALANCE.test(value!) && at !== '"end"',
    )
    .map(([value]) => value!);
}

describe("a balance in Today's $ is dated at its year's close", () => {
  const undated = sourceFiles(SRC).flatMap((file) =>
    undatedBalances(fs.readFileSync(file, "utf8")).map(
      (value) => `${path.relative(SRC, file)}: ${value}`,
    ),
  );

  it("every balance says it closes its year, but those priced with their flow", () => {
    expect(undated.filter((c) => !PRICED_WITH_THEIR_FLOW.includes(c))).toEqual(
      [],
    );
  });

  it("the list holds only calls that still exist", () => {
    expect(PRICED_WITH_THEIR_FLOW.filter((c) => !undated.includes(c))).toEqual(
      [],
    );
  });

  it("reads a call's arguments over nested calls and lines", () => {
    expect(
      deflateCalls(
        'deflate(\n  Math.max(0, balance),\n  row.year,\n  "end",\n)',
      ),
    ).toEqual([["Math.max(0, balance)", "row.year", '"end"']]);
  });

  it("the flag filter flags a planted balance with no close and passes the rest", () => {
    expect(undatedBalances("deflate(endBalance, row.year)")).toEqual([
      "endBalance",
    ]);
    expect(undatedBalances('toDisplay(bal, year, "start")')).toEqual(["bal"]);
    expect(undatedBalances('deflate(endBalance, row.year, "end")')).toEqual([]);
    expect(undatedBalances("deflate(spending, row.year)")).toEqual([]);
    expect(undatedBalances("deflate(endBalance)")).toEqual([]);
  });
});
