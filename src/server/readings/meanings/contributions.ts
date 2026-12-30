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
  soFarEmployee: {
    label: "Money in so far this year",
    means:
      "The person's own money that has gone into this account this year: what Performance has recorded and the bank feed has seen since, then what the plan puts in after the last known day through today. The employer's money isn't in it.",
    calculation: "HH-18",
  },
  soFarEmployer: {
    label: "Employer money in so far this year",
    means:
      "The employer's money that has gone into this account this year, counted the same way.",
    calculation: "HH-18",
  },
  soFarKnown: {
    label: "What is known of the money in so far",
    means:
      '"Not recorded": nothing says how much has gone in, so it is not known, and not $0. "estimated": part of the amount is the plan since the last recorded day. "part not recorded": a contribution with no record is left out of the amount.',
    calculation: "HH-18",
  },
  yearLimit: {
    label: "IRS limit this year",
    means:
      "The most this person can put into all their accounts of the named type or types together this tax year, any catch-up for their age included. A 401(k) and a 403(b) share one limit.",
    calculation: "LIM-01",
  },
  roomAfterPlan: {
    label: "Room left after what is planned",
    means:
      "What the person could still add this year on top of their plan: the IRS limit, less the money in so far, less the money planned for the rest of the year. Money from a job that ended this year counts. $0 with contributions still planned means the plan fills the limit. Two spouses under one family HSA limit share one room: never add theirs together.",
    calculation: "LIM-06",
  },
  roomToday: {
    label: "Room left today",
    means:
      "The IRS limit less the money in so far, before the money still planned this year: the plan can use part of it or all of it. Not sent while the person's own money on this limit is not recorded: the room today is not known then. Where an amount is marked part not recorded, the real room can be less. Two spouses under one family HSA limit share this room: never add theirs together, and if either's HSA money is not recorded, the real room can be less.",
    calculation: "LIM-06",
  },
  overLimitBy: {
    label: "Set over the IRS limit by",
    means:
      "How much more the contributions are set to put in this year than the IRS limit allows. The planned amounts are held to the limit.",
    calculation: "LIM-06",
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
