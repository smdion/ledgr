/**
 * A Retirement budget amount typed on a Retirement Profile: the plan spends
 * it, and the mortgage payoff's budget choices know it was typed.
 */
import "./setup-mocks";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import {
  createTestCallerFor,
  seedFirstProfileWithRaise,
  seedStandardDataset,
} from "./setup";
import * as schema from "@/lib/db/schema-sqlite";
import { buildEnginePayload } from "@/server/services/projection/engine-payload/build-engine-payload";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { budgetRouter } from "@/server/routers/budget";
import { projectionRouter } from "@/server/routers/projection";

const createTestCaller = createTestCallerFor({
  budget: budgetRouter,
  projection: projectionRouter,
});

type Ctx = Awaited<ReturnType<typeof createTestCaller>>;

describe("a typed Retirement budget amount", () => {
  let ctx: Ctx;

  beforeAll(async () => {
    ctx = await createTestCaller();
    const ids = seedStandardDataset(ctx.db);
    ctx.db
      .insert(schema.retirementSettings)
      .values({
        personId: ids.personId,
        annualInflation: "0.03",
        filingStatus: "MFJ",
      })
      .run();
    seedFirstProfileWithRaise(ctx.db, "0.02", {
      retirementAge: 65,
      endAge: 90,
      socialSecurityPia: "2500",
      ssStartAge: 67,
    });
  });
  afterAll(() => ctx.cleanup());

  const setAmount = (retirementBudgetAmount: string | null) =>
    ctx.db
      .update(schema.retirementProfiles)
      .set({ retirementBudgetAmount })
      .run();

  it("is spent, with no note", async () => {
    setAmount("48000");
    const payload = await buildEnginePayload(
      ctx.rawDb,
      await fetchRetirementData(ctx.rawDb),
      { asOf: new Date() },
    );
    expect(payload!.plan.decumulationExpenses).toBe(48_000);
    const { result } = await ctx.caller.projection.computeProjection({});
    expect((result!.warnings ?? []).join("\n")).not.toMatch(
      /Retirement budget/,
    );
  });

  it.each([
    [null, false],
    ["48000", true],
  ])("the payoff note reads %j as typed: %j", async (amount, typed) => {
    setAmount(amount);
    const choices = await ctx.caller.budget.listMortgageItemChoices({
      loanId: 1,
    });
    expect(choices.retirementTyped).toBe(typed);
  });
});
