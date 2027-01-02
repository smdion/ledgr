import { describe, it, expect } from "vitest";
import { evaluateMilestones } from "@/lib/pure/advice/milestones/milestones";
import {
  makeInput,
  makeProjection,
  PRICES,
} from "../../../fixtures/milestones";
import { byId, run } from "./milestones-helpers";

describe("wealth journey", () => {
  it("dates the first $100k from history", () => {
    const r = byId(run(), "first100k");
    expect(r.status).toBe("reached");
    expect(r.reachedYear).toBe(2024);
    expect(r.note).toBe("By 2024 (first year on record)");
    expect(r.achievements).toEqual([
      { year: 2024, label: "Your first $100k", isBelowNow: false },
    ]);
  });

  it("keeps a reached date when the figure has since dipped below", () => {
    const input = makeInput();
    input.years[1] = { ...input.years[1]!, liquid: 120_000 };
    input.years[0] = { ...input.years[0]!, liquid: 80_000 };
    input.years[2] = { ...input.years[2]!, liquid: 95_000 };
    const r = byId(evaluateMilestones(input), "first100k");
    expect(r.status).toBe("reached");
    expect(r.reachedYear).toBe(2025);
    expect(r.note).toBe("Reached 2025 · currently below");
  });

  it("projects the liquid millionaire year", () => {
    const r = byId(run(), "liquidMillionaire");
    // 300k × 1.1^n ≥ 1M → n = 13
    expect(r.status).toBe("onTrack");
    expect(r.expectedYear).toBe(2039);
    expect(r.progress).toBeCloseTo(0.3);
    expect(r.nextStep).toBe("$700,000 to go");
  });

  it("is behind when the projection never gets there", () => {
    const r = byId(
      run({
        projection: {
          years: makeProjection(2026, 300_000, 0),
          prices: PRICES,
        },
      }),
      "liquidMillionaire",
    );
    expect(r.status).toBe("behind");
    expect(r.note).toBe("Not reached in the projection");
  });

  it("judges 'investments save harder' on a finalized year's recorded gain", () => {
    const input = makeInput();
    // No recorded gain: a big balance alone doesn't count for a past year.
    input.years[1] = { ...input.years[1]!, liquid: 500_000 };
    expect(
      byId(evaluateMilestones(input), "investmentsSaveHarder").reachedYear,
    ).toBeNull();
    // 2025 gained 40k vs 38k saved (napkin on 240k would be 19.2k).
    input.years[1] = { ...input.years[1]!, liquid: 240_000, gain: 40_000 };
    const r = byId(evaluateMilestones(input), "investmentsSaveHarder");
    expect(r.status).toBe("reached");
    expect(r.reachedYear).toBe(2025);
    expect(r.headline).toBe("2025: $40,000 growth vs $38,000 saved");
    expect(r.achievements).toEqual([
      {
        year: 2025,
        label: "Investments save harder than you",
        isBelowNow: false,
      },
    ]);
  });

  it("stays reached after a weaker year, and says it's currently below", () => {
    const input = makeInput();
    input.years[0] = { ...input.years[0]!, gain: 36_000 }; // vs 35k: met
    input.years[1] = { ...input.years[1]!, gain: 20_000 }; // vs 38k: not
    const r = byId(evaluateMilestones(input), "investmentsSaveHarder");
    expect(r.status).toBe("reached");
    expect(r.reachedYear).toBe(2024);
    expect(r.note).toContain("currently below");
    expect(r.achievements).toMatchObject([{ year: 2024, isBelowNow: true }]);
  });

  it("never stamps the current year reached — on pace until it's finalized", () => {
    const input = makeInput();
    // Now: 600k × 8% = 48k ≥ 38k saved, but the year isn't over.
    input.years[2] = { ...input.years[2]!, liquid: 600_000 };
    const r = byId(evaluateMilestones(input), "investmentsSaveHarder");
    expect(r.status).toBe("onTrack");
    expect(r.reachedYear).toBeNull();
    expect(r.achievements).toEqual([]);
    expect(r.expectedYear).toBe(2026);
    expect(r.note).toBe(
      "On pace for 2026 · counts once it's finalized in Performance",
    );
    const pay = byId(
      evaluateMilestones({
        ...input,
        years: input.years.map((y) =>
          y.isCurrent ? { ...y, liquid: 2_000_000 } : y,
        ),
      }),
      "moneyWorksHarder",
    );
    expect(pay.status).toBe("onTrack");
    expect(pay.reachedYear).toBeNull();
  });

  it("judges 'money works harder' on a finalized year's gain vs its pay", () => {
    const input = makeInput();
    input.years[1] = { ...input.years[1]!, gain: 160_000 };
    const r = byId(evaluateMilestones(input), "moneyWorksHarder");
    expect(r.status).toBe("reached");
    expect(r.reachedYear).toBe(2025);
    expect(r.headline).toBe("2025: $160,000 growth vs $150,000 pay");
  });

  it("projects 'money works harder' against projected pay", () => {
    const r = byId(run(), "moneyWorksHarder");
    // 300k × 1.1^n × 8% ≥ 150k → liquid ≥ 1.875M → n = 20
    expect(r.status).toBe("onTrack");
    expect(r.expectedYear).toBe(2046);
  });

  it("FI is on pace from the projection with an inflating target", () => {
    const r = byId(run(), "fi");
    expect(r.status).toBe("onTrack");
    // 300k × 1.1^n ≥ 1.5M × 1.03^(n + 0.5) → n = 25
    expect(r.expectedYear).toBe(2051);
    // The badge says where it stands; only the note says the year.
    expect(r.short).toBe("20% there");
    expect(r.note).toBe("On pace for 2051");
  });

  it("FI and a today's-dollars goal meet a December balance at December's prices", () => {
    // 1.5M today is 1,568,003 on December 31 2027 (1.03^1.5) and 1,615,043 a year later.
    const [year] = makeProjection(2026, 0, 0);
    const years = [
      { ...year!, year: 2027, liquid: 1_560_000 },
      { ...year!, year: 2028, liquid: 1_700_000 },
    ];
    const goal = {
      id: "g1",
      label: "FI by hand",
      metric: "liquid" as const,
      target: 1_500_000,
      todaysDollars: true,
      setYear: 2026,
    };
    const results = run({
      projection: { years, prices: PRICES },
      customGoals: [goal, { ...goal, id: "g2", todaysDollars: false }],
    });
    expect(byId(results, "fi").expectedYear).toBe(2028);
    expect(byId(results, "custom:g1").expectedYear).toBe(2028);
    // A fixed amount has no prices to grow with.
    expect(byId(results, "custom:g2").expectedYear).toBe(2027);
  });

  it("an amount this December's balance meets is on pace for this year", () => {
    // $985,000 today; December 31 2026 holds $1,040,000. $1,000,000 today is $1,014,889 on that
    // day (1.03^0.5), so FI, both goals and the $1M milestone are all met this year.
    const input = makeInput({ fiTarget: 1_000_000 });
    input.years[2] = { ...input.years[2]!, liquid: 985_000, fiProgress: 0.985 };
    const [year] = makeProjection(2026, 0, 0);
    const december = (liquid: number) => {
      input.projection = {
        years: [
          { ...year!, liquid },
          { ...year!, year: 2027, age: 36, liquid: 1_200_000 },
        ],
        prices: PRICES,
      };
      const goal = {
        id: "g1",
        label: "A million",
        metric: "liquid" as const,
        target: 1_000_000,
        todaysDollars: true,
        setYear: 2026,
      };
      input.customGoals = [goal, { ...goal, id: "g2", todaysDollars: false }];
      const results = evaluateMilestones(input);
      return ["fi", "custom:g1", "custom:g2", "liquidMillionaire"].map(
        (id) => byId(results, id).expectedYear,
      );
    };
    expect(december(1_040_000)).toEqual([2026, 2026, 2026, 2026]);
    // $1,010,000 is a million, but not one at December's prices.
    expect(december(1_010_000)).toEqual([2027, 2027, 2026, 2026]);
    expect(december(990_000)).toEqual([2027, 2027, 2027, 2027]);
  });

  it("an amount met only this December is on track, not behind", () => {
    const input = makeInput({ fiTarget: 1_000_000 });
    input.years[2] = { ...input.years[2]!, liquid: 985_000, fiProgress: 0.985 };
    const [year] = makeProjection(2026, 0, 0);
    input.projection = {
      years: [
        { ...year!, liquid: 1_040_000 },
        { ...year!, year: 2027, liquid: 900_000 },
      ],
      prices: PRICES,
    };
    const results = evaluateMilestones(input);
    expect(byId(results, "fi")).toMatchObject({
      status: "onTrack",
      alert: false,
      note: "On pace for 2026",
    });
    expect(byId(results, "liquidMillionaire").status).toBe("onTrack");
  });

  it("'money works harder' judges this year on its own pace, never the projection's", () => {
    // 8% of $300,000 is under $150,000 of pay; the projection's own 2026 row would beat its pay.
    const input = makeInput();
    const years = input.projection!.years.map((y) => ({ ...y, liquid: 0 }));
    years[0] = { ...years[0]!, liquid: 2_000_000 };
    input.projection = { years, prices: PRICES };
    expect(
      byId(evaluateMilestones(input), "moneyWorksHarder").expectedYear,
    ).toBeNull();
  });

  it("journey milestones are unknown, not on track, without a projection", () => {
    const results = run({ projection: null });
    expect(byId(results, "liquidMillionaire").status).toBe("unknown");
    expect(byId(results, "moneyWorksHarder").status).toBe("unknown");
    // Still shows how far along it is.
    expect(byId(results, "liquidMillionaire").progress).toBeCloseTo(0.3);
  });

  it("FI counts as reached only while today's figure is there", () => {
    const input = makeInput();
    input.years[1] = { ...input.years[1]!, fiProgress: 1.05 };
    const dipped = byId(evaluateMilestones(input), "fi");
    expect(dipped.status).toBe("onTrack");
    expect(dipped.note).toContain("Reached 2025 · currently below");
    expect(dipped.achievements).toEqual([
      { year: 2025, label: "Financial independence", isBelowNow: true },
    ]);
    input.years[2] = { ...input.years[2]!, fiProgress: 1.02 };
    expect(byId(evaluateMilestones(input), "fi")).toMatchObject({
      status: "reached",
      reachedYear: 2025,
    });
  });

  it("FI is unknown without a projection and flagged when never reached", () => {
    expect(byId(run({ projection: null }), "fi").status).toBe("unknown");
    const never = byId(
      run({
        projection: {
          years: makeProjection(2026, 300_000, 0),
          prices: PRICES,
        },
      }),
      "fi",
    );
    expect(never.status).toBe("behind");
    expect(never.alert).toBe(true);
  });

  it("FI is covered, not unknown, when Social Security covers the Retirement budget", () => {
    const input = makeInput();
    input.fiTarget = null;
    input.years[2] = { ...input.years[2]!, fiProgress: null };
    expect(byId(evaluateMilestones(input), "fi")).toMatchObject({
      status: "covered",
      headline: "Social Security covers the Retirement budget",
    });
  });

  it("FI with no target to work out stays unknown", () => {
    const input = makeInput();
    input.fiTarget = 0;
    expect(byId(evaluateMilestones(input), "fi")).toMatchObject({
      status: "unknown",
      headline: "Set a budget to get an FI target",
    });
  });
});
