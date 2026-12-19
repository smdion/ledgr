/** What each figure of the chat's contributions tables means, in the
 *  Contributions page's words. */
import type { Meaning } from "@/server/tools/figures";

const PLANNED =
  "this tax year's planned money (the Contributions page's Projected view)";

/** Each account group's figures as its Contributions card shows them, and each person's totals. */
export const CONTRIBUTION_MEANINGS = {
  contributionsCounted: {
    label: "Contributions counted",
    means:
      "No: the Contributions page counts no contributions for this person. Either they have no current job and no contribution of their own outside payroll, or their current job has no pay in the active Salary Profile. That doesn't mean they save nothing.",
    calculation: "LIM-22",
  },
  employee: {
    label: "Contributions",
    means: `The person's own contributions to this account for ${PLANNED}: the money paid through payroll and outside it together, bonus checks included. Employer match not included.`,
    calculation: "LIM-22",
  },
  throughPayroll: {
    label: "Paid through payroll",
    means: `The part of the contributions taken from paychecks, Roth included, for ${PLANNED}.`,
    calculation: "LIM-22",
  },
  outsidePayroll: {
    label: "Paid outside payroll",
    means: `The part the person pays in themselves, not through a paycheck (an IRA, a brokerage or an HSA funded by hand), for ${PLANNED}.`,
    calculation: "LIM-22",
  },
  fromBonus: {
    label: "From bonus checks",
    means: `The part of the contributions taken from this year's bonus check, for ${PLANNED}.`,
    calculation: "PAY-17",
  },
  employerMatch: {
    label: "Employer match",
    means: `The employer's money into this account for ${PLANNED}.`,
    calculation: "LIM-18",
  },
  totalWithoutMatch: {
    label: "All contributions",
    means: `Every account's contributions together for ${PLANNED}, without the employer match.`,
    glossary: "Savings rate",
    calculation: "LIM-26",
  },
  totalWithMatch: {
    label: "All contributions with match",
    means: `Every account's contributions and employer match together for ${PLANNED}.`,
    glossary: "Savings rate",
    calculation: "LIM-26",
  },
} satisfies Record<string, Meaning>;
