/**
 * savingsRateReadingOf resolves the match and Portfolio switches as the pages' switches read
 * them (useSavingsRateOptions, useHighIncomeHousehold), and leads with the rate they pick.
 */
import { describe, expect, it } from "vitest";
import { savingsRateReadingOf } from "@/lib/pure/contributions/savings-rate-reading";

/** A person with `compensation` this year, saving `own` to Retirement and getting `match`. */
function person(
  id: number,
  salary: number,
  compensation: number,
  own: number,
  match: number,
) {
  const view = {
    retirementWithoutMatch: own,
    retirementWithMatch: own + match,
    portfolioWithoutMatch: 0,
    portfolioWithMatch: 0,
    compensation,
  };
  return {
    person: { id },
    salary,
    totalCompensation: compensation,
    result: {},
    accountTypes: [],
    totals: { views: { projected: view, blended: view, ytd: view } },
  };
}

// Alex: $120,000, saves $12,000 with a $3,600 match. Sam: a $0 salary with a $50,000 bonus.
const summary = {
  people: [
    person(1, 120_000, 120_000, 12_000, 3_600),
    person(2, 0, 50_000, 0, 0),
  ],
  jointAccountTypes: [],
  unknownTypeNotes: [],
};
const projected = {
  viewMode: "projected" as const,
  people: "withPay" as const,
};

describe("savingsRateReadingOf", () => {
  it("reads a stored match value it doesn't know as counting the match, and unset Portfolio as on", () => {
    const reading = savingsRateReadingOf(
      summary,
      {
        match: "from_a_newer_ledgr",
        includePortfolio: null,
        highIncomeLine: 500_000,
      },
      projected,
    );
    expect(reading).toMatchObject({
      leads: "withMatch",
      verdict: { kind: "matchCounted" },
      switches: { excludeMatch: false, includePortfolio: true },
    });
    expect(reading.withMatch.counted.rate).toBeCloseTo(15_600 / 120_000, 10);
    expect(reading.withoutMatch.counted.rate).toBeCloseTo(0.1, 10);
  });

  it("on auto, judges the line on everyone's pay, even a person the rate leaves out", () => {
    const saved = {
      match: null,
      includePortfolio: true,
      highIncomeLine: 150_000,
    };
    const auto = savingsRateReadingOf(summary, saved, projected);
    expect(auto).toMatchObject({
      leads: "withoutMatch",
      verdict: { kind: "matchLeftOutAboveLine" },
      switches: { highIncome: true },
    });
    expect(auto.withMatch.all.compensation).toBe(120_000);
    const included = savingsRateReadingOf(summary, saved, {
      ...projected,
      match: "include",
    });
    expect(included.verdict.kind).toBe("matchCountedAboveLine");
  });

  it("above the line, a switch set to exclude is the reason, not the line", () => {
    const saved = {
      match: "exclude",
      includePortfolio: true,
      highIncomeLine: 150_000,
    };
    const stored = savingsRateReadingOf(summary, saved, projected);
    const browser = savingsRateReadingOf(
      summary,
      { ...saved, match: null },
      { ...projected, match: "exclude" },
    );
    for (const reading of [stored, browser])
      expect(reading).toMatchObject({
        leads: "withoutMatch",
        verdict: { kind: "matchLeftOut" },
        switches: { highIncome: true },
      });
  });

  it("counts a $0-salary job only for the dashboard's people", () => {
    const saved = {
      match: "include",
      includePortfolio: true,
      highIncomeLine: 500_000,
    };
    const card = savingsRateReadingOf(summary, saved, {
      ...projected,
      people: "withJob",
    });
    expect(card.withMatch.all.compensation).toBe(170_000);
  });

  it("with no pay, leads with no rate", () => {
    const reading = savingsRateReadingOf(
      { people: [], jointAccountTypes: [], unknownTypeNotes: [] },
      { match: null, includePortfolio: null, highIncomeLine: 200_000 },
      projected,
    );
    expect(reading).toMatchObject({
      leads: "none",
      verdict: { kind: "noPay" },
    });
  });
});
