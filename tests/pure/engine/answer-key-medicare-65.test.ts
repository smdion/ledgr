/**
 * Answer key, retirement: the year someone turns 65. The IRMAA surcharge
 * counts their Medicare months only.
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
 * - Owner design: a retirement year is charged for its retired months only.
 */
import { describe, it } from "vitest";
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
