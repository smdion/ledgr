// Compare Years' spending card in words, which the chat's reading of it shares. No text quotes a
// category, payee or amount, so the chat sends it as it stands.

import { MONTH_NAMES_SHORT } from "@/lib/utils/format";
import { BUDGET_SERVICES, type BudgetApiService } from "../budget-apps";
import type { OlderFailure } from "./merchant-spending";

/** The card's title. */
export const YEAR_SPENDING_TITLE = "Spending and Budget";

/** Its tables, in the order shown: each one's title, what a row is, and a note above it. */
export const YEAR_SPENDING_TABLES = [
  { rows: "movers", title: "Biggest Movers", head: "Category", note: null },
  { rows: "categories", title: "By Category", head: "Category", note: null },
  { rows: "months", title: "Month by Month", head: "Month", note: null },
  {
    rows: "merchants",
    title: "Top Merchants",
    head: "Merchant",
    note: "The 10 payees with the most spent in either year. Names that differ only in capitals, spaces or punctuation count as one, but one store can still have several rows. A transfer with a category shows under its transfer payee.",
  },
] as const;

/** A year's budgeted and spent table, titled by the year's heading. */
export const YEAR_BUDGET_TABLE = {
  title: (year: string) => `Budgeted and Spent, ${year}`,
  columns: { earlier: "Budgeted", later: "Spent" },
  changes: ["Difference", "Difference %"],
  note: "Budgeted is what was assigned in the budget app in those months, not Ledgr's budget. Money assigned in earlier months isn't in it, so a yearly bill can show more spent than budgeted. A difference above zero is more spent than budgeted. The month in progress counts its whole budget. A category with no budget record, such as a hidden one, is left out of the total.",
} as const;

/** The months of a year that are compared, 1 to 12. */
export type SpendMonths = { from: number; to: number };
/** Why a year has no spending to show. */
export type SpendGap = "beforeHistory" | "notSynced" | OlderFailure;

const appOf = (service: BudgetApiService) => BUDGET_SERVICES[service].label;

const SPEND_GAPS: Record<SpendGap, string> = {
  beforeHistory: "has no transactions for those months",
  notSynced: "hasn't synced since that year began",
  failed: "didn't return that year's transactions",
  reconnect: "needs reconnecting in Settings → Integrations",
  rateLimited: "is limiting requests just now, so try again later",
};

/** ", Jan–Jun"; "" for a whole year. */
const monthsLabel = ({ from, to }: SpendMonths) => {
  if (from === 1 && to === 12) return "";
  const first = MONTH_NAMES_SHORT[from - 1];
  return from === to ? `, ${first}` : `, ${first}–${MONTH_NAMES_SHORT[to - 1]}`;
};

/** A year's heading: "2025", "2026 so far, Jan–Jun", "2019 (no data)". */
export const spendYearLabel = (p: {
  year: number;
  soFar: boolean;
  months: SpendMonths | null;
}) =>
  p.months
    ? `${p.year}${p.soFar ? " so far" : ""}${monthsLabel(p.months)}`
    : `${p.year} (no data)`;

export const YEAR_SPENDING_WORDS = {
  noBudgetApp:
    "No budget app (YNAB or Actual Budget) is connected, so Ledgr has no spending to compare. Connect one in Settings → Integrations.",
  notSynced: (service: BudgetApiService) =>
    `${appOf(service)} hasn't synced yet, so Ledgr has no spending to compare. Sync it in Settings → Integrations.`,
  noYear: (service: BudgetApiService) =>
    `Ledgr has no spending from ${appOf(service)} for either year.`,
  compared: (
    service: BudgetApiService,
    columns: { earlier: string; later: string },
  ) =>
    `Spending in ${appOf(service)}: ${columns.earlier} against ${columns.later}.`,
  /** What counts, how recent it is, and that the app's own record can still change. */
  counted: (service: BudgetApiService, through: string) =>
    `Spending counts as on the Expenses page: purchases less refunds. A transfer with a category, such as one to savings or investments, counts as spending. Both years count the same months. ${appOf(service)} last synced on ${through}, so that month counts only the days up to it. An edit there can change these figures.`,
  startsLate: (service: BudgetApiService, day: string) =>
    `${appOf(service)}'s spending starts on ${day}, so both years count from the month after.`,
  noSpending: (service: BudgetApiService, year: number, gap: SpendGap) =>
    `No spending for ${year}: ${appOf(service)} ${SPEND_GAPS[gap]}.`,
  noBudget: (service: BudgetApiService, year: number) =>
    `No budgeted amounts for ${year}: ${appOf(service)} has no budget for some of the months compared.`,
  budgetFailed: (service: BudgetApiService, why: OlderFailure) =>
    `No budgeted amounts: ${appOf(service)} ${why === "failed" ? "didn't return them" : SPEND_GAPS[why]}.`,
} as const;
