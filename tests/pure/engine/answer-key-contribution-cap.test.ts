/**
 * Answer key: a Retirement Contribution Cap typed in Changes by year is only
 * a cap (ENG-10). Worked by hand, never read from `src/`: a year saves the
 * contributions entered for it, held to cap × pay, so a cap over the
 * contributions, or with none entered, adds nothing. Invented households
 * only, 0% return and no raises, the plan starting 2026-01-01.
 *
 * Single, born 1986 (40 in 2026), $120,000 of pay, a $50,000 brokerage,
 * spending $60,000, which the pay covers.
 */
import { describe, it } from "vitest";
import { cents } from "../../fixtures/answer-key";
import { engineHousehold } from "../../fixtures/answer-key-household";
import { savingToBrokerage } from "../fixtures/saving-specs";
import { calculateProjection } from "@/lib/pure/engine";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { buildCoastFireProfileSwitches } from "@/lib/pure/retirement/coast-fire";

const worker = (): ProjectionInput =>
  engineHousehold({
    status: "Single",
    people: [{ birthYear: 1986, job: { salary: 120_000, lastYear: 2050 } }],
    brokerage: { balance: 50_000, basis: 50_000 },
    spending: 60_000,
    endYear: 2055,
  });

/** What `year` saves and what every account holds at its end. */
function yearOf(input: ProjectionInput, year: number) {
  const row = calculateProjection(input).projectionByYear.find(
    (y) => y.year === year,
  );
  if (row?.phase !== "accumulation") throw new Error(`${year} isn't working`);
  return { saved: row.totalEmployee, balance: row.allAccountsBalance };
}

const capped = (input: ProjectionInput, rate: number): ProjectionInput => ({
  ...input,
  accumulationOverrides: [{ year: 2027, contributionRate: rate }],
});

describe("answer key: a retirement contribution cap is only a cap", () => {
  it("engine/ENG10-CAP-1 [ENG-10] with no contribution entered, a 15% cap saves nothing", () => {
    const { saved, balance } = yearOf(capped(worker(), 0.15), 2027);
    cents({ saved, balance }, { saved: 0, balance: 50_000 });
  });

  it("engine/ENG10-CAP-2 [ENG-10] 10% entered: a 15% cap changes nothing, a 5% cap holds it to 5%", () => {
    // 10% × 120,000 = 12,000 a year; 5% × 120,000 = 6,000 from 2027.
    const saver = savingToBrokerage(worker(), 0.1);
    const over = yearOf(capped(saver, 0.15), 2027);
    const under = yearOf(capped(saver, 0.05), 2027);
    cents(
      {
        over: over.saved,
        overBalance: over.balance,
        under: under.saved,
        underBalance: under.balance,
      },
      {
        over: 12_000,
        overBalance: 74_000,
        under: 6_000,
        underBalance: 68_000,
      },
    );
  });

  it("engine/ENG10-CAP-3 [ENG-10] saving stopped at 42 stays stopped under a cap set earlier", () => {
    // 2026: 12,000; 2027, capped at 5%: 6,000; 2028, age 42: stopped. 50,000 + 18,000.
    const saver = capped(savingToBrokerage(worker(), 0.1), 0.05);
    const { saved, balance } = yearOf(
      { ...saver, profileSwitches: buildCoastFireProfileSwitches(saver, 42) },
      2028,
    );
    cents({ saved, balance }, { saved: 0, balance: 68_000 });
  });
});
