/**
 * The merchant_spending envelope carries the merchant spending reading's sentence and per-year
 * totals and counts, with a year before the app's history missing, never $0. It sends totals and
 * counts only: no transaction row, payee name, memo or account name.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import {
  merchantSpendingReadingOf,
  type Searched,
} from "@/lib/pure/budget/merchant-spend";
import type { BudgetTransaction } from "@/lib/budget-api/types";
import { shareable } from "@/server/tools/privacy";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { shapedBy } from "./contract";

const merchantSpending = readingTool("merchantSpending");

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

const envelopeOf = async (reading: unknown) =>
  (await shapedBy(merchantSpending, reading, ASKED)) as Envelope;

/** The displays of a year's figures, in the answer that starts with that year. */
function yearRow(envelope: Envelope, year: number) {
  const byId = new Map(envelope.figures.map((f) => [f.id, f]));
  const answer = envelope.answers.find(
    (a) => byId.get(a.figures[0] ?? "f0")?.display === String(year),
  );
  return {
    answer,
    displays: (answer?.figures ?? []).map((id) => byId.get(id)?.display),
  };
}

describe("merchant_spending meets the reading contract", () => {
  it("carries the page's sentence and each year's total and count, every figure with a meaning", async () => {
    const reading = searched({ from: "2024-01-01", transactions: [olderTx] });
    const envelope = await envelopeOf(reading);
    expect(envelope.topic).toBe("merchantSpending");
    expect(envelope.pageSays?.text).toBe(reading.sentence);
    expect(envelope.answers.map((a) => a.leads)).toEqual([true, false, false]);
    expect(yearRow(envelope, 2024).displays).toEqual(["2024", "$18.40", "1"]);
    expect(unexplainedFigures(envelope)).toEqual([]);
  });

  it("sends a year before the app's history as missing, never $0", async () => {
    // The app's first transaction is in 2024: 2023 asked for, nothing there to search.
    const reading = searched({ from: "2023-01-01", transactions: [olderTx] });
    expect(reading.years.find((y) => y.year === 2023)).toMatchObject({
      spent: null,
      count: null,
    });
    const envelope = await envelopeOf(reading);
    const { answer, displays } = yearRow(envelope, 2023);
    expect(displays).toEqual(["2023"]);
    expect(answer?.verdict).toMatch(/Before the budget app's history/);
    expect(envelope.missing).toMatchObject([
      { key: "yearsBeforeHistory", status: "unavailable" },
    ]);
    expect(envelope.pageSays?.text).toContain("history starts 2024-02-02");
  });

  it("tells a household with no budget app so, with no figures", async () => {
    const envelope = await envelopeOf(
      merchantSpendingReadingOf({ service: null }),
    );
    expect(envelope.answers).toEqual([]);
    expect(envelope.figures).toEqual([]);
    expect(envelope.pageSays?.text).toContain("No budget app");
    expect(envelope.missing).toMatchObject([
      { key: "budgetApp", status: "notConnected" },
    ]);
  });

  it("says why earlier years weren't searched", async () => {
    const reading = searched({ failed: "reconnect" });
    const envelope = await envelopeOf(reading);
    expect(envelope.pageSays?.text).toContain("needs reconnecting");
    expect(envelope.missing).toMatchObject([
      { key: "earlierYears", says: expect.stringContaining("reconnecting") },
    ]);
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
      expect(sent).not.toMatch(/"payees"|"memo"|"accountName"|"payeeName"/);
    }
  });
});
