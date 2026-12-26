import { describe, it, expect } from "vitest";
import { parseMilestoneSettings } from "@/lib/pure/advice/milestones/milestones";
import { makeInput } from "../../../fixtures/milestones";
import { byId, run } from "./milestones-helpers";

describe("custom goals", () => {
  const goal = {
    id: "g1",
    label: "Half a million invested",
    metric: "liquid" as const,
    target: 500_000,
    todaysDollars: false,
    setYear: 2026,
  };

  it("projects a nominal goal", () => {
    const r = byId(run({ customGoals: [goal] }), "custom:g1");
    expect(r).toMatchObject({
      group: "custom",
      source: "custom",
      status: "onTrack",
    });
    // 300k × 1.1^n ≥ 500k → n = 6
    expect(r.expectedYear).toBe(2032);
  });

  it("grows a today's-dollars goal with inflation", () => {
    const r = byId(
      run({ customGoals: [{ ...goal, todaysDollars: true }] }),
      "custom:g1",
    );
    // 300k × 1.1^n ≥ 500k × 1.03^(n + 0.5) → n = 8
    expect(r.expectedYear).toBe(2034);
  });

  it("dates a reached goal from history", () => {
    const r = byId(
      run({ customGoals: [{ ...goal, target: 200_000 }] }),
      "custom:g1",
    );
    expect(r).toMatchObject({ status: "reached", reachedYear: 2025 });
  });

  it("a retirement or brokerage goal shows a year with no split as not known", () => {
    const base = makeInput().years;
    const years = [
      base[0]!,
      base[1]!,
      { ...base[2]!, retirement: null, brokerage: null },
    ];
    for (const metric of ["retirement", "brokerage"] as const) {
      const r = byId(
        run({ years, customGoals: [{ ...goal, metric, target: 400_000 }] }),
        "custom:g1",
      );
      expect(r).toMatchObject({
        status: "unknown",
        value: null,
        progress: null,
      });
      expect(r.headline).toContain("not known");
      expect(r.note).toContain("2026");
    }
    // A liquid goal needs no split.
    expect(byId(run({ years, customGoals: [goal] }), "custom:g1").status).toBe(
      "onTrack",
    );
  });

  it("an invested goal leaves cash out, in history and the projection", () => {
    // Now: 300k liquid, 30k of it cash → 270k invested; 2025: 240k → 210k.
    const reached = { ...goal, target: 230_000 };
    expect(byId(run({ customGoals: [reached] }), "custom:g1").reachedYear).toBe(
      2025,
    );
    const invested = byId(
      run({ customGoals: [{ ...reached, metric: "invested" }] }),
      "custom:g1",
    );
    expect(invested).toMatchObject({ status: "reached", reachedYear: 2026 });
    expect(invested.value).toEqual({ kind: "currency", amount: 270_000 });
    // Projected: 300k × 1.1^n less today's 30k cash ≥ 520k → n = 7
    // (liquid alone gets there at n = 6).
    const target = { ...goal, target: 520_000 };
    expect(byId(run({ customGoals: [target] }), "custom:g1").expectedYear).toBe(
      2032,
    );
    expect(
      byId(
        run({ customGoals: [{ ...target, metric: "invested" }] }),
        "custom:g1",
      ).expectedYear,
    ).toBe(2033);
  });

  it("parses stored settings, reading bad data as empty", () => {
    expect(
      parseMilestoneSettings({
        customGoals: [goal],
        checklist: { will: true },
      }),
    ).toEqual({
      customGoals: [goal],
      checklist: { will: true },
      checkpointSource: "moneyGuy",
      savingsTargetSource: "moneyGuy",
    });
    expect(
      parseMilestoneSettings({
        customGoals: [],
        checklist: {},
        checkpointSource: "fidelity",
      }).checkpointSource,
    ).toBe("fidelity");
    expect(
      parseMilestoneSettings({
        customGoals: [],
        checklist: {},
        checkpointSource: "vanguard",
      }).checkpointSource,
    ).toBe("moneyGuy");
    expect(
      parseMilestoneSettings({
        customGoals: [{ ...goal, target: -1 }],
        checklist: { nope: true },
      }),
    ).toEqual({
      customGoals: [],
      checklist: {},
      checkpointSource: "moneyGuy",
      savingsTargetSource: "moneyGuy",
    });
    expect(
      parseMilestoneSettings({ customGoals: null, checklist: null }),
    ).toEqual({
      customGoals: [],
      checklist: {},
      checkpointSource: "moneyGuy",
      savingsTargetSource: "moneyGuy",
    });
    expect(
      parseMilestoneSettings({ customGoals: [goal, goal], checklist: {} })
        .customGoals,
    ).toEqual([]);
  });
});
