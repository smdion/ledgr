// The Year-over-Year Comparison's periods and the reading's sentence. The sentence quotes no
// category name or amount, so the chat sends it as it stands.

import { BUDGET_SERVICES, type BudgetApiService } from "../budget-apps";

/** The comparison's periods, in the card's button order. */
export const COMPARISON_PERIODS = ["month", "quarter", "ytd"] as const;
export type ComparisonPeriod = (typeof COMPARISON_PERIODS)[number];

/** The period buttons' names. */
export const COMPARISON_PERIOD_BUTTON: Record<ComparisonPeriod, string> = {
  month: "Month",
  quarter: "Quarter",
  ytd: "YTD",
};

type Named = {
  period: ComparisonPeriod;
  year: number;
  month: number;
  quarter: number;
};
type Ranges = {
  current: { start: string; end: string };
  prior: { start: string; end: string };
};

/** The period this year, as the card's heading names it ("03/2026", "Q1 2026", "YTD 2026"). */
export function comparisonPeriodLabel(p: Named) {
  if (p.period === "month")
    return `${String(p.month).padStart(2, "0")}/${p.year}`;
  return p.period === "quarter" ? `Q${p.quarter} ${p.year}` : `YTD ${p.year}`;
}

const appOf = (service: BudgetApiService) => BUDGET_SERVICES[service].label;

export const EXPENSES_COMPARISON_SENTENCES = {
  noBudgetApp:
    "No budget app (YNAB or Actual Budget) is connected, so Ledgr has no spending to compare. Connect one in Settings → Integrations.",
  notSynced: (service: BudgetApiService) =>
    `${appOf(service)} hasn't synced yet, so Ledgr has no spending to compare. Sync it in Settings → Integrations.`,
  /** The synced days miss the start of this period or of the year before's. */
  notCovered: (p: {
    service: BudgetApiService;
    periods: Named;
    from: string;
    through: string;
  }) =>
    `${appOf(p.service)}'s synced transactions run from ${p.from} through ${p.through}. That doesn't cover ${comparisonPeriodLabel(p.periods)} and the same days a year before, so there is nothing to compare yet. Sync it in Settings → Integrations.`,
  /** Both periods read, with the sync day when this period runs past it. */
  compared: (p: {
    service: BudgetApiService;
    periods: Named & Ranges;
    through: string;
    spent: boolean;
  }) => {
    const { current, prior } = p.periods;
    const synced =
      p.through < current.end ? `, synced through ${p.through}` : "";
    const head = p.spent ? "Spending by category" : "No spending";
    return `${head} in ${appOf(p.service)} for ${comparisonPeriodLabel(p.periods)} (${current.start} through ${current.end}${synced}), against ${prior.start} through ${prior.end}.`;
  },
} as const;
