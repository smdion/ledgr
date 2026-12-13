/**
 * The counts Help's "How Ledgr checks its figures" page states, read from
 * docs/CALCULATIONS.md, so the page says what the docs hold. gen-chat-docs.ts
 * writes them (pnpm docs:update), and docs:verify fails when they are stale.
 */
import {
  NOT_MODELLED,
  caseCounts,
  independentlyTested,
  registerRows,
  sectionsOf,
} from "./calculations-tested";

export const FIGURE_CHECKS_PATH = "src/lib/generated/figure-checks.json";

type Row = Record<string, string>;

export function figureChecks(doc: string) {
  const rows: Row[] = registerRows(doc).map((row) => row.cells);
  const cell = (row: Row, name: string) => row[name] ?? "";
  const count = (keep: (row: Row) => boolean) => rows.filter(keep).length;
  // A table check is a published table's values, not a hand-worked case.
  const handWorked = (row: Row) => {
    const { passing, expectedFailures } = caseCounts(row);
    return passing + expectedFailures > 0;
  };
  const status = (row: Row, kind: string) =>
    cell(row, "Status").startsWith(kind);
  // A row whose authority is a law or publication, checked or not yet.
  const law = (row: Row) =>
    status(row, "Verified") || status(row, "Unverified");
  const cases = (keep: (row: Row) => boolean) =>
    rows
      .filter(keep)
      .map(caseCounts)
      .reduce(
        (total, row) => ({
          passing: total.passing + row.passing,
          expectedFailures: total.expectedFailures + row.expectedFailures,
        }),
        { passing: 0, expectedFailures: 0 },
      );
  const lawCases = cases(law);
  const ruleCases = cases((row) => !law(row));
  return {
    calculations: rows.length,
    verified: count((row) => status(row, "Verified")),
    unverified: count((row) => status(row, "Unverified")),
    lawHandWorked: count((row) => law(row) && handWorked(row)),
    ruleHandWorked: count((row) => !law(row) && handWorked(row)),
    lawPassingCases: lawCases.passing,
    lawExpectedFailures: lawCases.expectedFailures,
    rulePassingCases: ruleCases.passing,
    ruleExpectedFailures: ruleCases.expectedFailures,
    ownRules: count((row) => status(row, "Owner design")),
    arithmetic: count((row) => status(row, "Arithmetic")),
    // A case that fails today still has an answer from outside Ledgr's code.
    // A table check can pin Ledgr's own output, so it doesn't count.
    ownOutputOnly: count(
      (row) => !independentlyTested(row) && !handWorked(row),
    ),
    notModelled:
      sectionsOf(doc).find((s) => s.title === NOT_MODELLED)?.rows.length ?? 0,
  };
}

export type FigureChecks = ReturnType<typeof figureChecks>;
