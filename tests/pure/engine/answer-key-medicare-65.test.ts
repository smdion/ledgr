/**
 * Answer key, retirement: the year someone turns 65. The IRMAA surcharge
 * counts their Medicare months only, and the ACA cliff still counts their
 * months before it.
 *
 * Every figure is worked by hand from the published rule, never read from
 * `src/`:
 * - 42 USC 426(a), 1395q(a)(2)(A): Medicare starts the first day of the
 *   month they turn 65 (enrolled before it). Medicare.gov: a birthday on
 *   the 1st starts it a month sooner; Ledgr doesn't read the day.
 * - 42 USC 1395r(i)(1), (3): the surcharge is on the monthly premium, for
 *   each enrolled person.
 * - CMS 2026, a month: joint first tier 95.70; joint second tier 240.40,
 *   202.90 of it Part B; Single over 205,000 (fourth tier) 529.60.
 * - IRC 36B(c)(2)(A), (B): the credit goes month by month, and a month on
 *   Medicare has none. 36B(d)(2): income is the whole year's. 2026's cliff
 *   for one is 400% × 15,650 = 62,600 (HHS 2025 guidelines).
 * - Owner design: a retirement year is charged for its retired months only.
 */
import { describe, expect, it } from "vitest";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { settleIrmaaCharge } from "@/lib/pure/engine/projection-year-handlers/irmaa-charge";
import { cents, runOneYear } from "../../fixtures/answer-key";
import { engineHousehold } from "../../fixtures/answer-key-household";
import { shippedTaxTables } from "../../helpers/tax-data";

/** 2026's retirement-year row of `input`. */
function retired2026(input: ProjectionInput) {
  const row = runOneYear(input, 2026);
  if (row.phase !== "decumulation") throw new Error("2026 isn't retired");
  return row;
}

/** `input` with each person born in the month given, in order. */
const bornIn = (input: ProjectionInput, ...months: number[]) => ({
  ...input,
  people: input.people.map((p, i) => ({ ...p, birthMonth: months[i]! })),
});

describe("answer key through the engine: IRMAA in the year of turning 65", () => {
  // ret/I11's couple: spending 220,528 draws 260,000, the joint first tier.
  const couple = (birthYears: [number, number]) => ({
    ...engineHousehold({
      status: "MFJ",
      people: birthYears.map((birthYear) => ({ birthYear })),
      traditionalIra: 5_000_000,
      spending: 220_528,
      endYear: 2027,
    }),
    enableIrmaaAwareness: true,
  });

  it("ret/M65-1 [RET-16] 65 in June 2026, a spouse of 64: 7 months × 95.70 = 669.90", () => {
    const row = retired2026(bornIn(couple([1961, 1962]), 6, 6));
    cents(row.irmaaCost, 669.9);
  });

  it("ret/M65-2 [RET-16] both turn 65, in June and October: 7 + 3 = 10 months × 95.70 = 957.00", () => {
    const row = retired2026(bornIn(couple([1961, 1961]), 6, 10));
    cents(row.irmaaCost, 957);
  });
});

describe("answer key: a part retirement year and a part Medicare year", () => {
  /** 2028's charge on 2026's income, for people turning 65 in 2028. */
  const charge = (
    filingStatus: "Single" | "MFJ",
    people: { birthMonth: number; medicarePartD?: boolean }[],
    retiredMonths: number,
  ) =>
    settleIrmaaCharge(
      {
        input: {
          filingStatus,
          irmaaOnTopOfBudget: true,
          people: people.map((p, i) => ({
            personId: i + 1,
            birthYear: 1963,
            medicarePartD: true,
            ...p,
          })),
        },
      } as never,
      {
        year: 2028,
        setup: { year: 2028, spendingShare: retiredMonths / 12 },
        tables: {
          grownIrmaaBracketsForCheck: shippedTaxTables(2026).irmaaBrackets,
        },
      } as never,
      { year: 2026, magi: 300_000, rothConversion: 0, worked: false },
    ).cost;
  const single = (birthMonth: number, retiredMonths: number) =>
    charge("Single", [{ birthMonth }], retiredMonths);

  it("ret/M65-3 [RET-16] Single at 300,000: the months from the birthday month × 529.60", () => {
    // January 12, June 7, December 1.
    cents(
      { january: single(1, 12), june: single(6, 12), december: single(12, 12) },
      { january: 6_355.2, june: 3_707.2, december: 529.6 },
    );
  });

  it("ret/M65-4 [RET-16] 65 in June, retired part of the year: the months that are both", () => {
    // Works through May: June–December, 7 months, 3,707.20 (7/12 × 7/12 of
    // a year is 2,162.53). Works through August: September–December, 4
    // months, 2,118.40. Retired from March: still June–December.
    cents(
      {
        throughMay: single(6, 7),
        throughAugust: single(6, 4),
        fromMarch: single(6, 10),
      },
      { throughMay: 3_707.2, throughAugust: 2_118.4, fromMarch: 3_707.2 },
    );
  });

  it("ret/M65-5 [RET-16] a couple, June on Part D and October off it: 7 × 240.40 + 3 × 202.90 = 2,291.50", () => {
    const people = [
      { birthMonth: 6 },
      { birthMonth: 10, medicarePartD: false },
    ];
    cents(charge("MFJ", people, 12), 2_291.5);
  });
});

describe("answer key through the engine: the ACA cliff in the year of turning 65", () => {
  // Single, one IRA. Spending 80,000 draws more than 80,000 of income,
  // over the 62,600 cliff in every case below.
  const alone = (
    birthMonth: number,
    birthYear = 1961,
    changes: Partial<ProjectionInput> = {},
  ) => {
    const h = engineHousehold({
      status: "Single",
      people: [{ birthYear }],
      traditionalIra: 2_000_000,
      spending: 80_000,
      endYear: 2027,
    });
    const input = { ...h, enableAcaAwareness: true, ...changes };
    return retired2026(bornIn(input, birthMonth)).acaStatus;
  };
  /** Work months in 2026, on pay of 200,000 a year. */
  const worked = (months: number) => ({
    currentSalary: 200_000,
    retirementYearWorkMonths: { 1: months },
  });

  it("ret/M65-6 [RET-17] retired all year: checked when a month comes before Medicare", () => {
    // 65 in June: January–May have no Medicare. 65 in January: none does.
    expect([alone(6), alone(12), alone(1), alone(6, 1960)]).toEqual([
      "lost",
      "lost",
      "not_checked",
      "not_checked",
    ]);
  });

  it("ret/M65-7 [RET-17] 65 in June, retired mid-year: checked when a retired month comes before June", () => {
    // Works through April: May is retired and before Medicare. Works
    // through May: Medicare covers every retired month.
    expect([alone(6, 1961, worked(4)), alone(6, 1961, worked(5))]).toEqual([
      "lost",
      "not_checked",
    ]);
  });

  it("ret/M65-8 [RET-17] a plan that starts retired in July: the whole tax year counts, January–May included", () => {
    // Income is the whole year's, so later draws can cost the credit of
    // the months already gone.
    const july = { asOfDate: new Date(Date.UTC(2026, 6, 1, 12)) };
    expect(alone(6, 1961, july)).toBe("lost");
  });

  it("ret/M65-9 [RET-17] a job still held on the plan's day, no whole month of it left: the months before were worked", () => {
    // June 20, last day June 30, 65 in June: January–May were worked, and
    // July–December are on Medicare.
    const june = {
      asOfDate: new Date(Date.UTC(2026, 5, 20, 12)),
      ...worked(0),
    };
    // December 20, last day December 31, born 1966: worked all year.
    const december = {
      asOfDate: new Date(Date.UTC(2026, 11, 20, 12)),
      ...worked(0),
    };
    expect([alone(6, 1961, june), alone(6, 1966, december)]).toEqual([
      "not_checked",
      "not_checked",
    ]);
  });

  it("ret/M65-10 [RET-17] 60, worked through December: no month without the job, not checked; through November: checked", () => {
    expect([alone(6, 1966, worked(12)), alone(6, 1966, worked(11))]).toEqual([
      "not_checked",
      "lost",
    ]);
  });
});
