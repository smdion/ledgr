/**
 * One household, three rules at once: "A known payday" sets which checks are in, a once-a-year
 * amount counts in the Year-end estimate, and the IRA deduction shrinks for a plan at work. Worked
 * by hand; an invented household.
 *
 * Single, $95,000 ($3,958.33 twice a month). 10% to a 401(k), $395.83 a check. $200 a check and
 * $5,000 once a year to one brokerage. $7,500 once a year to a Traditional IRA. On June 20 the
 * 15th-and-last-day calendar has paid 11 checks (June 30 hasn't come), so 13 are left. Performance
 * holds those 11 checks' money and $3,000 in the IRA.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { SK_ACTIVE_CONTRIB_PROFILE_ID } from "@/lib/constants/settings-keys";
import { savingsPace } from "@/lib/pure/savings/savings-pace";
import { roundToCents, sumBy } from "@/lib/utils/math";
import { readsOf } from "@/server/data/request-scope";
import { contributionRouter } from "@/server/routers/contribution";
import { paycheckRouter } from "@/server/routers/paycheck";
import {
  loadLiveContributions,
  toPaceInput,
} from "@/server/services/investments/live-contributions";
import {
  createTestCallerFor,
  seedAppSetting,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
} from "./setup";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
  paycheck: paycheckRouter,
});

const TODAY = "2026-06-20";

afterEach(() => {
  vi.useRealTimers();
});

/** The household's year-end by account, on Contributions and on the Dashboard, and its tax. */
async function yearEnd(anchorPayDate: string | null) {
  vi.useFakeTimers({
    toFake: ["Date"],
    now: new Date(`${TODAY}T12:00:00`),
  });
  const t = await createTestCaller();
  const { db } = t;
  try {
    const personId = await seedPerson(db, "Alex", "1988-05-05");
    const jobId = seedJob(db, personId, {
      annualSalary: "95000",
      payPeriod: "semimonthly",
      anchorPayDate,
      w4FilingStatus: "Single",
    });
    const tracked = (
      accountType: "401k" | "ira" | "brokerage",
      soFar: string,
    ) => {
      const parentCategory =
        accountType === "brokerage" ? "Portfolio" : "Retirement";
      const account = {
        institution: "Example Bank",
        accountLabel: accountType,
        parentCategory,
      } as const;
      const id = seedPerformanceAccount(db, { ...account, accountType });
      db.insert(sqliteSchema.accountPerformance)
        .values({
          ...account,
          year: 2026,
          beginningBalance: "10000",
          totalContributions: soFar,
          employerContributions: "0",
          figuresThrough: TODAY,
          yearlyGainLoss: "0",
          endingBalance: String(10_000 + Number(soFar)),
          performanceAccountId: id,
          isActive: true,
        })
        .run();
      return id;
    };
    // 11 × 395.8333 and 11 × 200.
    const plan = tracked("401k", "4354.17");
    const ira = tracked("ira", "3000");
    const brokerage = tracked("brokerage", "2200");
    seedAppSetting(db, "performance_last_updated", `${TODAY}T12:00:00Z`);
    seedAppSetting(db, "tax_filing_status", "Single");

    const pays = (
      account: Parameters<typeof seedContributionAccount>[1],
      contributionMethod: string,
      contributionValue: string,
    ) =>
      [
        String(seedContributionAccount(db, { personId, ...account })),
        { contributionMethod, contributionValue },
      ] as const;
    const toBrokerage = {
      accountType: "brokerage",
      parentCategory: "Portfolio",
      taxTreatment: "after_tax",
      performanceAccountId: brokerage,
    } as const;
    const contributionAccounts = Object.fromEntries([
      pays(
        { accountType: "401k", jobId, performanceAccountId: plan },
        "percent_of_salary",
        "10",
      ),
      pays({ ...toBrokerage, jobId }, "fixed_per_period", "200"),
      pays(toBrokerage, "fixed_annual", "5000"),
      pays(
        { accountType: "ira", performanceAccountId: ira },
        "fixed_annual",
        "7500",
      ),
    ]);
    const contributionProfileId = seedContributionProfile(db, {
      contributionActiveFields: { contributionAccounts },
    });
    const active = {
      key: SK_ACTIVE_CONTRIB_PROFILE_ID,
      value: contributionProfileId,
    };
    db.insert(sqliteSchema.appSettings)
      .values(active)
      .onConflictDoUpdate({ target: sqliteSchema.appSettings.key, set: active })
      .run();

    const { people } = await t.caller.contribution.computeSummary();
    const live = await loadLiveContributions(
      t.rawDb,
      new Date(),
      readsOf(t.rawDb),
    );
    const pace = savingsPace(live.accounts.map(toPaceInput), 0);
    const expected = (id: number) =>
      pace.accounts.find((a) => a.performanceAccountId === id)!.yearEnd;
    const { householdTax } = await t.caller.paycheck.computeSummary({
      contributionProfileId,
      taxYearOverride: 2026,
    });
    return {
      contributions: roundToCents(
        sumBy(people[0]!.accountTypes, (a) => a.views.blended.totalContrib),
      ),
      dashboard: {
        plan: expected(plan),
        brokerage: expected(brokerage),
        ira: expected(ira),
        total: pace.total.yearEnd,
      },
      tax: {
        deduction: householdTax!.iraDeduction,
        federal: roundToCents(householdTax!.federalTax),
      },
    };
  } finally {
    t.cleanup();
  }
}

// 95,000 − 9,500 = 85,500, 45% of the way from 81,000 to 91,000: 3,370 of the 7,500 is lost and
// 4,130 comes off. 85,500 − 4,130 − 16,100 = 65,270: 5,800 + 22% × 14,870.
const TAX = { deduction: 4_130, federal: 9_071.4 };

describe("the year-end estimate of a household paid on the 15th and the last day", () => {
  // 401(k): 4,354.17 + 13 × 395.8333. Brokerage: 2,200 + 13 × 200 + 5,000. IRA: 3,000 + 4,500.
  it("is the year's whole plan when what is in is what the checks have paid", async () => {
    expect(await yearEnd("2026-01-31")).toEqual({
      contributions: 26_800,
      dashboard: { plan: 9_500, brokerage: 9_800, ira: 7_500, total: 26_800 },
      tax: TAX,
    });
  });

  // With no known payday the calendar is the 1st and the 15th: 12 checks are taken as paid, so 12
  // are left. 4,354.17 + 12 × 395.8333, and 2,200 + 12 × 200 + 5,000: one check short. The tax reads
  // the same 401(k) money: 95,000 − 9,104.17 = 85,895.83, so 48.96% of the 7,500 is lost and 3,830
  // comes off. 85,895.83 − 3,830 − 16,100 = 65,965.83: 5,800 + 22% × 15,565.83.
  it("reads one check low until the payday is typed", async () => {
    expect(await yearEnd(null)).toEqual({
      contributions: 26_204.17,
      dashboard: {
        plan: 9_104.17,
        brokerage: 9_600,
        ira: 7_500,
        total: 26_204.17,
      },
      tax: { deduction: 3_830, federal: 9_224.48 },
    });
  });
});
