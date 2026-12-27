/**
 * Answer key: each projection year is priced on its own tax year's tables.
 * With 2026 and 2027 both stored and the clock in 2026, the 2026
 * row reads the 2026 tables and the 2027 row the 2027 ones; years after the
 * newest grow from it. IRS limits likewise: the 2026 row's limit is 2026's,
 * the 2027 row's is 2027's, and 2028's is 2027's grown one year at the
 * plan's limit growth.
 *
 * Households are the baseline's engine-ledger H3 and H7 and the hand
 * worksheet's H1 (tests/baseline), seeded on the same clock (2026-03-07,
 * so year 0 is 10 months: spending and Social Security × 10/12, the tax
 * figured on those amounts with the whole standard deduction, as the
 * engine's year 0 does). Every expected figure is worked by hand:
 *
 * - 2026: Rev. Proc. 2025-32 § 4.01 (10% to 12,400 Single, 24,800 MFJ;
 *   12% above) and § 4.14 (basic deduction 16,100 Single, 32,200 MFJ;
 *   65+ add-on 2,050 unmarried, 1,650 married). The 2026 Pub 15-T tables
 *   Ledgr prices with are those brackets shifted by the W-4 line 1g amount.
 * - 2027: Rev. Proc. 2026-35 (deduction 16,600 + 2,100 Single).
 * - Taxable Social Security: IRC 86 (Single 25,000/34,000, MFJ
 *   32,000/44,000; 85% leg past the second base).
 * - Limits: Notice 2025-67 (2026 402(g) 24,500), Notice 2026-66 (2027
 *   25,500).
 * - The OBBBA senior deduction (IRC 151(d)(5)(C)): 6,000 a 65+ person in
 *   both years, each MAGI under 75,000 Single, 150,000 MFJ.
 */
import "./setup-mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestCaller } from "./setup-app";
import { seedHousehold, type Caller, type Household } from "../baseline/seed";
import { LEDGER_HOUSEHOLDS } from "../baseline/households-ledgers";
import { REVIEWED_HOUSEHOLDS } from "../baseline/households-reviewed";
import { cents } from "../fixtures/answer-key";

/** The baseline's clock: 2026-03-07, noon in Chicago. */
const NOW = new Date("2026-03-07T18:00:00.000Z");
/** The hand-worked figures round once at the end; the engine rounds each step. */
const HAND_WORKED = 0.01;

function householdNamed(list: Household[], key: string): Household {
  const h = list.find((x) => x.key === key);
  if (!h) throw new Error(`no household ${key}`);
  return h;
}

/** The household's projection rows, by calendar year. */
function projectionOf(h: Household) {
  let rows: Promise<Map<number, Record<string, unknown>>>;
  let close: () => void = () => {};
  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    const t = await createTestCaller();
    close = t.cleanup;
    const caller: Caller = t.caller;
    const ids = await seedHousehold(caller, h);
    rows = caller.projection
      .computeProjection({
        selection: {
          contribution: ids.contributionProfile,
          salary: ids.salaryProfile,
        },
      })
      .then((r) => {
        const years = r.result?.projectionByYear ?? [];
        return new Map(
          years.map((y): [number, Record<string, unknown>] => [
            y.year,
            Object.fromEntries(Object.entries(y)),
          ]),
        );
      });
    await rows;
  }, 60_000);
  afterAll(() => {
    close();
    vi.useRealTimers();
  });
  return async (year: number) => {
    const row = (await rows).get(year);
    if (!row) throw new Error(`${h.key}: no ${year} row`);
    return row;
  };
}

const num = (row: Record<string, unknown>, key: string) => {
  const v = row[key];
  if (typeof v !== "number") throw new Error(`no number at ${key}`);
  return v;
};

/** A decumulation row's tax figures. */
async function taxFigures(
  row: (year: number) => Promise<Record<string, unknown>>,
  year: number,
) {
  const r = await row(year);
  return {
    standardDeduction: num(r, "standardDeduction"),
    totalTraditionalWithdrawal: num(r, "totalTraditionalWithdrawal"),
    taxCost: num(r, "taxCost"),
    taxableSS: num(r, "taxableSS"),
  };
}

describe("answer key: each year on its own tax year", () => {
  /**
   * H7: Single, born 1956-01-15, retired at 70 in 2026, Traditional IRA
   * only, Social Security 1,666.67 a month, spending 4,166.67 a month.
   * 2026 (10 months): Social Security S = 16,666.70, need after tax
   * 41,666.70 − 16,666.70 = 25,000.00. Deduction 16,100 + 2,050 + 6,000
   * = 24,150. Draw W: provisional W + 8,333.35 is between 25,000 and
   * 34,000, so taxable SS = 0.5(W + 8,333.35 − 25,000) = 0.5W −
   * 8,333.325; taxable income 1.5W − 32,483.325, under 12,400, so tax =
   * 0.15W − 3,248.3325. W − tax = 25,000: W = 21,751.6675 / 0.85 =
   * 25,590.20; tax 590.20; taxable SS 4,461.77.
   */
  describe("tyr/H7-2026 [TAX-23]", () => {
    const row = projectionOf(householdNamed(LEDGER_HOUSEHOLDS, "el-h7"));
    it("tyr/H7-2026 [TAX-23] the 2026 row reads 2026's tables", async () => {
      cents(
        await taxFigures(row, 2026),
        {
          standardDeduction: 24_150,
          totalTraditionalWithdrawal: 25_590.2,
          taxCost: 590.2,
          taxableSS: 4_461.77,
        },
        HAND_WORKED,
      );
    });
    // The 2027 row reads 2027: 16,600 + 2,100 + the 6,000 senior deduction.
    it("tyr/H7-2027 [TAX-23] the 2027 row reads 2027's deduction", async () => {
      cents((await taxFigures(row, 2027)).standardDeduction, 24_700);
    });
  });

  /**
   * H3: MFJ, born 1954 and 1960 (72 and 66 in 2026, both 65+), Social
   * Security 2,833.33 and 1,833.33 a month, spending 9,166.67 a month.
   * 2026 (10 months): S = 46,666.60, need after tax 91,666.70 − 46,666.60
   * = 45,000.10. Deduction 32,200 + 2 × 1,650 + 2 × 6,000 = 47,500.
   * Taxable SS = 0.85(W + 23,333.30 − 44,000) + 6,000 = 0.85W −
   * 11,566.695; taxable income 1.85W − 59,066.695, past 24,800, so tax =
   * 2,480 + 0.12(1.85W − 83,866.695) = 0.222W − 7,584.0034. W − tax =
   * 45,000.10: W = 37,416.0966 / 0.778 = 48,092.67; tax 3,092.57; taxable
   * SS 29,312.07.
   */
  describe("tyr/H3-2026 [TAX-23]", () => {
    const row = projectionOf(householdNamed(LEDGER_HOUSEHOLDS, "el-h3"));
    it("tyr/H3-2026 [TAX-23] the 2026 row reads 2026's tables", async () => {
      cents(
        await taxFigures(row, 2026),
        {
          standardDeduction: 47_500,
          totalTraditionalWithdrawal: 48_092.67,
          taxCost: 3_092.57,
          taxableSS: 29_312.07,
        },
        HAND_WORKED,
      );
    });
  });

  /**
   * Worksheet H1: Single, 26, a 401(k) at 6% of 58,000; no limit growth set,
   * so limits grow at the plan's 3% inflation. The 401(k) slot's IRS limit:
   * 2026 24,500 (Notice 2025-67), 2027 25,500 (Notice 2026-66), 2028
   * 25,500 × 1.03 = 26,265.
   */
  describe("tyr/WS1-limits [LIM-27]", () => {
    const row = projectionOf(householdNamed(REVIEWED_HOUSEHOLDS, "ws-h1"));
    const limitIn = async (year: number) => {
      const slots = (await row(year)).slots;
      expect(Array.isArray(slots), `${year}: slots`).toBe(true);
      // The worksheet's one limited payroll account; the IRA slot follows.
      const slot: unknown = Array.isArray(slots) ? slots[0] : undefined;
      if (!slot || typeof slot !== "object" || !("irsLimit" in slot))
        throw new Error(`${year}: no first slot`);
      return Number(slot.irsLimit);
    };
    it("tyr/WS1-limits [LIM-27] each year's limit is its own year's", async () => {
      cents(
        {
          y2026: await limitIn(2026),
          y2027: await limitIn(2027),
          y2028: await limitIn(2028),
        },
        { y2026: 24_500, y2027: 25_500, y2028: 26_265 },
      );
    });
  });
});
