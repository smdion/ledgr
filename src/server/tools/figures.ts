/** Every figure of a reading goes with its meaning, so the model never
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

/** What the Projection's and Paycheck's tax leaves out. */
export const STATE_TAX_LEFT_OUT =
  "State and local income tax: Ledgr models federal tax only, so a household in a state with income tax pays more than these figures show.";
