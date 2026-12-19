/**
 * An edit of a row deleted meanwhile is refused (NOT_FOUND), never answered as saved, and a
 * delete of one succeeds: the household, its debts, home, goals and utilities.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestCallerFor } from "./setup";
import { assetsRouter } from "@/server/routers/assets";
import { brokerageRouter } from "@/server/routers/brokerage";
import { debtsRouter } from "@/server/routers/debts";
import { jobsProcedures } from "@/server/routers/jobs";
import { mortgageRouter } from "@/server/routers/mortgage";
import { peopleProcedures } from "@/server/routers/people";
import { taxBucketsRouter } from "@/server/routers/tax-buckets";
import { utilitiesRouter } from "@/server/routers/utility-bills";

const createTestCaller = createTestCallerFor({
  ...jobsProcedures,
  ...peopleProcedures,
  assets: assetsRouter,
  brokerage: brokerageRouter,
  debts: debtsRouter,
  mortgage: mortgageRouter,
  taxBuckets: taxBucketsRouter,
  utilities: utilitiesRouter,
});
type Ctx = Awaited<ReturnType<typeof createTestCaller>>;
type Calls = Record<string, (c: Ctx["caller"]) => Promise<unknown>>;

const id = 999_999;
const EDITS: Calls = {
  "a person": (c) =>
    c.people.update({ id, name: "Alex", dateOfBirth: "1990-02-10" }),
  "a job": (c) =>
    c.jobs.update({
      id,
      personId: 1,
      employerName: "Acme",
      startDate: "2020-01-06",
    }),
  "a debt": (c) => c.debts.update({ id, name: "Car" }),
  "a debt's payoff": (c) => c.debts.markPaidOff({ id, date: "2026-01-05" }),
  "a home improvement": (c) =>
    c.assets.updateHomeImprovement({ id, cost: 1500 }),
  "a brokerage goal": (c) => c.brokerage.updateGoal({ id, name: "Boat" }),
  "a mortgage loan": (c) =>
    c.mortgage.mortgageLoans.update({
      id,
      name: "Home",
      isActive: true,
      principalAndInterest: "1500",
      interestRate: "0.05",
      termYears: 30,
      originalLoanAmount: "280000",
      firstPaymentDate: "2022-09-01",
      propertyValuePurchase: "350000",
    }),
  "a mortgage what-if": (c) =>
    c.mortgage.mortgageWhatIfScenarios.update({
      id,
      label: "Extra",
      extraMonthlyPrincipal: "100",
    }),
  "an extra payment": (c) =>
    c.mortgage.mortgageExtraPayments.update({ id, loanId: 1, amount: "100" }),
  "a separation date": (c) =>
    c.taxBuckets.updateSeparationDate({
      performanceAccountId: id,
      separationDate: null,
    }),
  "a utility reading": (c) => c.utilities.updateReading({ id, note: "x" }),
  "a utility": (c) => c.utilities.updateService({ id, active: false }),
};
const DELETES: Calls = {
  "a debt": (c) => c.debts.delete({ id }),
  "a home improvement": (c) => c.assets.deleteHomeImprovement({ id }),
  "a brokerage goal": (c) => c.brokerage.deleteGoal({ id }),
  "a mortgage loan": (c) => c.mortgage.mortgageLoans.delete({ id }),
};

describe("a household row that's gone", () => {
  let t: Ctx;
  beforeAll(async () => {
    t = await createTestCaller();
    await t.caller.people.create({ name: "Alex", dateOfBirth: "1990-02-10" });
  });
  afterAll(() => t.cleanup());

  it.each(Object.keys(EDITS))("refuses an edit of %s", async (name) => {
    await expect(EDITS[name]!(t.caller)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it.each(Object.keys(DELETES))("accepts a delete of %s", async (name) => {
    await expect(DELETES[name]!(t.caller)).resolves.not.toThrow();
  });
});
