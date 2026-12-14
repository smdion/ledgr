/** The "What your plan assumes" items show only when they apply, in plain words, with a link to
 *  the Retirement page. */
import { describe, it, expect } from "vitest";
import { recommendationsFromPlanSettings } from "@/lib/pure/advice/recommendations-plan";
import type { PlanSettingsReading } from "@/lib/pure/retirement/plan-settings-reading";

type Simulation = NonNullable<PlanSettingsReading["simulation"]>;

const year = (y: number) => ({ year: y, ages: [], label: String(y) });
const simulation = (over: Partial<Simulation> = {}): Simulation => ({
  presetLabel: "Default",
  returnCentre: "table",
  mix: [],
  blendedReturn: 0.07,
  blendedVolatility: 0.12,
  inflation: 0.035,
  inflationSpread: 0.012,
  budgetBuyingPower: {
    share: 0.526,
    raise: 0.02,
    from: year(2031),
    to: year(2075),
  },
  cuts: { strategy: "Guardrails (Guyton-Klinger)", deepest: 0.384 },
  ...over,
});
const ids = (s: Simulation | null) =>
  recommendationsFromPlanSettings(s).map((r) => r.id);

describe("recommendationsFromPlanSettings", () => {
  it("words a raise below inflation and the cuts, each linking to the Retirement page", () => {
    const items = recommendationsFromPlanSettings(simulation());
    expect(items.map((r) => [r.id, r.area, r.focus])).toEqual([
      ["plan:budgetBuyingPower", "plan", { topic: "retirementProjection" }],
      ["plan:spendingCuts", "plan", { topic: "retirementProjection" }],
    ]);
    expect(items[0]!.action).toBe(
      "Check your spending raise: by 2075 your Retirement budget buys 53% of what it buys in 2031",
    );
    expect(items[0]!.context).toContain("Spending raise, 2.0% a year");
    expect(items[0]!.context).toContain("prices rise 3.5%");
    expect(items[1]!.action).toBe(
      "Know your spending cuts: in the worst tenth of Simulation runs, Guardrails (Guyton-Klinger) takes spending 38% below your Retirement budget at its lowest",
    );
  });

  it("never calls the setting a mistake", () => {
    for (const r of recommendationsFromPlanSettings(simulation()))
      expect(`${r.action} ${r.context}`).not.toMatch(/mistake|wrong|error/i);
  });

  it("shows no budget item when the raise keeps up with inflation", () => {
    const power = { ...simulation().budgetBuyingPower!, share: 1 };
    expect(ids(simulation({ budgetBuyingPower: power }))).toEqual([
      "plan:spendingCuts",
    ]);
  });

  it("shows no cuts item before a run, with no cut under 1%, or when the worst runs ran out", () => {
    const cut = (deepest: number | null) => ({
      strategy: "Guardrails (Guyton-Klinger)",
      deepest,
    });
    const only = ["plan:budgetBuyingPower"];
    expect(ids(simulation({ cuts: "notRun" }))).toEqual(only);
    expect(ids(simulation({ cuts: cut(0.004) }))).toEqual(only);
    expect(ids(simulation({ cuts: cut(1) }))).toEqual(only);
    expect(ids(simulation({ cuts: cut(null) }))).toEqual(only);
  });

  it("shows nothing for a strategy sized from the balance, or with no Simulation", () => {
    expect(ids(simulation({ budgetBuyingPower: null, cuts: null }))).toEqual(
      [],
    );
    expect(ids(null)).toEqual([]);
  });
});
