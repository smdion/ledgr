/**
 * The merchant_spending tool carries the merchant spending reading's lead, verdict and sentence,
 * and sends totals and counts only: no transaction row, payee name, memo or account name.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { merchantSpending } from "@/server/tools/spending-tool";
import {
  merchantSpendingReadingOf,
  type Searched,
} from "@/lib/pure/budget/merchant-spend";
import type { BudgetTransaction } from "@/lib/budget-api/types";
import { shareable } from "@/server/tools/privacy";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { contractBreaks, shapedBy } from "./contract";

const PRIVATE = [
  "txn-private-1",
  "acct-private-9",
  "Joint Checking Alpha",
  "Corner Cafe Downtown",
  "a note only the household reads",
  "split note kept local",
  "Old Savings Beta",
  "Corner Cafe Uptown",
  "an older note",
];

const ASKED = { merchant: "corner cafe" };

function tx(over: Partial<BudgetTransaction>): BudgetTransaction {
  return {
    id: "txn-private-1",
    accountId: "acct-private-9",
    accountName: "Joint Checking Alpha",
    date: "2026-04-04",
    amount: -18.4,
    payeeName: "Corner Cafe Downtown",
    categoryId: "c-food",
    categoryName: "Dining",
    memo: "a note only the household reads",
    cleared: true,
    approved: true,
    deleted: false,
    ...over,
  };
}

const olderTx = tx({
  date: "2024-02-02",
  accountName: "Old Savings Beta",
  payeeName: "Corner Cafe Uptown",
  memo: "an older note",
});

type Older = Searched["older"];

const searched = (older: Older) =>
  merchantSpendingReadingOf({
    search: "corner cafe",
    service: "actual",
    groups: [
      { name: "Everyday", categories: [{ id: "c-food", name: "Dining" }] },
    ],
    excludedNames: new Set(),
    cached: {
      transactions: [
        tx({}),
        tx({
          date: "2025-08-08",
          subtransactions: [
            {
              categoryId: "c-food",
              categoryName: "Dining",
              amount: -18.4,
              memo: "split note kept local",
            },
          ],
        }),
      ],
      from: "2025-01-01",
      through: "2026-12-10",
    },
    older,
  });

describe("merchant_spending meets the reading contract", () => {
  it("carries a search's lead, verdict and sentence, its figures each with a meaning", async () => {
    const reading = searched({ from: "2024-01-01", transactions: [olderTx] });
    const shaped = await shapedBy(merchantSpending, reading, ASKED);
    expect(contractBreaks(reading, shaped)).toEqual([]);
    expect(shaped).toMatchObject({
      ready: true,
      leads: "fetched",
      verdict: "found",
      from: { value: "2024-01-01" },
      through: { value: "2026-12-10" },
      years: {
        rows: expect.arrayContaining([
          { year: 2024, spent: 18.4, count: 1, source: "fetched" },
        ]),
      },
    });
    expect(unexplainedFigures(shaped)).toEqual([]);
  });

  it("tells a household with no budget app so, with no figures", async () => {
    const reading = merchantSpendingReadingOf({ service: null });
    const shaped = await shapedBy(merchantSpending, reading, ASKED);
    expect(contractBreaks(reading, shaped)).toEqual([]);
    expect(shaped).toEqual({
      ready: false,
      leads: "none",
      verdict: "noBudgetApp",
      pageSays: expect.stringContaining("No budget app"),
    });
  });

  it("says why earlier years weren't searched", async () => {
    const reading = searched({ failed: "reconnect" });
    const shaped = await shapedBy(merchantSpending, reading, ASKED);
    expect(contractBreaks(reading, shaped)).toEqual([]);
    expect(shaped).toMatchObject({
      leads: "cached",
      olderFailed: { value: "reconnect" },
      pageSays: expect.stringContaining("needs reconnecting"),
    });
  });
});

describe("merchant_spending's input", () => {
  it("refuses a name with under two letters or digits, before any search", () => {
    expect(merchantSpending.input.safeParse(ASKED).success).toBe(true);
    expect(merchantSpending.input.safeParse({ merchant: "--" }).success).toBe(
      false,
    );
  });
});

describe("merchant_spending's privacy", () => {
  it("sends no transaction row, payee name, memo, account or id, as the registry shares it", async () => {
    const olders: Older[] = [
      null,
      { failed: "failed" },
      { from: "2024-01-01", transactions: [olderTx] },
    ];
    for (const older of olders) {
      const reading = searched(older);
      expect(reading.verdict.kind).toBe("found");
      const sent = JSON.stringify(
        shareable(await shapedBy(merchantSpending, reading, ASKED)),
      );
      for (const text of PRIVATE) expect(sent).not.toContain(text);
      expect(sent).not.toMatch(
        /"payees"|"memo"|"accountName"|"payeeName"|"date"/,
      );
    }
  });

  it("sends only the frame, the search's span and per-year totals and counts", async () => {
    const shaped = await shapedBy(merchantSpending, searched(null), ASKED);
    expect(Object.keys(shaped as object).sort()).toEqual([
      "app",
      "from",
      "leads",
      "olderFailed",
      "pageSays",
      "ready",
      "through",
      "verdict",
      "years",
    ]);
    const { years } = shaped as { years: { rows: object[] } };
    for (const row of years.rows)
      expect(Object.keys(row).sort()).toEqual([
        "count",
        "source",
        "spent",
        "year",
      ]);
  });
});
