/**
 * The emergency fund reading is what the pages show: the Savings Goals card's fund and months
 * (savings.computeSummary), the Financial Checkup's row, the Net Worth page's cash and Tax
 * Buckets' Retirement money. The emergency_fund tool carries its lead, verdict and sentence.
 */
import "../routers/setup-mocks";
import { describe, it, expect, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { emergencyFund as checkupRow } from "@/lib/pure/advice/milestones/habits";
import { buildBuckets } from "@/lib/pure/accounts/tax-buckets/accessible-buckets";
import { checkupMonthsOf } from "@/lib/pure/savings/efund";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import {
  seedAppSetting,
  seedSavingsGoal,
  viewerSession,
} from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import {
  couple,
  PORTFOLIO_MONEY,
  RETIREMENT_MONEY,
} from "../server/tools/chat-eval/households";
import { shapedBy } from "./contract";

const emergencyFund = readingTool("emergencyFund");

/** The couple's essentials a month in the active column, Dining marked not essential. */
const ESSENTIALS = 2000 + 600;
const FUND = 6500;
const SELF_LOAN = 1300;
const CASH = 20_000;

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

/** The couple with an emergency fund lent from and a sinking fund, when `withFund`. */
async function saverPages(withFund = true) {
  const opened = await createTestCaller(viewerSession);
  cleanups.push(opened.cleanup);
  const { db } = opened;
  await couple(db);
  db.update(schema.budgetItems)
    .set({ isEssential: false })
    .where(eq(schema.budgetItems.subcategory, "Dining"))
    .run();
  seedAppSetting(db, "current_cash", CASH);
  if (!withFund) return opened;
  const fund = seedSavingsGoal(db, { isEmergencyFund: true, targetMonths: 6 });
  const trip = seedSavingsGoal(db, {
    name: "Example Trip",
    targetAmount: "3000",
    priority: 2,
  });
  db.insert(schema.savingsMonthly)
    .values([
      { goalId: fund, monthDate: "2025-12-01", balance: String(FUND) },
      { goalId: trip, monthDate: "2025-12-01", balance: "1000" },
    ])
    .run();
  db.insert(schema.selfLoans)
    .values({
      fromGoalId: fund,
      amount: String(SELF_LOAN),
      loanDate: "2025-11-01",
    })
    .run();
  return opened;
}

describe("emergency_fund meets the reading contract", () => {
  it("serves the figures the pages show, with the Checkup's months beside the card's", async () => {
    const { caller } = await saverPages();
    const reading = await caller.projection.readings.getEmergencyFund();
    const savings = await caller.savings.computeSummary();
    const efund = savings.efund!;
    const checkup = checkupRow("emergencyFund", {
      efundMonths: checkupMonthsOf(efund),
      efundEssentialMonthly: efund.essentialMonthlyExpenses,
    });
    const taxBuckets = buildBuckets(
      (await caller.projection.readings.getTaxBuckets()).accounts,
    );
    const netWorth = await caller.netWorth.computeSummary();

    expect(reading).toMatchObject({
      leads: "checkupMonths",
      verdict: { kind: checkup.status },
      sentence: checkup.headline,
      nextStep: checkup.nextStep,
      checkup: { months: checkupMonthsOf(efund), alert: checkup.alert },
      emergencyFund: {
        balance: efund.rawBalance,
        selfLoans: efund.outstandingSelfLoans,
        balanceWithRepay: efund.balanceWithRepay,
        currentMonths: efund.monthsCovered,
        repaidMonths: efund.monthsCoveredWithRepay,
        targetAmount: efund.targetAmount,
        neededAfterRepay: efund.neededAfterRepay,
      },
      savingsGoals: { totalSaved: savings.savings.totalSaved },
      cash: { amount: netWorth.cash, source: netWorth.cashSource },
      retirement: {
        total: taxBuckets.householdTotal,
        accessibleNow: taxBuckets.householdAccessible,
        locked: taxBuckets.householdLocked,
      },
    });
    // The card's months leave the self-loan out and fall short; the Checkup's count it repaid.
    expect(reading).toMatchObject({
      verdict: { kind: "reached" },
      checkup: { months: 3 },
      emergencyFund: {
        currentMonths: FUND / ESSENTIALS,
        essentialMonthly: ESSENTIALS,
        budgetColumn: "Usual",
      },
      cash: { amount: CASH },
      retirement: { total: RETIREMENT_MONEY },
      portfolio: {
        total: PORTFOLIO_MONEY,
        byTaxBucket: { afterTax: PORTFOLIO_MONEY, preTax: 0 },
      },
    });
    expect(reading.savingsGoals.goals).toEqual([
      expect.objectContaining({
        isEmergencyFund: true,
        current: FUND + SELF_LOAN,
      }),
      expect.objectContaining({ name: "Example Trip", current: 1000 }),
    ]);

    const envelope = (await shapedBy(emergencyFund, reading)) as Envelope;
    const one = (key: string) =>
      envelope.figures.find((f) => f.key === `emergencyFund.${key}`);
    // Its sentence is the Checkup's, each number a figure; the answer leads.
    expect(envelope.pageSays?.text).toBe(reading.sentence);
    expect(envelope.answers[0]).toMatchObject({
      basis: "recorded",
      leads: true,
    });
    expect(one("currentMonths")?.value).toBe(FUND / ESSENTIALS);
    expect(one("repaidMonths")?.value).toBe(3);
    // Each group keeps its own scope and its snapshot's day; the total is Tax Buckets'.
    expect(one("portfolioTotal")).toMatchObject({
      value: PORTFOLIO_MONEY,
      scope: expect.stringContaining("Portfolio money only"),
      dollars: { recordedOn: reading.snapshotDate },
    });
    expect(one("retirementTotal")).toMatchObject({
      value: taxBuckets.householdTotal,
      scope: expect.stringContaining("Retirement money only"),
    });
    expect(one("cash")).toMatchObject({
      value: CASH,
      scope: expect.stringContaining("Cash only"),
    });
    expect(
      envelope.figures
        .filter((f) => f.key === "emergencyFund.goalBalance")
        .map((f) => [f.row, f.value]),
    ).toEqual([[{ untrusted: "Example Trip" }, 1000]]);
  });

  it("with no emergency fund goal, says to set one up and has no months", async () => {
    const { caller } = await saverPages(false);
    const reading = await caller.projection.readings.getEmergencyFund();
    expect(reading).toMatchObject({
      leads: "none",
      verdict: { kind: "notSetUp" },
      sentence: "Set up an emergency fund goal",
      checkup: { months: null },
      emergencyFund: null,
      cash: { amount: CASH },
    });
    const envelope = (await shapedBy(emergencyFund, reading)) as Envelope;
    expect(envelope.answers[0]?.leads).toBe(false);
    expect(envelope.pageSays?.text).toBe("Set up an emergency fund goal");
    expect(envelope.missing).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: "emergencyFund", status: "notSetUp" }),
      ]),
    );
    expect(
      envelope.figures.filter((f) => f.key.startsWith("emergencyFund.fund")),
    ).toEqual([]);
  });
});
