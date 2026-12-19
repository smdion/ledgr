/**
 * savingsRateReadingOf resolves the match and Portfolio switches as the pages' switches read
 * them (useSavingsRateChoices), counts the people with a current job, leads with the rate the
 * switches pick, and judges that rate against the Financial Checkup's bars.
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
  hasJob = true,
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
    result: hasJob ? {} : null,
    accountTypes: [],
    totals: { views: { projected: view, blended: view, ytd: view } },
  };
}

// Alex: $120,000, saves $12,000 with a $3,600 match. Sam: a current job at a $0 salary with a
// $50,000 bonus. Pat: no current job, $5,000 saved from last year's pay.
const summary = {
  people: [
    person(1, 120_000, 120_000, 12_000, 3_600),
    person(2, 0, 50_000, 0, 0),
    person(3, 0, 0, 5_000, 0, false),
  ],
  jointAccountTypes: [],
  unknownTypeNotes: [],
};
const projected = { viewMode: "projected" as const };
const included = {
  match: "include",
  includePortfolio: true,
  highIncomeLine: 500_000,
  bars: null,
};

describe("savingsRateReadingOf", () => {
  it("reads a stored match value it doesn't know as counting the match, and unset Portfolio as on", () => {
    const reading = savingsRateReadingOf(
      summary,
      { ...included, match: "from_a_newer_ledgr", includePortfolio: null },
      projected,
    );
    expect(reading).toMatchObject({
      people: "withJob",
      leads: "withMatch",
      verdict: { kind: "matchCounted" },
      switches: { excludeMatch: false, includePortfolio: true },
    });
    expect(reading.withMatch.counted.rate).toBeCloseTo(15_600 / 170_000, 10);
    expect(reading.withoutMatch.counted.rate).toBeCloseTo(12_000 / 170_000, 10);
  });

  it("on auto, judges the line on everyone's pay; a browser's auto reads the same", () => {
    const saved = { ...included, match: null, highIncomeLine: 150_000 };
    const auto = savingsRateReadingOf(summary, saved, projected);
    expect(auto).toMatchObject({
      leads: "withoutMatch",
      verdict: { kind: "matchLeftOutAboveLine" },
      switches: { highIncome: true },
    });
    const browserAuto = savingsRateReadingOf(
      summary,
      { ...saved, match: "include" },
      { ...projected, match: "auto" },
    );
    expect(browserAuto.verdict.kind).toBe("matchLeftOutAboveLine");
    const browserInclude = savingsRateReadingOf(summary, saved, {
      ...projected,
      match: "include",
    });
    expect(browserInclude.verdict.kind).toBe("matchCountedAboveLine");
  });

  it("above the line, a switch set to exclude is the reason, not the line", () => {
    const saved = { ...included, match: "exclude", highIncomeLine: 150_000 };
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

  it("counts a current job at a $0 salary, and leaves out a person with no current job", () => {
    const reading = savingsRateReadingOf(summary, included, projected);
    expect(reading.withMatch.all.compensation).toBe(170_000);
    expect(reading.withoutMatch.all.total).toBe(12_000);
  });

  it("counts ended jobs' pay beside the joint cards for the household, not for one person or Projected", () => {
    const withEnded = { ...summary, jointEndedPay: 10_000 };
    const payIn = (choices: Parameters<typeof savingsRateReadingOf>[2]) =>
      savingsRateReadingOf(withEnded, included, choices).withMatch.counted
        .compensation;
    expect(payIn({ viewMode: "ytd" })).toBe(180_000);
    expect(payIn({ viewMode: "blended" })).toBe(180_000);
    expect(payIn(projected)).toBe(170_000);
    expect(payIn({ viewMode: "ytd", people: { personId: 1 } })).toBe(120_000);
  });

  it("gives each person's own rate, on the side that leads", () => {
    const withMatch = savingsRateReadingOf(summary, included, projected);
    const alex = withMatch.perPerson.find((p) => p.personId === 1);
    expect(alex?.rate).toBeCloseTo(15_600 / 120_000, 10);
    const without = savingsRateReadingOf(
      summary,
      { ...included, match: "exclude" },
      projected,
    );
    expect(without.perPerson.find((p) => p.personId === 1)?.rate).toBe(0.1);
    expect(without.perPerson.map((p) => p.personId)).toEqual([1, 2, 3]);
  });

  it("judges the leading rate against the stored bars, as a string or a list", () => {
    // With the match: 15,600 / 170,000 = 9.2%.
    const level = (bars: unknown) =>
      savingsRateReadingOf(summary, { ...included, bars }, projected).verdict;
    expect(level(null)).toMatchObject({ level: "red", bars: [0.25, 0.15] });
    expect(level("[0.09, 0.05]")).toMatchObject({
      level: "green",
      bars: [0.09, 0.05],
    });
    expect(level([0.2, 0.09]).level).toBe("yellow");
    // A null bar is the default's; an unreadable value is the default.
    expect(level([null, 0.09])).toMatchObject({
      level: "yellow",
      bars: [0.25, 0.09],
    });
    expect(level("not json").bars).toEqual([0.25, 0.15]);
    expect(level([0.2]).bars).toEqual([0.25, 0.15]);
  });

  it("with no pay, leads with no rate", () => {
    const reading = savingsRateReadingOf(
      { people: [], jointAccountTypes: [], unknownTypeNotes: [] },
      { ...included, match: null, includePortfolio: null },
      projected,
    );
    expect(reading).toMatchObject({
      leads: "none",
      verdict: { kind: "noPay", level: "red" },
    });
  });

  it("with no check paid yet this year, says so in Year to date only", () => {
    const alex = person(1, 120_000, 120_000, 12_000, 3_600);
    const { views } = alex.totals;
    const unpaid = {
      ...alex,
      totals: {
        views: { ...views, ytd: { ...views.ytd, compensation: 0 } },
      },
    };
    const read = (viewMode: "ytd" | "blended") =>
      savingsRateReadingOf({ ...summary, people: [unpaid] }, included, {
        viewMode,
      });
    expect(read("ytd")).toMatchObject({
      leads: "none",
      verdict: { kind: "noPayYet" },
      perPerson: [{ noPayYet: true }],
    });
    expect(read("blended")).toMatchObject({
      leads: "withMatch",
      verdict: { kind: "matchCounted" },
      perPerson: [{ noPayYet: false }],
    });
  });
});
