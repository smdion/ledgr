/**
 * The plan_settings envelope carries the settings the fixed-return plan and the Simulation run
 * on, neither leading, and the three fixed-return figures they explain, each plan year with
 * every person's age.
 */
/* eslint-disable no-restricted-syntax -- as unknown as casts build minimal engine rows without every unrelated field */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import {
  planSettingsReadingOf,
  type PlanSettingsBaseline,
  type PlanSettingsPeek,
} from "@/lib/pure/retirement/plan-settings-reading";
import type { Envelope } from "@/server/readings/envelope";
import { readingTool } from "@/server/tools/reading-tools";
import { envelopeBreaks, served, shapedBy } from "./contract";

const tool = readingTool("planSettings");

const people = [
  {
    name: "Alex",
    birthYear: 1966,
    retirementAge: 65,
    salaryAnnualIncrease: "0.03",
  },
  {
    name: "Sam",
    birthYear: 1969,
    retirementAge: 62,
    salaryAnnualIncrease: null,
  },
];
const settings = {
  retirementYear: 2031,
  annualInflation: "0.03",
  planStart: { year: 2026, yearShareLeft: 1 },
  spendingRaise: null,
  withdrawalStrategy: "guyton_klinger",
  filingStatus: "MFJ",
};
const baseline = {
  result: {
    projectionByYear: [
      { year: 2026, age: 60, phase: "accumulation" },
      { year: 2031, age: 65, phase: "decumulation", proRateFraction: 0.5 },
    ],
    retirementDepletionYear: 2050,
    accountDepletions: [
      {
        category: "401k",
        subType: "traditional",
        depletionYear: 2045,
        depletionAge: 79,
      },
      { category: "401k", subType: "roth", depletionYear: 2049 },
    ],
    firstDecumulationYearStatedNeed: 30_000,
  },
  settings,
  perPersonSettings: people,
  returnRates: {
    currentRate: 0.07,
    postRetirementRate: 0.05,
    schedule: [
      { age: 60, rate: 0.07 },
      { age: 66, rate: 0.05 },
    ],
  },
} as unknown as PlanSettingsBaseline;

const peek: PlanSettingsPeek = {
  inputs: {
    presetLabel: "Conservative",
    preset: "conservative",
    centred: false,
    assetClasses: [
      { id: 1, name: "Stocks" },
      { id: 2, name: "Bonds" },
      { id: 3, name: "Gold" },
    ],
    currentAllocation: { 1: 0.6, 2: 0.4 },
    blendedReturn: 0.065,
    blendedVol: 0.11,
    inflationRate: 0.03,
    inflationRisk: { stdDev: 0.01 },
    spendingRaiseRate: 0.02,
    withdrawalStrategy: "guyton_klinger",
  },
};
const ran: PlanSettingsPeek = {
  ...peek,
  result: { worstCase: { deepestCut: 0.384 } },
};
/** The baseline with a last plan year 25 years after the first retirement year. */
const toEnd = {
  ...baseline,
  result: {
    ...baseline.result,
    projectionByYear: [
      ...(baseline.result?.projectionByYear ?? []),
      { year: 2056, age: 90, phase: "decumulation" },
    ],
  },
} as unknown as PlanSettingsBaseline;

const envelopeFor = async (reading: ReturnType<typeof planSettingsReadingOf>) =>
  (await shapedBy(tool, served(reading))) as Envelope;
const byKey = (envelope: Envelope) =>
  envelope.figures.reduce<Record<string, Envelope["figures"]>>((all, f) => {
    (all[f.key] ??= []).push(f);
    return all;
  }, {});

describe("plan_settings meets the reading contract", () => {
  it("sends both answers, neither leading, with every setting the page shows", async () => {
    const reading = planSettingsReadingOf(baseline, peek);
    const envelope = await envelopeFor(reading);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(
      envelope.answers.map(({ basis, leads }) => ({ basis, leads })),
    ).toEqual([
      { basis: "fixedReturns", leads: false },
      { basis: "simulation", leads: false },
    ]);
    const k = byKey(envelope);
    expect(k["planSettings.withdrawalsStart"]?.[0]).toMatchObject({
      value: 2031,
      ages: [
        { person: { untrusted: "Alex" }, age: 65 },
        { person: { untrusted: "Sam" }, age: 62 },
      ],
    });
    expect(k["planSettings.salaryRaise"]?.map((f) => f.display)).toEqual([
      "3.0%",
      "follows inflation",
    ]);
    expect(k["planSettings.spendingRaise"]?.[0]?.display).toBe(
      "follows inflation",
    );
    expect(k["planSettings.returnTableRow"]).toMatchObject([
      { display: "7.00%", row: "Age 60", shownOn: { page: "Settings" } },
      { display: "5.00%", row: "Age 66" },
    ]);
    expect(k["planSettings.strategy"]?.[0]?.display).toBe(
      "Guardrails (Guyton-Klinger)",
    );
    expect(k["planSettings.strategySwitch"]?.length).toBe(1);
    expect(k["planSettings.filingStatus"]?.[0]?.display).toBe(
      "Married filing jointly",
    );
    expect(k["planSettings.glidePath"]?.[0]?.display).toBe("Conservative");
    expect(k["planSettings.simulationCentre"]?.[0]?.display).toBe(
      "Your glide path's own returns",
    );
    expect(k["planSettings.mixWeight"]).toMatchObject([
      { display: "60%", row: { untrusted: "Stocks" } },
      { display: "40%", row: { untrusted: "Bonds" } },
    ]);
    expect(k["planSettings.inflationSpread"]?.[0]?.display).toBe("1.0%");
  });

  it("names what the Simulation centres on: Money Guy's own rates, or the household's table", async () => {
    const centreOn = async (preset: "conservative" | "moneyGuy") => {
      const inputs = { ...peek.inputs!, preset, centred: true };
      const reading = planSettingsReadingOf(baseline, { ...peek, inputs });
      const k = byKey(await envelopeFor(reading));
      return k["planSettings.simulationCentre"]?.[0]?.display;
    };
    expect(await centreOn("moneyGuy")).toBe(
      "Yearly rates based on Money Guy's",
    );
    expect(await centreOn("conservative")).toBe("Your growth rate table");
  });

  it("carries when Retirement money runs out, each account emptied and year 1's budget", async () => {
    const k = byKey(await envelopeFor(planSettingsReadingOf(baseline, peek)));
    expect(k["planSettings.runsOut"]?.[0]).toMatchObject({
      value: 2050,
      ages: [{ age: 84 }, { age: 81 }],
    });
    expect(k["planSettings.accountEmptied"]).toMatchObject([
      { value: 2045, ages: [{ age: 79 }, { age: 76 }], row: "401k Trad" },
      { value: 2049, row: "401k Roth" },
    ]);
    // A half year's 30,000 is 60,000 a year; five years at 3% deflate it to today's.
    expect(k["planSettings.budgetYearOneNominal"]?.[0]).toMatchObject({
      value: 60_000,
      dollars: { yearOf: 2031 },
    });
    expect(k["planSettings.budgetYearOne"]?.[0]).toMatchObject({
      value: 51_756.53,
      dollars: { today: true },
    });
  });

  it("carries the first-year rate: the first retirement year's draw from savings over the balance carried in", async () => {
    const withBalances = {
      ...baseline,
      result: {
        ...baseline.result,
        projectionByYear: [
          { year: 2026, phase: "accumulation", retirementBalance: 1_000_000 },
          {
            year: 2031,
            phase: "decumulation",
            retirementBalance: 950_000,
            projectedExpenses: 60_000,
            ssIncome: 10_000,
          },
        ],
      },
    } as unknown as PlanSettingsBaseline;
    const k = byKey(
      await envelopeFor(planSettingsReadingOf(withBalances, peek)),
    );
    expect(k["planSettings.firstYearRate"]?.[0]).toMatchObject({
      value: 0.05,
      display: "5.0%",
    });
    // No balance carried in: the rate is left out, never shown as 0.
    const none = byKey(
      await envelopeFor(planSettingsReadingOf(baseline, peek)),
    );
    expect(none["planSettings.firstYearRate"]).toBeUndefined();
  });

  it("writes a strategy's multiplier as Settings does, never rounded to a whole number", async () => {
    const rmd = {
      ...baseline,
      settings: { ...settings, withdrawalStrategy: "rmd_spending" },
    } as unknown as PlanSettingsBaseline;
    const k = byKey(await envelopeFor(planSettingsReadingOf(rmd, peek)));
    expect(k["planSettings.strategyNumber"]?.[0]?.display).toMatch(
      /^\d+(\.\d+)?x$/,
    );
  });

  it("carries the run's notes and the Projection's warnings as notes, in that order", async () => {
    const warned = {
      ...baseline,
      notes: ["A setup note"],
      warnings: ["A Projection warning"],
    } as unknown as PlanSettingsBaseline;
    const reading = planSettingsReadingOf(warned, peek);
    const envelope = await envelopeFor(reading);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(reading.notes).toEqual(["A setup note", "A Projection warning"]);
    expect(envelope.notes).toHaveLength(2);
  });

  it("says whose Social Security isn't entered, once, though the run and the Projection both say it", () => {
    const missing = {
      ...baseline,
      perPersonSettings: [
        { ...people[0], socialSecurityPia: "0.00" },
        { ...people[1], socialSecurityPia: null },
      ],
    } as unknown as PlanSettingsBaseline;
    const mark = planSettingsReadingOf(missing, peek).socialSecurityMark;
    expect(mark).toMatch(/^Social Security not entered for Sam,/);
    const twice = {
      ...missing,
      notes: [mark],
      warnings: [mark],
    } as unknown as PlanSettingsBaseline;
    expect(planSettingsReadingOf(twice, peek).notes).toEqual([mark]);
    expect(planSettingsReadingOf(baseline, peek).socialSecurityMark).toBeNull();
  });

  it("under a raise strategy, carries the budget's buying power in the plan's last year", async () => {
    const k = byKey(await envelopeFor(planSettingsReadingOf(toEnd, ran)));
    // 25 years from 2031 to 2056 at a 2% raise under 3% inflation: (1.02 / 1.03)^25 = 0.78356.
    expect(k["planSettings.budgetBuyingPower"]?.[0]).toMatchObject({
      value: expect.closeTo(0.78356, 4) as number,
      display: "78%",
      shownOn: { page: "Recommendations", card: "What to Do" },
    });
    expect(k["planSettings.budgetBuyingPowerYear"]?.[0]).toMatchObject({
      value: 2056,
      ages: [{ age: 90 }, { age: 87 }],
    });
  });

  it("counts from the first retirement year that spends, as the budget's year 1", async () => {
    // Retired on the last day of 2031 (nothing spent that year): from 2032, 24 years to 2056.
    const lateRetire = {
      ...toEnd,
      result: {
        ...toEnd.result,
        projectionByYear: [
          { year: 2026, age: 60, phase: "accumulation" },
          { year: 2031, age: 65, phase: "decumulation", proRateFraction: 0 },
          { year: 2032, age: 66, phase: "decumulation", proRateFraction: 1 },
          { year: 2056, age: 90, phase: "decumulation", proRateFraction: 1 },
        ],
      },
    } as unknown as PlanSettingsBaseline;
    const reading = planSettingsReadingOf(lateRetire, ran);
    expect(reading.simulation?.budgetBuyingPower).toMatchObject({
      share: expect.closeTo((1.02 / 1.03) ** 24, 10) as number,
      from: { year: 2032 },
      to: { year: 2056 },
    });
    expect(reading.fixed?.budgetYearOne?.year).toBe(2032);
  });

  it("carries the deepest cut once run, and names the run when it hasn't", async () => {
    const k = byKey(await envelopeFor(planSettingsReadingOf(toEnd, ran)));
    expect(k["planSettings.deepestCut"]?.[0]?.display).toBe("38%");
    const notRun = await envelopeFor(planSettingsReadingOf(toEnd, peek));
    expect(byKey(notRun)["planSettings.deepestCut"]).toBeUndefined();
    expect(notRun.missing.map((m) => [m.key, m.status])).toEqual([
      ["deepestCut", "notRun"],
    ]);
  });

  it("a strategy sized from the balance has the raise and the budget's buying power, set apart from its spending, and no cut", async () => {
    const own = {
      ...ran,
      inputs: { ...ran.inputs!, withdrawalStrategy: "constant_percentage" },
    };
    const raised = {
      ...toEnd,
      settings: {
        ...settings,
        withdrawalStrategy: "constant_percentage",
        spendingRaise: "0.02",
      },
    } as unknown as PlanSettingsBaseline;
    const reading = planSettingsReadingOf(raised, own);
    expect(reading.simulation?.budgetBuyingPower?.spendingApart).toEqual({
      strategy: "Constant Percentage",
      use: "reference",
    });
    const envelope = await envelopeFor(reading);
    const k = byKey(envelope);
    expect(k["planSettings.spendingRaise"]?.[0]?.display).toBe("2.0%");
    expect(k["planSettings.budgetBuyingPower"]?.[0]?.display).toBe("78%");
    expect(k["planSettings.budgetBuyingPowerYear"]?.[0]?.value).toBe(2056);
    expect(k["planSettings.deepestCut"]).toBeUndefined();
    expect(envelope.missing).toEqual([]);
  });

  it("with no return rate, names the Projection's setup only: the Simulation has no inputs", async () => {
    const reading = planSettingsReadingOf(
      { result: null, notConfigured: "no_return_rate" },
      { inputs: null },
    );
    const envelope = await envelopeFor(reading);
    expect(envelope.answers).toEqual([]);
    expect(envelope.missing.map((m) => m.key)).toEqual(["projection"]);
  });

  it("names a missing Projection and a Simulation that isn't set up", async () => {
    const reading = planSettingsReadingOf(
      { result: null, notConfigured: "no_return_rate" },
      { inputs: null, notConfigured: "no_asset_classes" },
    );
    const envelope = await envelopeFor(reading);
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.answers).toEqual([]);
    expect(envelope.missing.map((m) => [m.key, m.status])).toEqual([
      ["projection", "notSetUp"],
      ["simulation", "notSetUp"],
    ]);
  });
});
