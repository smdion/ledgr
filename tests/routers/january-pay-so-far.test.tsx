/**
 * January, before Performance is first updated in the new year: pay so far counts this year's
 * checks through today, and Net Worth's yearly comparison scales the whole year beside it by the
 * checks paid by this year's last update, or today before one. Worked by hand on an invented person.
 *
 * Alex earns $120,000, paid every two weeks from Friday, January 9, 2026: 26 paydays in 2026 (25 by
 * December 20) and 26 in 2027, the first on January 8 and 22. A check is 120,000 ÷ 26. 2025, the
 * last closed year, took $12,000 into a 401(k). Nothing is recorded for 2027 yet.
 */
import "./setup-mocks";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/budget-api", () => import("../helpers/budget-api-stub"));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => undefined }),
  usePathname: () => "/",
}));

import { SpreadsheetYearOverYearTable } from "@/components/net-worth/spreadsheet/spreadsheet-year-over-year-table";
import { TooltipProvider } from "@/components/ui/tooltip";
import * as schema from "@/lib/db/schema-sqlite";
import { historicalRouter } from "@/server/routers/historical";
import { netWorthRouter } from "@/server/routers/net-worth";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import {
  adminSession,
  createTestCallerFor,
  seedAppSetting,
  seedJob,
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
} from "./setup";

const createTestCaller = createTestCallerFor({
  historical: historicalRouter,
  netWorth: netWorthRouter,
});
type Job = NonNullable<Parameters<typeof seedJob>[2]>;

afterEach(() => {
  vi.useRealTimers();
  clearSharedBuilds();
});

const EVERY_TWO_WEEKS: Job = {
  annualSalary: "120000",
  payPeriod: "biweekly",
  anchorPayDate: "2026-01-09",
  startDate: "2020-01-06",
};

/** Net Worth's rows on the day `now`, with Performance last updated at `updated`. */
async function yearsOn(now: Date, updated: string, job: Job | null) {
  vi.useFakeTimers({ toFake: ["Date"], now });
  const ctx = await createTestCaller(adminSession);
  try {
    const { db } = ctx;
    const alex = await seedPerson(db, "Alex", "1986-06-15");
    if (job) seedJob(db, alex, job);
    const performanceAccountId = seedPerformanceAccount(db);
    seedSnapshot(db, "2026-12-20", [
      { performanceAccountId, amount: "300000" },
    ]);
    db.insert(schema.accountPerformance)
      .values({
        year: 2025,
        performanceAccountId,
        institution: "Fidelity",
        accountLabel: "Fidelity 401k Account",
        beginningBalance: "240000",
        totalContributions: "12000",
        yearlyGainLoss: "18000",
        endingBalance: "270000",
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .run();
    db.insert(schema.netWorthAnnual)
      .values({
        yearEndDate: "2025-12-31",
        grossIncome: "110000",
        portfolioTotal: "270000",
        cash: "0",
        houseValue: "0",
        otherAssets: "0",
        mortgageBalance: "0",
        otherLiabilities: "0",
        portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      })
      .run();
    seedAppSetting(db, "performance_last_updated", updated);
    const { years } = await ctx.caller.netWorth.computeDetailedHistory();
    const { history } = await ctx.caller.historical.computeSummary();
    return { years, paySoFar: history.find((y) => y.isCurrent)!.paySoFar };
  } finally {
    ctx.cleanup();
  }
}

type Years = Awaited<ReturnType<typeof yearsOn>>["years"];
const current = (years: Years) => years.find((row) => row.isCurrent)!;

/** The 401(k) contributions row of the comparison with 2025, as text. */
function contributionsRow(years: Years) {
  const markup = renderToStaticMarkup(
    <TooltipProvider>
      <SpreadsheetYearOverYearTable
        yearA={current(years)}
        yearB={years.find((row) => row.year === 2025)!}
        annualize
        useMarketValue
        showOutdated
      />
    </TooltipProvider>,
  );
  const row = markup
    .split("<tr")
    .find((r) => r.includes("401(k)/IRA - Contributions"))!;
  return `<tr${row}`
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const CHECK = 120_000 / 26;
const LAST_YEAR = "2026-12-20T18:00:00.000Z";
const day = (month: number, date: number, year = 2027) =>
  new Date(year, month - 1, date, 12);

describe("this year's pay through today, and the checks paid by the last Performance update", () => {
  it.each<[string, Date, string, { paid: number; atUpdate: number }]>([
    [
      "January 7, updated in December",
      day(1, 7),
      LAST_YEAR,
      { paid: 0, atUpdate: 0 },
    ],
    [
      "January 10, updated in December",
      day(1, 10),
      LAST_YEAR,
      { paid: 1, atUpdate: 1 },
    ],
    [
      "January 31, updated in December",
      day(1, 31),
      LAST_YEAR,
      { paid: 2, atUpdate: 2 },
    ],
    [
      "January 31, updated January 10",
      day(1, 31),
      "2027-01-10T18:00:00.000Z",
      { paid: 2, atUpdate: 1 },
    ],
    // The December 25 check is the 26th, after the update.
    [
      "December 28, updated in December",
      day(12, 28, 2026),
      LAST_YEAR,
      { paid: 26, atUpdate: 25 },
    ],
  ])("%s", async (_, now, updated, { paid, atUpdate }) => {
    const { years, paySoFar } = await yearsOn(now, updated, EVERY_TWO_WEEKS);
    const row = current(years);
    expect(row.year).toBe(now.getFullYear());
    expect(paySoFar).toBeCloseTo(paid * CHECK, 2);
    expect(row.ytdRatio).toBeCloseTo(atUpdate / 26, 6);
  });
});

describe("the yearly comparison in January, updated in December", () => {
  it.each<[string, Date, Job | null, string]>([
    // 0 − 12,000 × 1/26 = −461.54; × 2/26 = −923.08.
    ["January 10", day(1, 10), EVERY_TWO_WEEKS, "-100.0%* -$461.54*"],
    ["January 31", day(1, 31), EVERY_TWO_WEEKS, "-100.0%* -$923.08*"],
    ["before the first check", day(1, 7), EVERY_TWO_WEEKS, "— +$0.00*"],
    // Paid on the last day of the month: none of the year's 12 checks by January 10.
    [
      "monthly pay",
      day(1, 10),
      {
        ...EVERY_TWO_WEEKS,
        payPeriod: "monthly",
        anchorPayDate: "2026-01-31",
      },
      "— +$0.00*",
    ],
    // No pay to time the year by: the whole year is compared, unmarked.
    ["no job", day(1, 10), null, "-100.0% -$12,000.00"],
  ])("%s", async (_, now, job, change) => {
    const { years } = await yearsOn(now, LAST_YEAR, job);
    expect(contributionsRow(years)).toBe(
      `401(k)/IRA - Contributions - YTD $0.00 $12,000.00 ${change}`,
    );
  });
});
