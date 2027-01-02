import { describe, it, expect } from "vitest";
import { currentFooStep } from "@/lib/pure/advice/milestones/financial-order-of-operations";
import { evaluateMilestones } from "@/lib/pure/advice/milestones/milestones";
import {
  openFooSteps,
  rankRecommendations,
  recommendationsFromMilestones,
  type Recommendation,
} from "@/lib/pure/advice/recommendations";
import { retirementValue } from "@/lib/pure/advice/recommendations";
import { MILESTONE_RECOMMENDATIONS } from "@/lib/config/recommendations";
import { makeInput, makeSavings } from "../../fixtures/milestones";

const recs = (overrides: Parameters<typeof makeInput>[0] = {}) =>
  rankRecommendations(
    recommendationsFromMilestones(evaluateMilestones(makeInput(overrides))),
  );

describe("recommendations from milestones", () => {
  it("turns Behind milestones with a next step into recommendations", () => {
    const list = recs();
    const ids = list.map((r) => r.id);
    // Fixture: 401k not maxed (step 6), savings rate 22% < 25%.
    expect(ids).toContain("foo6");
    expect(ids).toContain("savingsRate");
    // Reached, on-track and journey milestones aren't to-dos.
    expect(ids).not.toContain("foo2");
    expect(ids).not.toContain("liquidMillionaire");
    expect(ids).not.toContain("wealthFormula");
  });

  it("carries the engine's own dollars and urgency", () => {
    const list = recs({ match: { captured: 2_000, available: 3_000 } });
    const match = list.find((r) => r.id === "foo2")!;
    expect(match).toMatchObject({
      urgency: "now",
      area: "paycheck",
      impact: { kind: "perYear", amount: 1_000 },
      focus: { topic: "contributionElections" },
    });
    // Alerts lead.
    expect(list[0]!.id).toBe("foo2");
    const step6 = list.find((r) => r.id === "foo6")!;
    expect(step6).toMatchObject({
      urgency: "soon",
      impact: { kind: "perYear", amount: 8_500 },
    });
  });

  it("ranks by urgency, then yearly dollars, then configured order", () => {
    const r = (
      id: string,
      urgency: Recommendation["urgency"],
      amount: number | null,
      kind: "perYear" | "oneTime" = "perYear",
    ): Recommendation => ({
      id,
      area: "paycheck",
      urgency,
      title: id,
      action: id,
      context: "",
      impact: amount === null ? null : { kind, amount },
      focus: { topic: "netWorth" },
      source: "moneyGuy",
    });
    const ranked = rankRecommendations([
      r("rebalance", "soon", 1_000),
      r("fundCosts", "soon", 5_000),
      r("emergencyFund", "now", null),
      // One-time dollars never outrank yearly ones by size.
      r("savingsRate", "soon", 50_000, "oneTime"),
    ]).map((x) => x.id);
    expect(ranked).toEqual([
      "emergencyFund",
      "fundCosts",
      "rebalance",
      "savingsRate",
    ]);

    // FOO items by step: a "now" item with no step (an alert, or an error to fix) leads; then the
    // first open step ("do this next"); later steps follow every other item, in step order,
    // marked `later`, whatever their urgency or dollars.
    const step = (
      id: string,
      fooStep: number,
      urgency: Recommendation["urgency"],
      amount: number | null,
    ) => ({ ...r(id, urgency, amount), fooStep });
    const foo = rankRecommendations([
      step("foo6", 6, "now", 9_000),
      r("savingsRate", "soon", 4_000),
      step("foo5", 5, "soon", 5_000),
      r("rebalance", "now", 1_000),
      r("fundCosts", "soon", 50_000),
      step("foo3", 3, "soon", null),
      step("emergencyFund", 4, "now", null),
    ]);
    expect(foo.map((x) => [x.id, x.later ?? false])).toEqual([
      ["rebalance", false],
      ["foo3", false],
      ["fundCosts", false],
      ["emergencyFund", true],
      ["foo5", true],
      ["foo6", true],
    ]);
    // The savings rate folds into step 6 only while an earlier step is open.
    expect(
      rankRecommendations([
        step("foo6", 6, "soon", 9_000),
        r("savingsRate", "soon", 4_000),
      ]).map((x) => [x.id, x.later ?? false]),
    ).toEqual([
      ["foo6", false],
      ["savingsRate", false],
    ]);
  });

  it("a Roth IRA item at step 5 waits under an earlier step and never sets the lead itself", () => {
    const item = (
      id: string,
      area: Recommendation["area"],
      fooStep?: number,
    ): Recommendation => ({
      id,
      area,
      urgency: "soon",
      title: id,
      action: id,
      context: "",
      impact: null,
      focus: { topic: "netWorth" },
      source: id === "rothIra" ? "ledgr" : "moneyGuy",
      ...(fooStep === undefined ? {} : { fooStep }),
    });
    const ranked = (list: Recommendation[]) =>
      rankRecommendations(list).map((x) => [x.id, x.later ?? false]);
    // An earlier step open: the Roth IRA item waits under "After that".
    expect(
      ranked([item("rothIra", "moneyMoves", 5), item("foo3", "moneyMoves", 3)]),
    ).toEqual([
      ["foo3", false],
      ["rothIra", true],
    ]);
    // Step 5's own item dismissed while step 6 is open: the lead stays step 6's, and the Roth
    // IRA item (an earlier step) leads beside it, in area order.
    expect(
      ranked([item("rothIra", "moneyMoves", 5), item("foo6", "paycheck", 6)]),
    ).toEqual([
      ["foo6", false],
      ["rothIra", false],
    ]);
  });

  it("the caps and milestones alone rank the Paycheck items as the whole set does", () => {
    const item = (
      id: string,
      area: Recommendation["area"],
      urgency: Recommendation["urgency"],
      fooStep?: number,
    ): Recommendation => ({
      id,
      area,
      urgency,
      title: id,
      action: id,
      context: "",
      impact: { kind: "perYear", amount: 1_000 },
      focus: { topic: "netWorth" },
      source: "moneyGuy",
      ...(fooStep === undefined ? {} : { fooStep }),
    });
    // What Contributions' "Next:" ranks: the IRS caps and the milestones.
    const paycheckSources = [
      item("cap:1:401k", "paycheck", "soon"),
      item("foo6", "paycheck", "soon", 6),
      item("savingsRate", "paycheck", "soon"),
      item("emergencyFund", "safety", "soon", 4),
    ];
    // The other sources: a "now" alert, a stale data source, the Roth IRA items at step 5.
    const others = [
      item("data:budgetApi", "data", "soon"),
      item("cap:2:ira", "moneyMoves", "now"),
      item("rothIra", "moneyMoves", "now", 5),
      item("proRata:7", "moneyMoves", "soon", 5),
    ];
    const paycheck = (list: Recommendation[]) =>
      rankRecommendations(list)
        .filter((r) => r.area === "paycheck")
        .map((r) => [r.id, r.later ?? false]);
    for (const sources of [
      paycheckSources,
      paycheckSources.slice(0, 3),
      paycheckSources.slice(1),
    ])
      expect(paycheck(sources)).toEqual(paycheck([...others, ...sources]));
  });

  it("the open FOO steps are the behind FOO milestones' configured steps", () => {
    const behind = new Set(["foo3", "emergencyFund", "savingsRate"]);
    const results = evaluateMilestones(makeInput()).map((r) => ({
      ...r,
      status: behind.has(r.id) ? ("behind" as const) : ("reached" as const),
    }));
    // The savings rate carries no step; the emergency fund is step 4's.
    expect(openFooSteps(results)).toEqual(new Set([3, 4]));
    // A step still to set up isn't open.
    expect(
      openFooSteps(
        results.map((r) =>
          r.id === "foo3" ? { ...r, status: "unknown" as const } : r,
        ),
      ),
    ).toEqual(new Set([4]));
  });

  it("the step the household is on and the open steps agree on each status", () => {
    const base = evaluateMilestones(makeInput());
    for (const status of ["behind", "unknown", "reached"] as const) {
      const results = base.map((r) => ({
        ...r,
        status: r.id === "foo3" ? status : ("reached" as const),
      }));
      const current = currentFooStep(results);
      expect(current === 3).toBe(openFooSteps(results).has(3));
    }
  });

  it("each FOO item's configured step is its milestone's own (`foo<step>`)", () => {
    for (const m of MILESTONE_RECOMMENDATIONS)
      if (m.fooStep !== undefined && m.id.startsWith("foo"))
        expect(m.id).toBe(`foo${m.fooStep}`);
    // The emergency fund item is step 4's (foo4 reads the same result).
    expect(
      MILESTONE_RECOMMENDATIONS.find((m) => m.id === "emergencyFund")?.fooStep,
    ).toBe(4);
    expect(recs().find((x) => x.id === "foo6")?.fooStep).toBe(6);
  });

  it("nothing to do when everything is reached", () => {
    const list = recs({
      savings: makeSavings({ rate: 0.3, retirementRate: 0.3 }),
      limits: makeInput().limits!.filter((l) => l.fooStep5),
      checklist: { will: true, termLife: true, healthDirective: true },
      mortgage: null,
    });
    expect(list.filter((r) => r.area === "paycheck")).toEqual([]);
  });

  it("an account still to set up is a soon item, with its step", () => {
    const list = recs({ limits: [] });
    expect(list.find((r) => r.id === "foo5")).toMatchObject({
      urgency: "soon",
      area: "paycheck",
      context: "No IRA or HSA set up",
      impact: null,
    });
    // A step still to set up isn't an open step (currentFooStep skips it): it carries no step.
    expect(list.find((r) => r.id === "foo5")?.fooStep).toBeUndefined();
    // An unknown with no step to take stays on the Milestones page.
    expect(list.map((r) => r.id)).not.toContain("foo6");
    expect(recs({ efundMonths: null }).map((r) => r.id)).not.toContain(
      "emergencyFund",
    );
  });
});

describe("recommendations that defer to a more precise one", () => {
  it("a milestone whose subjects another item covers steps aside", () => {
    const results = evaluateMilestones(
      makeInput({
        holdings: {
          coverage: 1,
          knownValue: 100_000,
          unlinkedValue: 0,
          unlinkedAccountsValue: 0,
          classes: [],
          expenseRatio: 0.0005,
          costCoverage: 1,
          funds: [
            {
              name: "AAA",
              bucket: "us_equity",
              expenseRatio: 0.005,
              switchable: true,
            },
          ],
        },
      }),
    );
    const ids = (covered: string[]) =>
      recommendationsFromMilestones(results, new Set(covered)).map((r) => r.id);
    expect(ids([])).toContain("fundCosts");
    expect(ids(["AAA"])).not.toContain("fundCosts");
  });

  it("uninvested cash says which under-target classes it would rebalance", async () => {
    const { recommendationsFromCash } =
      await import("@/lib/pure/advice/recommendations-cash");
    const drag = [
      {
        simplefinAccountId: 1,
        label: "Brokerage",
        excess: 5_000,
        value: 20_000,
      },
    ];
    expect(
      recommendationsFromCash({ drag, hsa: [], underTarget: ["Bonds"] })[0]!
        .context,
    ).toMatch(/Putting it into Bonds \(under target\) also rebalances\.$/);
    expect(recommendationsFromCash({ drag, hsa: [] })[0]!.context).not.toMatch(
      /under target/,
    );
  });

  it("uninvested cash paces a large amount by the Goldilocks rule", async () => {
    const { recommendationsFromCash } =
      await import("@/lib/pure/advice/recommendations-cash");
    const drag = (excess: number) => [
      { simplefinAccountId: 1, label: "Brokerage", excess, value: excess },
    ];
    // $60k against $300k invested = 20% → 7 months.
    expect(
      recommendationsFromCash({
        drag: drag(60_000),
        hsa: [],
        investedAssets: 300_000,
      })[0]!.context,
    ).toMatch(
      /At 20% of what's already invested, Money Guy's Goldilocks rule spreads it over 7 months\.$/,
    );
    // Under 10%: "invest it" stands; no pacing.
    expect(
      recommendationsFromCash({
        drag: drag(5_000),
        hsa: [],
        investedAssets: 300_000,
      })[0]!.context,
    ).not.toMatch(/Goldilocks/);
  });
});

describe("retirementValue", () => {
  const impact = (kind: "perYear" | "oneTime", amount: number) => ({
    impact: { kind, amount },
  });

  it("grows a yearly amount at the plan's rates, year by year", () => {
    expect(retirementValue(impact("perYear", 100), [0.1, 0.1])).toBeCloseTo(
      210,
    );
  });

  it("a yearly saving counts too, without an impact", () => {
    expect(
      retirementValue({ impact: null, yearlySaving: 100 }, [0.1, 0.1]),
    ).toBeCloseTo(210);
  });

  it("a one-time amount is money moved, not gained: no value", () => {
    expect(retirementValue(impact("oneTime", 108_000), [0.1])).toBeNull();
  });

  it("nothing to grow, or nothing to grow it with: no value", () => {
    expect(retirementValue({ impact: null }, [0.1])).toBeNull();
    expect(retirementValue(impact("perYear", 100), [])).toBeNull();
  });
});
