/**
 * The budget reading is what the Budget page shows: the active profile at the saved column.
 * The budget tool sends each column's total, the active column's categories and items, and
 * the year's budget, each with the typed names as its row.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import { viewerSession } from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import {
  ACTIVE_COLUMN,
  BUDGET_COLUMNS,
  couple,
  MONTHLY_BUDGET,
} from "../server/tools/chat-eval/households";
import { shapedBy } from "./contract";

const budget = readingTool("budget");

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

describe("budget meets the reading contract", () => {
  it("serves the column the page shows, and sends each column, category and item", async () => {
    const { caller, db, cleanup } = await createTestCaller(viewerSession);
    cleanups.push(cleanup);
    await couple(db);
    db.update(schema.budgetItems)
      .set({ isEssential: false })
      .where(eq(schema.budgetItems.subcategory, "Dining"))
      .run();
    const reading = await caller.projection.readings.getBudget();
    const page = await caller.budget.computeActiveSummary({
      selectedColumn: ACTIVE_COLUMN,
    });
    expect(reading).toMatchObject({
      activeColumn: ACTIVE_COLUMN,
      weightedAnnualTotal: page.weightedAnnualTotal,
      netMonthlyIncome: page.netMonthlyIncome,
    });
    expect(reading.allColumnResults).toEqual(page.allColumnResults);

    const envelope = (await shapedBy(budget, reading)) as Envelope;
    const money = (key: string) =>
      envelope.figures.filter((f) => f.key === `budget.${key}`);
    expect(money("activeMonthlyTotal")).toEqual([
      expect.objectContaining({
        value: MONTHLY_BUDGET,
        row: { untrusted: BUDGET_COLUMNS[ACTIVE_COLUMN] },
      }),
    ]);
    expect(money("otherMonthlyTotal")).toHaveLength(BUDGET_COLUMNS.length - 1);
    expect(money("annualTotal")).toEqual([
      expect.objectContaining({ value: page.weightedAnnualTotal }),
    ]);
    // Rent is essential; Dining isn't: each has the figure for its kind.
    expect(money("essentialItemAmount")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          value: 2000,
          row: { untrusted: "Essentials › Rent" },
        }),
      ]),
    );
    expect(money("itemAmount")).toEqual([
      expect.objectContaining({
        value: 200,
        row: { untrusted: "Lifestyle › Dining" },
      }),
    ]);
    expect(envelope.answers).toHaveLength(1);
    expect(envelope.answers[0]?.figures).toEqual(
      envelope.figures.map((f) => f.id),
    );
  });

  it("with no active Budget profile, says it isn't set up", async () => {
    const { caller, cleanup } = await createTestCaller(viewerSession);
    cleanups.push(cleanup);
    const reading = await caller.projection.readings.getBudget();
    expect(reading.profile).toBeNull();
    const envelope = (await shapedBy(budget, reading)) as Envelope;
    expect(envelope).toMatchObject({
      answers: [],
      figures: [],
      missing: [{ key: "budget", status: "notSetUp" }],
    });
  });
});
