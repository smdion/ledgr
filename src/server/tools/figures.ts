/** Every figure the chat sends goes with its meaning, so the model never
 *  guesses one from a field name. tests/server/tools/figure-meanings.test.ts
 *  fails a number or a yes/no a tool sends without one. */
import type { PlanYear } from "@/lib/utils/plan-year";
import { LABEL_LIMIT, untrusted } from "./privacy";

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

/** A reading's plan year with every person's age; names go out untrusted. */
export const planYearFigure = (when: PlanYear, meaning: Meaning) => ({
  year: figure(when.year, meaning),
  ages: figure(
    when.ages.map(({ person, age }) => ({
      person: untrusted(person, LABEL_LIMIT),
      age,
    })),
    {
      label: "Ages that year",
      means: "Each person's age at the end of that calendar year, by name.",
      calculation: "ENG-04",
    },
  ),
});

/** How a tool that sends a reading's envelope describes it. */
export const ENVELOPE_GUIDE =
  "Lead with `pageSays.text`, the page's own words, and never state a verdict it doesn't. `answers` lists each answer the reading weighs (fixed returns, the Simulation), the one the page puts first leading; `missing` says what isn't there and where it's entered or run. Each figure carries `display`, written as the page writes it, with its `means`, `basis`, `dollars`, every person's age that year in `ages`, and for the Simulation when it `ran`.";

/** Rows with one legend for their columns, not a meaning per row. */
export const table = <R extends object>(
  legend: Partial<Record<keyof R & string, Meaning>>,
  rows: R[],
) => ({ legend, rows });

/** How every tool sends a rate. */
export const RATES = "Rates are fractions: 0.035 is 3.5%.";

/** What the Projection's and Paycheck's tax leaves out. */
export const STATE_TAX_LEFT_OUT =
  "State and local income tax: Ledgr models federal tax only, so a household in a state with income tax pays more than these figures show.";
