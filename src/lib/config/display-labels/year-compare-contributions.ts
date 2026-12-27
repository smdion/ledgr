// Compare Years' Contributions card: its row names and the lines under its table.

export const YEAR_COMPARE_CONTRIBUTION_ROWS = {
  ownMoney: "You added",
  employerMoney: "Employer added",
  irsLimit: "IRS limit",
  roomLeft: "Room left",
} as const;

export const contributionLimitTitle = (person: string, types: string) =>
  `${person}: ${types} limit`;

/** How the two rows relate to the Investments card. */
export const CONTRIBUTIONS_SAY =
  "You added and Employer added make up Money in, under Investments. An account is listed here when its employer added money.";

/** A year whose rows have no employer money, beside one whose rows do. */
export const NO_SPLIT_SAYS =
  "An employer amount of zero can mean that only the total was recorded.";

export const STOCK_PLAN_SAYS =
  "For an employee stock plan, Employer added is the discount on the shares.";

export const estimatedSays = (years: string) =>
  `Some of the amounts for ${years} are marked as estimates on Performance.`;

/** What the room is measured from. */
export const LIMITS_SAY =
  "Room left is the IRS limit for the person's age, less what they added to all their accounts of that kind. Money counts in the year it went in, so IRA money added early in a year for the year before counts in the later one. A low or a high income can lower an IRA limit.";

export const roomStillOpen = (year: number) =>
  `${year}'s room left is on the Contributions page.`;

/** Why a person's room for a year is missing, or is zero with more added than the limit. */
export const ROOM_ISSUES = {
  noOwner: (title: string, year: number) =>
    `${title}, ${year}: the room isn't known, because an account of that kind has no owner recorded.`,
  apart: (title: string, year: number) =>
    `${title}, ${year}: the room isn't known, because Performance's yearly total differs from its accounts.`,
  employerOverTotal: (title: string, year: number) =>
    `${title}, ${year}: the room isn't known, because an account's employer money is more than its total.`,
  over: (title: string, year: number) =>
    `${title}, ${year}: more was recorded than the limit. It can include after-tax or rolled-over money, which has no part in this limit.`,
} as const;
