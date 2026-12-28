/**
 * What a year's close keeps of each reading: the values as the page gave them, a missing part
 * with its reason, and never a zero for something Ledgr doesn't know.
 */
import { describe, expect, it } from "vitest";
import {
  recordedMatchTerms,
  recordedTakeHome,
  recordedTargetMix,
  recordedVerdict,
  yearGetsCloseRecord,
  type MatchRow,
  type YearPay,
} from "@/lib/pure/net-worth/year-close-record";
import { planVerdictReadingOf } from "@/lib/pure/retirement/plan-verdict-reading";
import { planVerdictReadingFor } from "../../fixtures/plan-verdict-reading";

const NOT_RUN = { status: "notRun" } as const;
const NOT_SET_UP = { status: "notRecorded", reason: "notSetUp" };

describe("yearGetsCloseRecord", () => {
  it.each([
    [2027, true],
    [2026, true],
    [2025, false],
    [2028, false],
  ])("a close of %i in 2027: %s", (year, kept) => {
    expect(yearGetsCloseRecord(year, 2027)).toBe(kept);
  });
});

describe("recordedVerdict", () => {
  it("keeps both halves, with the run's preset and each failure's year and reason", () => {
    const ran = {
      status: "ran",
      ranAt: "2026-01-01T00:00:00Z",
      preset: "default",
    } as const;
    const reading = planVerdictReadingFor(80, 0.87, ["A figure is left out"]);
    expect(recordedVerdict(reading, ran)).toEqual({
      status: "recorded",
      kind: "needsAttention",
      leads: "simulated",
      notes: ["A figure is left out"],
      projection: {
        firstYear: 2026,
        endYear: 2055,
        holds: false,
        failure: { year: 2046, reason: "depleted" },
      },
      simulation: {
        successRate: 0.87,
        bar: 0.9,
        ranAt: "2026-01-01T00:00:00Z",
        preset: "default",
        failure: { year: 2048, reason: "depleted" },
      },
    });
  });

  it("before any run, keeps the Projection and says the Simulation hasn't run", () => {
    expect(
      recordedVerdict(planVerdictReadingFor(undefined, undefined), NOT_RUN),
    ).toMatchObject({
      status: "recorded",
      kind: "waitsForSimulation",
      projection: { holds: true, failure: null },
      simulation: { absent: "notRun" },
    });
  });

  it("with no Projection, isn't recorded", () => {
    const reading = planVerdictReadingOf(
      { result: null },
      { result: null, computedAt: null },
    );
    expect(recordedVerdict(reading, NOT_RUN)).toEqual(NOT_SET_UP);
  });
});

type Mix = Parameters<typeof recordedTargetMix>[0];
const mixClass = (name: string, targetPct: number | null) => ({
  number: 1,
  assetClassId: 1,
  name,
  buckets: [],
  value: 0,
  share: 0,
  drift: null,
  outsideBand: false,
  targetPct,
});
const mix = (
  glidePath: Partial<Mix["target"]["glidePath"]>,
  classes = [
    mixClass("Stocks", 0.6),
    mixClass("Bonds", 0.4),
    mixClass("Other", null),
  ],
): Mix => ({
  target: {
    age: 41,
    glidePath: {
      key: "custom",
      label: "Custom",
      mixIssue: "none",
      source: null,
      profile: { id: 1, name: "Main" },
      pickNote: null,
      ...glidePath,
    },
  },
  classes,
});

describe("recordedTargetMix", () => {
  it("keeps the glide path, the age and each class with a target", () => {
    expect(recordedTargetMix(mix({}))).toEqual({
      status: "recorded",
      glidePath: { key: "custom", label: "Custom", source: null },
      age: 41,
      classes: [
        { name: "Stocks", target: 0.6 },
        { name: "Bonds", target: 0.4 },
      ],
    });
  });

  it("isn't recorded with no profile or no target, or when the mix or the pick can't be used", () => {
    const cantBeUsed = { status: "notRecorded", reason: "cantBeUsed" };
    expect(recordedTargetMix(mix({ profile: null }))).toEqual(NOT_SET_UP);
    expect(recordedTargetMix(mix({}, [mixClass("Stocks", null)]))).toEqual(
      NOT_SET_UP,
    );
    expect(recordedTargetMix(mix({ mixIssue: "off_100" }))).toEqual(cantBeUsed);
    expect(recordedTargetMix(mix({ pickNote: "A newer path" }))).toEqual(
      cantBeUsed,
    );
  });
});

const matchRow = (overrides: Partial<MatchRow>): MatchRow => ({
  id: 1,
  jobId: 1,
  personId: 1,
  performanceAccountId: 1,
  accountType: "401k",
  subType: null,
  parentCategory: "Retirement",
  account: "Alex 401(k)",
  person: "Alex",
  employerMatchType: "percent_of_contribution",
  employerMatchValue: "50",
  employerMaxMatchPct: "0.06",
  employerMatchRate: null,
  employerMatchTaxTreatment: "pre_tax",
  ...overrides,
});
const ON = { pricedFor: "2026-12-20", complete: true };
const termsOf = (...rows: MatchRow[]) => {
  const part = recordedMatchTerms(rows, ON);
  return part.status === "recorded" ? part.accounts.map((a) => a.terms) : part;
};

describe("recordedMatchTerms", () => {
  it("keeps each account's name, person, types and terms", () => {
    expect(recordedMatchTerms([matchRow({})], ON)).toEqual({
      status: "recorded",
      ...ON,
      accounts: [
        {
          account: "Alex 401(k)",
          person: "Alex",
          accountType: "401k",
          taxTreatment: "pre_tax",
          terms: { kind: "percent", rate: 0.5, capOfPay: 0.06 },
        },
      ],
    });
  });

  it("reads the stored rate before its whole percent, no cap as none, and dollars in cents", () => {
    expect(
      termsOf(
        matchRow({ employerMatchRate: "0.6667", employerMaxMatchPct: null }),
      ),
    ).toEqual([
      { kind: "percent", rate: expect.closeTo(0.6667, 10), capOfPay: null },
    ]);
    expect(
      termsOf(
        matchRow({
          employerMatchType: "fixed_annual",
          employerMatchValue: "1200.456",
        }),
      ),
    ).toEqual([{ kind: "flat", perYear: 1200.46 }]);
  });

  it("leaves an account with no match out, and an empty list says there is none", () => {
    expect(termsOf(matchRow({ employerMatchType: "none" }))).toEqual([]);
    expect(termsOf(matchRow({ employerMatchType: null }))).toEqual([]);
  });

  it("says a match it can't read is unreadable, never a match of zero", () => {
    expect(
      termsOf(
        matchRow({ employerMatchType: "none", matchTypeUnrecognised: true }),
      ),
    ).toEqual([{ kind: "unreadable" }]);
    expect(termsOf(matchRow({ employerMatchValue: null }))).toEqual([
      { kind: "unreadable" },
    ]);
    expect(
      termsOf(
        matchRow({
          employerMatchType: "fixed_annual",
          employerMatchValue: null,
        }),
      ),
    ).toEqual([{ kind: "unreadable" }]);
  });

  it.each([
    ["a percent below zero", { employerMatchValue: "-50" }],
    ["a cap below zero", { employerMaxMatchPct: "-0.06" }],
    [
      "a yearly amount below zero",
      {
        employerMatchType: "fixed_annual" as const,
        employerMatchValue: "-300",
      },
    ],
    [
      "a rate but no yearly amount",
      {
        employerMatchType: "fixed_annual" as const,
        employerMatchValue: null,
        employerMatchRate: "0.5",
      },
    ],
  ])("says a match with %s is unreadable, not no match", (_, stored) => {
    expect(termsOf(matchRow(stored))).toEqual([{ kind: "unreadable" }]);
  });

  it("of two accounts one plan matches together, keeps the terms that count", () => {
    expect(
      termsOf(
        matchRow({ id: 2, employerMatchValue: "100" }),
        matchRow({ id: 1 }),
      ),
    ).toEqual([{ kind: "percent", rate: 0.5, capOfPay: 0.06 }]);
  });
});

type Person = YearPay["people"][number];
const person = (name: string, overrides: Partial<Person> = {}): Person => ({
  person: { name },
  job: {},
  paycheck: {},
  earnings: { gross: 100000, netRegular: 70000.001, netBonus: 5000 },
  bonusNotCounted: [],
  unpricedNotes: [],
  incompleteAccountIds: [],
  ...overrides,
});
const income = { gross: 100000, netRegular: 70000.001, netBonus: 5000 };
const pay = (
  people: Person[],
  householdIncome: YearPay["householdIncome"] = income,
) =>
  recordedTakeHome(
    {
      taxYear: 2026,
      householdIncome,
      people,
      unknownTypeNotes: ["An account isn't counted"],
    },
    "2026-12-20",
  );

describe("recordedTakeHome", () => {
  it("keeps the household's and each person's take-home in cents, as a federal-tax estimate", () => {
    expect(pay([person("Alex")])).toEqual({
      status: "recorded",
      pricedFor: "2026-12-20",
      estimate: true,
      taxes: "federal",
      taxYear: 2026,
      gross: 100000,
      regular: 70000,
      bonus: 5000,
      people: [{ person: "Alex", regular: 70000, bonus: 5000 }],
      leftOut: [],
      notes: ["An account isn't counted"],
    });
  });

  it("names each person whose pay is missing or counts part of the year, with why", () => {
    const sam = person("Sam", { paycheck: null, earnings: null });
    const kim = person("Kim", {
      yearPayNote: {},
      bonusNotCounted: ["OtherCo"],
      unpricedNotes: ["OldCo"],
      incompleteAccountIds: [3],
    });
    expect(pay([sam, kim])).toMatchObject({
      status: "recorded",
      people: [{ person: "Kim" }],
      leftOut: [
        { person: "Sam", why: ["payNotSetUp"] },
        {
          person: "Kim",
          why: [
            "startedThisYear",
            "bonusNotCounted",
            "otherJobNotPriced",
            "contributionNotSet",
          ],
        },
      ],
    });
  });

  it("with no pay at all, says whether a job lacks its pay or no one works", () => {
    const none = { paycheck: null, earnings: null };
    expect(pay([person("Alex", none)], null)).toEqual(NOT_SET_UP);
    expect(pay([person("Alex", { ...none, job: null })], null)).toEqual({
      status: "notRecorded",
      reason: "noPay",
    });
    expect(pay([], null)).toEqual({ status: "notRecorded", reason: "noPay" });
  });
});
