// The merchant spending reading's sentence: every surface that shows the reading says it.
// It quotes no search, payee name or amount, so the chat sends it as it stands.

import {
  BUDGET_SERVICES,
  SYNCED_TRANSACTION_YEARS,
  type BudgetApiService,
} from "../budget-apps";

const syncedSpan = (years: number) =>
  years === 1
    ? "this year"
    : years === 2
      ? "this year and last"
      : `this year and the ${years - 1} before it`;

/** The calendar years a sync covers, as the search's default look-back and the chat say it. */
export const SYNCED_YEARS = syncedSpan(SYNCED_TRANSACTION_YEARS);
/** The same words opening an entry ("This year and last"). */
export const SYNCED_YEARS_ENTRY =
  SYNCED_YEARS.charAt(0).toUpperCase() + SYNCED_YEARS.slice(1);

/** Why earlier years asked for weren't searched: a step the household can take, or neither
 *  (`failed`, worded without the app's own error text, which can name a host or account). */
export type OlderFailure = "failed" | "reconnect" | "rateLimited";

const OLDER_FAILED: Record<OlderFailure, (app: string) => string> = {
  failed: (app) =>
    `${app} didn't return earlier years, so they weren't searched.`,
  reconnect: (app) =>
    `${app} needs reconnecting in Settings → Integrations before earlier years can be searched.`,
  rateLimited: (app) =>
    `${app} is limiting requests just now, so earlier years weren't searched; try again later.`,
};

export const MERCHANT_SPENDING_SENTENCES = {
  noBudgetApp:
    "No budget app (YNAB or Actual Budget) is connected, so Ledgr has no transactions to search. Connect one in Settings → Integrations.",
  notSynced: (service: BudgetApiService) =>
    `${BUDGET_SERVICES[service].label} hasn't synced yet, so Ledgr has no transactions to search. Sync it in Settings → Integrations.`,
  /** How many transactions the search found, and how far back it looked. */
  searched: (p: {
    service: BudgetApiService;
    count: number;
    from: string;
    through: string;
    olderFailed: OlderFailure | null;
  }) => {
    const app = BUDGET_SERVICES[p.service].label;
    const head = p.count
      ? `Found ${p.count} transaction${p.count === 1 ? "" : "s"} at the merchant searched`
      : "No spending at the merchant searched";
    const failed = p.olderFailed ? ` ${OLDER_FAILED[p.olderFailed](app)}` : "";
    return `${head}, in ${app} from ${p.from} through ${p.through}.${failed}`;
  },
} as const;
