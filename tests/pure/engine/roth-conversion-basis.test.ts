/** A projected Roth conversion enters the receiving Roth part's tracked
 *  basis, none does before retirement, and a Roth 401(k) draw pays the 10%
 *  on converted money. */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import type {
  EngineAccumulationYear,
  EngineDecumulationYear,
  ProjectionInput,
} from "@/lib/pure/engine/types";
import type { AccountCategory } from "@/lib/config/account-types";
import { engineHouseholdFixture } from "../../fixtures/answer-key-household";
import { engineInput } from "../fixtures/engine-input";
import {
  AS_OF,
  makeInput,
  withAccountsAndSpecs,
  withRothConversions,
} from "../fixtures/engine-arbitraries";

/** Works three more years with no stored Roth basis, then retires with
 *  Roth conversions on. */
function convertingHousehold() {
  return calculateProjection(
    withRothConversions(
      withAccountsAndSpecs(
        makeInput({
          currentAge: 60,
          birthYear: AS_OF.getFullYear() - 60,
          retirementYear: AS_OF.getFullYear() + 3,
          projectionEndYear: AS_OF.getFullYear() + 12,
          annualExpenses: 50000,
          decumulationAnnualExpenses: 50000,
        }),
      ),
    ),
  ).projectionByYear;
}

/** Single, born 1976, retired: a 401(k) of 900,000 Traditional and an empty
 *  Roth part (Rule of 55 off), 300,000 brokerage to pay conversion tax,
 *  Roth conversions on, Roth drawn first. */
function inPlanConverter(): ProjectionInput {
  const fixture = engineHouseholdFixture({
    status: "Single",
    people: [{ birthYear: 1976 }],
    traditionalIra: 900_000,
    rothIra: {
      balance: 0,
      regular: 0,
      conversions: 0,
      latestConversionYear: null,
    },
    brokerage: { balance: 300_000, basis: 300_000 },
    spending: 60_000,
    endYear: 2034,
  });
  const as401k = (category: AccountCategory): AccountCategory =>
    category === "ira" ? "401k" : category;
  fixture.individualAccounts = fixture.individualAccounts!.map((ia) =>
    ia.category === "ira"
      ? {
          ...ia,
          name: "A 401k",
          category: "401k",
          accountType: "401k",
          ruleOf55ForceIneligible: true,
        }
      : ia,
  );
  const ira = fixture.startingAccountBalances.ira;
  fixture.startingAccountBalances = {
    ...fixture.startingAccountBalances,
    "401k": ira,
    ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
  };
  const decumulation = fixture.decumulationDefaults;
  decumulation.withdrawalOrder = decumulation.withdrawalOrder.map(as401k);
  decumulation.withdrawalSplits = {
    ...decumulation.withdrawalSplits,
    "401k": decumulation.withdrawalSplits.ira,
    ira: 0,
  };
  decumulation.withdrawalTaxPreference = { "401k": "roth" };
  decumulation.distributionTaxRates = {
    ...decumulation.distributionTaxRates,
    enableRothConversions: true,
    rothConversionTarget: 0.22,
  };
  return engineInput(fixture);
}

// Converted money is locked until 59½: the five-year clock that would free
// it isn't modelled (docs/CALCULATIONS.md RET-21).
describe("an in-plan conversion's basis and the 10% on a Roth 401(k) draw", () => {
  const years = calculateProjection(inPlanConverter()).projectionByYear.filter(
    (y): y is EngineDecumulationYear => y.phase === "decumulation",
  );
  const draws = (y: EngineDecumulationYear) => {
    const parts = y.individualAccountBalances!.filter(
      (a) => a.category === "401k",
    );
    const roth = parts.find((a) => a.roth != null)!;
    return {
      penalized: parts.reduce((s, a) => s + (a.draw?.withdrawal ?? 0), 0),
      rothBasisDrawn: roth.roth!.drawn?.basis ?? 0,
      rothDrawn: roth.draw?.withdrawal ?? 0,
    };
  };

  it("converts from the first retired year", () => {
    expect(years[0]!.year).toBe(2026);
    expect(years[0]!.rothConversionAmount).toBeGreaterThan(0);
  });

  it("before 59½ every 401(k) dollar drawn bears the 10%, converted money included, however old", () => {
    const drawing = years.filter((y) => draws(y).rothDrawn > 0);
    expect(drawing.some((y) => y.year < 2031)).toBe(true);
    expect(drawing.some((y) => y.year >= 2031)).toBe(true);
    for (const y of drawing) {
      expect(draws(y).rothBasisDrawn).toBeGreaterThan(0);
      expect(y.penaltyCost).toBeCloseTo(0.1 * draws(y).penalized, 1);
    }
  });
});

describe("projected Roth conversions and tracked basis", () => {
  const years = convertingHousehold();
  const accumulation = years.filter(
    (y): y is EngineAccumulationYear => y.phase === "accumulation",
  );
  const decumulation = years.filter(
    (y): y is EngineDecumulationYear => y.phase === "decumulation",
  );

  // Tax Buckets reads its Roth basis at the last accumulation year; no
  // conversion runs before it.
  it("the transition row's Roth parts hold no more conversion basis than was stored (none)", () => {
    const transition = accumulation.at(-1)!;
    const roth = transition.individualAccountBalances!.filter(
      (a) => a.roth != null,
    );
    expect(roth.length).toBeGreaterThan(0);
    for (const part of roth)
      expect(part.roth!.conversionBasisRemaining ?? 0).toBe(0);
  });

  it("a conversion year's Roth parts gain conversion basis", () => {
    const converting = decumulation.find((y) => y.rothConversionAmount > 0);
    expect(converting).toBeDefined();
    const gained = converting!
      .individualAccountBalances!.filter((a) => a.roth != null)
      .reduce((s, a) => s + (a.roth!.conversionBasisRemaining ?? 0), 0);
    expect(gained).toBeGreaterThan(0);
  });
});
