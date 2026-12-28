/** The merchant spending reading: spending at one merchant per calendar year, from the budget app. */
import { z } from "zod/v4";
import {
  BEFORE_HISTORY_SAYS,
  SYNCED_YEARS,
  olderFailedSays,
} from "@/lib/config/display-labels/merchant-spending";
import {
  MERCHANT_LOOKBACK_YEARS,
  MERCHANT_SEARCH_MAX,
  merchantSearchable,
  type MerchantSpendingReading,
} from "@/lib/pure/budget/merchant-spend";
import type { Missing } from "@/lib/pure/readings/reading-state";
import { defineReading } from "@/server/readings/define";
import {
  inDollarYear,
  type Answer,
  type EnvelopeParts,
  type FigureBuilder,
} from "@/server/readings/envelope";
import { ledgr, type LedgrText } from "@/server/readings/ledgr-text";
import { MERCHANT_MEANINGS as M } from "@/server/readings/meanings/merchant-spending";

const SHOWN_ON = { page: "Expenses", card: "Spending at a Merchant" };

const SPECS = {
  year: { meaning: M.year, basis: "budget" },
  spent: { meaning: M.spent, basis: "budget" },
  count: { meaning: M.count, basis: "budget" },
} as const;
type F = FigureBuilder<keyof typeof SPECS>;

const INTEGRATIONS = {
  page: ledgr("Settings"),
  card: ledgr("Integrations"),
};

/** What the search can't give: no budget app, one not synced, earlier years the app didn't
 *  return, and each year before the app's history (missing, never $0). */
function missingOf(r: MerchantSpendingReading): Missing<LedgrText>[] {
  const app = r.service;
  const label = ledgr("Budget app");
  if (r.verdict.kind === "noBudgetApp" || r.verdict.kind === "notSynced")
    return [
      {
        key: "budgetApp",
        label,
        status:
          r.verdict.kind === "noBudgetApp" ? "notConnected" : "unavailable",
        says: ledgr(r.sentence),
        enterOn: INTEGRATIONS,
      },
    ];
  const before = r.years.filter((y) => y.spent === null);
  return [
    ...(r.olderFailed && app
      ? [
          {
            key: "earlierYears",
            label: ledgr("Earlier years"),
            status: "unavailable" as const,
            says: ledgr(olderFailedSays(r.olderFailed, app)),
            enterOn: INTEGRATIONS,
          },
        ]
      : []),
    ...(before.length
      ? [
          {
            key: "yearsBeforeHistory",
            label: ledgr(`Years before the budget app's history`),
            status: "unavailable" as const,
            says: ledgr(BEFORE_HISTORY_SAYS),
            enterOn: INTEGRATIONS,
          },
        ]
      : []),
  ];
}

/** One answer per calendar year, newest first: its year, then spent and count, or why not. */
function yearAnswers(r: MerchantSpendingReading, f: F): Answer[] {
  return r.years.map((y, i) => {
    const year = f.text("year", ledgr(String(y.year)));
    if (y.spent === null || y.count === null)
      return {
        basis: "budget",
        leads: i === 0,
        verdict: ledgr(BEFORE_HISTORY_SAYS),
        figures: [year],
      };
    return {
      basis: "budget",
      leads: i === 0,
      figures: [
        year,
        // A year the search stopped part way through is still running.
        f.moneyIn(
          "spent",
          y.spent,
          y.year,
          inDollarYear(
            r.through?.startsWith(String(y.year)) &&
              !r.through.endsWith("-12-31")
              ? `in ${y.year} so far`
              : `in ${y.year}`,
          ),
        ),
        f.count("count", y.count),
      ],
    };
  });
}

function merchantSpendingParts(
  r: MerchantSpendingReading,
  f: F,
): EnvelopeParts {
  return {
    asOf: null,
    // The sentence quotes no search, payee or amount: it is Ledgr's own.
    pageSays: { template: ledgr(r.sentence), figures: [] },
    ...(r.service && {
      scope: ledgr(
        "Spending at the merchant searched, in the budget app's transactions, counted as the Expenses page counts spending: transfers and income left out, refunds netted.",
      ),
    }),
    answers: yearAnswers(r, f),
    missing: missingOf(r),
    leavesOut: [
      ledgr(
        "Every transaction, payee name, memo and account: only totals and counts per year are sent.",
      ),
    ],
  };
}

export const merchantSpending = defineReading({
  key: "merchantSpending",
  procedure: "projection.readings.getMerchantSpending",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "merchant_spending",
    answers: `Call this for how much the household spent at one merchant (a store, restaurant or other payee) and in how many transactions, per calendar year, from its budget app (YNAB or Actual Budget). It searches ${SYNCED_YEARS}, which Ledgr has synced, and reads earlier years from the budget app only when the question asks for them. It sends totals and counts only, never a transaction, payee name, memo or account.`,
    notFor:
      "It doesn't answer spending by category or month: the Expenses page does.",
    input: z.strictObject({
      merchant: z
        .string()
        .min(2)
        .max(MERCHANT_SEARCH_MAX)
        .refine(merchantSearchable, {
          message:
            "Give at least two letters or digits of the merchant's name.",
        })
        .describe(
          "The merchant as the person named it. Ledgr finds it inside payee names, ignoring case, spaces and punctuation.",
        ),
      fromYear: z
        .int()
        .min(1900)
        .max(9999)
        .optional()
        .describe(
          `Leave out to search ${SYNCED_YEARS}. Give the earliest calendar year only when the question asks about earlier years: Ledgr then reads them from the budget app for this answer, at most ${MERCHANT_LOOKBACK_YEARS} years back. A year before the app's history comes back missing, not $0.`,
        ),
    }),
    args: ({ merchant, fromYear }) => ({ search: merchant, fromYear }),
  },
  // No Simulation figure here, so no run's age is counted from the instant.
  read: () => ({ now: new Date(0) }),
  envelope: merchantSpendingParts,
});
