/** Every figure the chat sends goes with its meaning, so the model never
 *  guesses one from a field name. tests/server/tools/figure-meanings.test.ts
 *  fails a number or a yes/no a tool sends without one. */

/** What a figure is, in the words the household reads. */
export type Meaning = {
  /** The figure's name on screen. */
  label: string;
  /** What it is: its scope and what it leaves out. Its display writes its dollars. */
  means: string;
  /** The docs/GLOSSARY.md term that defines it, when one does. */
  glossary?: string;
  /** Its docs/CALCULATIONS.md row. */
  calculation?: string;
};

/** How a tool that sends a reading's envelope describes it. */
export const ENVELOPE_GUIDE =
  "Lead with `pageSays.text`, the page's own words, and never state a verdict it doesn't. `answers` lists each answer the reading weighs (fixed returns, the Simulation), the one the page puts first leading; `missing` says what isn't there and where it's entered or run. Each figure carries `display`, written as its cite writes it (the page's string, with its period and dollars), with its `means` and `basis`. A plan year's cite also writes every person's age that year (`ages`). The plan's own year (what today means) and each person's age in every plan year sent are figures too. A reading with Simulation figures sends when its run ran as one more figure.";

/** What the Projection's and Paycheck's tax leaves out. */
export const STATE_TAX_LEFT_OUT =
  "State and local income tax: Ledgr models federal tax only, so a household in a state with income tax pays more than these figures show.";
