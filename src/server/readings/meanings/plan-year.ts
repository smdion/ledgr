/** What the figures a plan year adds to any reading mean: the plan's own year and each
 *  person's age, as the pages write them beside a year. */
import type { Meaning } from "@/server/tools/figures";

export const PLAN_YEAR_MEANINGS = {
  asOf: {
    label: "This year",
    means:
      "The plan's first year, which this reading counts as today, with every person's age that year.",
  },
  age: {
    label: "Age that year",
    means:
      "This person's age in the plan year its row names, as the pages write it beside that year.",
  },
} satisfies Record<string, Meaning>;
