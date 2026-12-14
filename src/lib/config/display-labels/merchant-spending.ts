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

/** The words for why earlier years weren't searched, for a surface that shows them apart from
 *  the search's sentence. */
export const olderFailedSays = (
  failure: OlderFailure,
  service: BudgetApiService,
) => OLDER_FAILED[failure](BUDGET_SERVICES[service].label);

/** What a year before the budget app's first transaction reads: no data, never $0. */
export const BEFORE_HISTORY = "Before the app's history";
/** The same, as the chat is told it. */
export const BEFORE_HISTORY_SAYS =
  "Before the budget app's history: it has no transactions that year, so nothing was searched.";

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
    /** The app's first transaction day; null when it holds none in the years read. */
    historyFrom: string | null;
    /** Some year searched lies before that day. */
    missingYears: boolean;
  }) => {
    const app = BUDGET_SERVICES[p.service].label;
    const head = p.count
      ? `Found ${p.count} transaction${p.count === 1 ? "" : "s"} at the merchant searched`
      : p.historyFrom === null
        ? "Nothing to search for the merchant"
        : "No spending at the merchant searched";
    const failed = p.olderFailed ? ` ${OLDER_FAILED[p.olderFailed](app)}` : "";
    const history = !p.missingYears
      ? ""
      : p.historyFrom
        ? ` ${app}'s history starts ${p.historyFrom}: earlier years have no data, not $0.`
        : ` ${app} holds no transactions in these years: they have no data, not $0.`;
    return `${head}, in ${app} from ${p.from} through ${p.through}.${failed}${history}`;
  },
} as const;
