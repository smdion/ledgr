/** Every figure the chat sends goes with its meaning, so the model never
 *  guesses one from a field name. tests/server/tools/figure-meanings.test.ts
 *  fails a number or a yes/no a tool sends without one. */

/** What a figure is, in the words the household reads. */
export type Meaning = {
  /** The figure's name on screen. */
  label: string;
  /** What it is: its scope, its dollars, what it leaves out. */
  means: string;
  /** The docs/GLOSSARY.md term that defines it, when one does. */
  glossary?: string;
  /** Its docs/CALCULATIONS.md row. */
  calculation?: string;
};

/** A figure with its meaning beside it. */
export const figure = <V>(value: V, meaning: Meaning) => ({
  value,
  ...meaning,
});

/** Rows with one legend for their columns, not a meaning per row. */
export const table = <R extends object>(
  legend: Partial<Record<keyof R & string, Meaning>>,
  rows: R[],
) => ({ legend, rows });

/** A plan the page can't run yet, and what it needs (a code, or none known). */
export function notReady(why: string | null | undefined) {
  return { ready: false as const, why: why ?? "not_set_up" };
}

/** How every tool sends a rate. */
export const RATES = "Rates are fractions: 0.035 is 3.5%.";

/** What the Projection's and Paycheck's tax leaves out. */
export const STATE_TAX_LEFT_OUT =
  "State and local income tax: Ledgr models federal tax only, so a household in a state with income tax pays more than these figures show.";
