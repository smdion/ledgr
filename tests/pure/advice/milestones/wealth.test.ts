import { describe, it, expect } from "vitest";
import { evaluateMilestones } from "@/lib/pure/advice/milestones/milestones";
import { makeInput } from "../../../fixtures/milestones";
import { byId, run } from "./milestones-helpers";

describe("wealth formula", () => {
  const score = (wealthScore: number) => {
    const input = makeInput();
    input.years[2] = { ...input.years[2]!, wealthScore };
    return byId(evaluateMilestones(input), "wealthFormula");
  };

  it("uses Money Guy's bands: behind under 1×, reached at 2×", () => {
    expect(score(0.4)).toMatchObject({ status: "behind", alert: false });
    expect(score(0.99)).toMatchObject({
      status: "behind",
      headline: "0.99× · Below average",
    });
    expect(score(1)).toMatchObject({ status: "onTrack" });
    expect(score(1.96)).toMatchObject({
      status: "onTrack",
      headline: "1.96× · Close to Prodigious",
    });
    expect(score(2.2)).toMatchObject({ status: "reached", reachedYear: 2026 });
  });

  it("says how much net worth makes PAW", () => {
    // net worth 400k at 1.25 → expected 320k → PAW at 640k
    expect(score(1.25).nextStep).toBe(
      "PAW at $640,000 net worth — $240,000 to go",
    );
  });
});

describe("income-multiple checkpoints", () => {
  it("compares liquid ÷ income with the age target and dates checkpoints", () => {
    const r = byId(run(), "moneyGuyCheckpoints");
    // 300k / 150k = 2.0 at 35, target 2.0
    expect(r.status).toBe("onTrack");
    expect(r.achievements).toEqual([
      { year: 2024, label: "1.0× income", isBelowNow: false },
    ]);
    expect(r.note).toContain("next 3.0× by 40");
    // The year is the next multiple's, not today's target's.
    expect(r).toMatchObject({
      expectedYear: 2031,
      expectedLabel: "3.0× income",
    });
  });

  it("marks a multiple, or the 2× score, that was reached and is below its mark now", () => {
    const input = makeInput();
    // $160,000 over $150,000 in 2025 is 1.07×; $120,000 now is 0.8×.
    input.years[0] = { ...input.years[0]!, liquid: 50_000 };
    input.years[1] = {
      ...input.years[1]!,
      liquid: 160_000,
      grossIncome: 150_000,
      wealthScore: 2.1,
    };
    input.years[2] = { ...input.years[2]!, liquid: 120_000, wealthScore: 1.7 };
    const results = evaluateMilestones(input);
    expect(byId(results, "moneyGuyCheckpoints").achievements).toEqual([
      { year: 2025, label: "1.0× income", isBelowNow: true },
    ]);
    expect(byId(results, "wealthFormula").achievements).toEqual([
      { year: 2025, label: "Prodigious Accumulator", isBelowNow: true },
    ]);
  });

  it("dates a checkpoint this December's balance meets to this year", () => {
    // $450,000 on December 31 over $150,000 of pay is 3×, the next checkpoint.
    const input = makeInput();
    const years = input.projection!.years.map((y, i) =>
      i === 0 ? { ...y, salary: 150_000, liquid: 450_000 } : y,
    );
    const projection = { ...input.projection!, years };
    const r = byId(run({ projection }), "moneyGuyCheckpoints");
    expect(r.expectedYear).toBe(2026);
  });

  it("shows only the household's chosen table", () => {
    const ids = run().map((r) => r.id);
    expect(ids).toContain("moneyGuyCheckpoints");
    expect(ids).not.toContain("fidelityCheckpoints");
    const fidelityIds = run({ checkpointSource: "fidelity" }).map((r) => r.id);
    expect(fidelityIds).toContain("fidelityCheckpoints");
    expect(fidelityIds).not.toContain("moneyGuyCheckpoints");
  });

  it("Fidelity counts retirement accounts only", () => {
    const r = byId(
      run({ checkpointSource: "fidelity" }),
      "fidelityCheckpoints",
    );
    // 220k / 150k = 1.47 at 35 vs 2.0
    expect(r.status).toBe("behind");
    expect(r.achievements.map((a) => a.label)).toEqual([
      "1.0× income (Fidelity)",
    ]);
  });

  it("Fidelity shows a year with no retirement split as not known, never as $0", () => {
    const base = makeInput().years;
    const unsplit = { retirement: null, brokerage: null };
    const nowUnknown = byId(
      run({
        checkpointSource: "fidelity",
        years: [base[0]!, base[1]!, { ...base[2]!, ...unsplit }],
      }),
      "fidelityCheckpoints",
    );
    expect(nowUnknown).toMatchObject({ status: "unknown", value: null });
    expect(nowUnknown.headline).toContain("not known");
    expect(nowUnknown.note).toContain("2026");
    // A past year it can't read isn't reached; the note names it.
    const pastUnknown = byId(
      run({
        checkpointSource: "fidelity",
        years: [{ ...base[0]!, ...unsplit }, base[1]!, base[2]!],
      }),
      "fidelityCheckpoints",
    );
    expect(pastUnknown.achievements).toEqual([
      { year: 2025, label: "1.0× income (Fidelity)", isBelowNow: false },
    ]);
    expect(pastUnknown.note).toContain("2024");
    // Money Guy counts liquid investments, which need no split.
    expect(
      byId(
        run({ years: [base[0]!, base[1]!, { ...base[2]!, ...unsplit }] }),
        "moneyGuyCheckpoints",
      ).status,
    ).toBe("onTrack");
  });
});
