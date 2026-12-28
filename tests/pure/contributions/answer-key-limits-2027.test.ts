/**
 * Answer key: contribution limits in 2027, worked by hand from the 2027
 * notices, never read from `src/`. The functions are fed the shipped tax
 * data (`tax-data/us-federal/2027.json`, as installs read it), so a wrong
 * figure these cases read fails here as well as in
 * `tests/config/irs-contribution-limits.test.ts`.
 *
 * The figures the working below uses:
 *   402(g)(1) deferral limit       25,500  (Notice 2026-66 p. 1)
 *   414(v)(2)(B)(i) catch-up        8,500  (p. 1)
 *   414(v)(2)(E)(i) 60–63          11,750  (pp. 1–2)
 *   415(c)(1)(A) annual additions  75,000  (p. 1)
 *   401(a)(17) compensation cap   375,000  (p. 2)
 *   IRA 219(b)(5)(A), (B)(ii)  7,500, 1,100 (p. 3)
 *   Roth phase-out, Single 158,000 to 173,000 (p. 4)
 *   HSA family 9,000 (Rev. Proc. 2026-24 § 3.01(1)); catch-up 1,000
 *     (IRC 223(b)(3)(B))
 *
 * Ages are the age reached by Dec 31, 2027 (IRC 414(v)(5)(A)).
 */
import { describe, it } from "vitest";
import { capContributionsByLimitGroup } from "@/lib/pure/contributions/contribution-caps";
import type { CapRow } from "@/lib/pure/contributions/contribution-caps.types";
import { rothIraAllowed } from "@/lib/pure/contributions/roth-ira-judge";
import { megaBackdoorRoom } from "@/lib/pure/advice/milestones/input";
import { computeGroupedEmployerMatch } from "@/lib/pure/contributions/employer-match";
import { taxDataLimitMap } from "../../helpers/tax-data";
import { cents } from "../../fixtures/answer-key";

const YEAR = 2027;

/** The shipped 2027 `contribution_limits`, keyed by limit type. */
const limits: Record<string, number> = Object.fromEntries(
  [...taxDataLimitMap()]
    .filter(([key]) => key.startsWith(`${YEAR}:`))
    .map(([key, value]) => [key.slice(5), value]),
);

/** One row, far over any limit, for a person `age` on Dec 31 paid
 *  `wages`, capped: the most the cap pass lets in. */
function capped(
  row: Pick<CapRow, "accountType"> & Partial<CapRow>,
  age: number,
  wages = 500_000,
) {
  const r: CapRow = {
    id: 1,
    personId: 1,
    hsaCoverageType: null,
    employeeAnnual: 100_000,
    employerAnnual: 0,
    reducesCompensation: false,
    ...row,
  };
  return capContributionsByLimitGroup([r], {
    taxYear: YEAR,
    filingStatus: "Single",
    limits,
    people: [{ id: 1, birthYear: YEAR - age, wages }],
  }).byRow.get(1)!;
}

/** 415(c) room left beside a person's deferrals and employer money. */
function megaRoom(pay: number, deferrals: number, employer: number): number {
  const [r] = megaBackdoorRoom(
    [
      {
        name: "P",
        compensation: pay,
        accountTypes: [
          {
            categoryKey: "401k",
            employeeContrib: deferrals,
            employerMatch: employer,
          },
        ],
      },
    ],
    limits,
  );
  if (r?.room == null) throw new Error("mega room not known");
  return r.room;
}

describe("limits: 2027", () => {
  it("limits/Y27-1 [LIM-03] deferrals at 52 (2027, pay 500,000): 34,000", () => {
    // 402(g)(1) 25,500 + 414(v)(2)(B)(i) 8,500 = 34,000.
    cents(capped({ accountType: "401k" }, 52).cappedAnnual, 34_000);
  });

  it("limits/Y27-2 [LIM-04] deferrals at 61, in place of the age-50 catch-up (2027): 37,250", () => {
    // 25,500 + 414(v)(2)(E)(i) 11,750 = 37,250 (not 25,500 + 8,500 + 11,750).
    cents(capped({ accountType: "401k" }, 61).cappedAnnual, 37_250);
  });

  it("limits/Y27-3 [LIM-17] mega room (2027, 45, pay 300,000, deferrals 25,500, employer 15,000): 34,500", () => {
    // 415(c)(1)(A) 75,000 − (25,500 + 15,000) = 34,500.
    cents(megaRoom(300_000, 25_500, 15_000), 34_500);
  });

  it("limits/Y27-4 [LIM-18] match on min(pay, 401(a)(17)) (2027, pay 400,000, 100% up to 6%): 22,500", () => {
    // 6% × 375,000 = 22,500 (on all of pay it would be 24,000).
    const match = computeGroupedEmployerMatch(
      [
        {
          id: 1,
          jobId: 1,
          personId: 1,
          performanceAccountId: null,
          accountType: "401k",
          parentCategory: "Retirement",
          annual: 25_500,
          contributionMethod: "fixed_annual",
          salary: 400_000,
          employerMatchType: "percent_of_contribution",
          employerMatchValue: 100,
          employerMatchRate: null,
          employerMaxMatchPct: 0.06,
          employerMatchTaxTreatment: "pre_tax",
          deferralRoomShare: null,
        },
      ],
      limits,
    ).get(1)!.matchAnnual;
    cents(match, 22_500);
  });

  it("limits/Y27-5 [LIM-11] IRA catch-up (2027, 50, pay 100,000): 8,600", () => {
    // 219(b)(5)(A) 7,500 + (B)(ii) 1,100 = 8,600.
    cents(
      capped({ accountType: "ira", employeeAnnual: 20_000 }, 50, 100_000)
        .cappedAnnual,
      8_600,
    );
  });

  it("limits/Y27-6 [LIM-12] Roth IRA halfway through the 2027 Single range (45, MAGI 165,500): 3,750", () => {
    // Worksheet 2-2 (Pub 590-A): 7,500 × (165,500 − 158,000) / 15,000 =
    // 3,750 off; 7,500 − 3,750 = 3,750, already a multiple of 10.
    const base = capped(
      { accountType: "ira", employeeAnnual: 0 },
      45,
      300_000,
    ).maxEmployee!;
    const range = {
      start: limits.roth_ira_phaseout_start_single!,
      end: limits.roth_ira_phaseout_end_single!,
    };
    cents(rothIraAllowed(165_500, range, base), 3_750);
  });

  it("limits/Y27-7 [LIM-09] HSA family with the catch-up (2027, 56): 10,000", () => {
    // Rev. Proc. 2026-24 § 3.01(1) family 9,000 + 223(b)(3)(B) 1,000.
    cents(
      capped(
        {
          accountType: "hsa",
          hsaCoverageType: "family",
          employeeAnnual: 20_000,
        },
        56,
        150_000,
      ).cappedAnnual,
      10_000,
    );
  });
});
