/** The chat's merchant spending tool, over the merchant spending reading. It sends
 *  totals and counts only: no transaction, payee name, memo or account leaves Ledgr. */
import { z } from "zod/v4";
import { BUDGET_SERVICES } from "@/lib/config/budget-apps";
import { SYNCED_YEARS } from "@/lib/config/display-labels/merchant-spending";
import {
  MERCHANT_LOOKBACK_YEARS,
  MERCHANT_SEARCH_MAX,
  merchantSearchable,
} from "@/lib/pure/budget/merchant-spend";
import { figure, table, type Meaning } from "./figures";
import { defineTool } from "./registry";

const YEAR_LEGEND: Record<"year" | "spent" | "count" | "source", Meaning> = {
  year: { label: "Year", means: "The calendar year." },
  spent: {
    label: "Spent",
    means:
      "Dollars spent at the merchant that year as the budget app recorded them: purchases less refunds, so money out is positive. Spending counts as on the Expenses page: transfers and income categories are left out.",
    calculation: "HH-29",
  },
  count: {
    label: "Transactions",
    means:
      "How many of the budget app's transactions at the merchant counted as spending that year, refunds included.",
  },
  source: {
    label: "Source",
    means:
      "cached: from Ledgr's last sync. fetched: read from the budget app for this answer and not kept.",
  },
};

const M = {
  from: {
    label: "Searched from",
    means: "The first day the search looked at.",
  },
  through: {
    label: "Searched through",
    means:
      "The last day the search looked at: the day of Ledgr's last sync with the budget app.",
  },
  olderFailed: {
    label: "Earlier years not searched",
    means:
      "Set when earlier years were asked for and the budget app couldn't give them, so only the synced years were searched: failed (the app gave no usable answer), reconnect (its connection needs renewing in Settings → Integrations) or rateLimited (try later).",
  },
} satisfies Record<string, Meaning>;

export const merchantSpending = defineTool({
  name: "merchant_spending",
  description:
    "Call this for how much the household spent at one merchant (a store, restaurant or other payee) and in how many transactions, per calendar year, from its budget app (YNAB or Actual Budget). Lead with `pageSays`, and say how far back it looked (`from` to `through`). It sends totals and counts only, never a transaction, payee name, memo or account. The Expenses page has the same search.",
  input: z.strictObject({
    merchant: z
      .string()
      .min(2)
      .max(MERCHANT_SEARCH_MAX)
      .refine(merchantSearchable, {
        message: "Give at least two letters or digits of the merchant's name.",
      })
      .describe(
        "The merchant as the person named it. Ledgr finds it inside payee names, ignoring case, spaces and punctuation.",
      ),
    fromYear: z
      .int()
      .optional()
      .describe(
        `Leave out to search ${SYNCED_YEARS}, which Ledgr has synced. Give the earliest calendar year only when the question asks about earlier years: Ledgr then reads them from the budget app for this answer, at most ${MERCHANT_LOOKBACK_YEARS} years back.`,
      ),
  }),
  procedure: "projection.readings.getMerchantSpending",
  args: ({ merchant, fromYear }) => ({ search: merchant, fromYear }),
  shape: (reading) => {
    const frame = {
      pageSays: reading.sentence,
      leads: reading.leads,
      verdict: reading.verdict.kind,
    };
    if (reading.leads === "none") return { ready: false as const, ...frame };
    return {
      ready: true as const,
      ...frame,
      app: reading.service && BUDGET_SERVICES[reading.service].label,
      from: figure(reading.from, M.from),
      through: figure(reading.through, M.through),
      olderFailed: figure(reading.olderFailed, M.olderFailed),
      years: table(
        YEAR_LEGEND,
        reading.years.map(({ year, spent, count, source }) => ({
          year,
          spent,
          count,
          source,
        })),
      ),
    };
  },
});
