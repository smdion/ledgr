/** What closing a year stores beside its accounts, from what Ledgr has now: the review shows these
 *  figures, and the save fills in whichever the review didn't send. */
import type { DbOrTx } from "@/lib/db";
import { toNumberOrNull } from "@/lib/utils/numbers";
import { getHome } from "@/server/data/homes";
import { getExtraPayments, getMortgageLoans } from "@/server/data/mortgages";
import { getNetWorthRowOfYear } from "@/server/data/net-worth-rows";
import { listAppSettings } from "@/server/data/settings";
import { readsOf } from "@/server/data/request-scope";
import {
  computeMortgageBalance,
  leftOutMortgageNotes,
} from "@/lib/pure/debts/mortgage-balance";
import { homeMarketValue } from "@/lib/pure/net-worth/home-value";
import { workedInYear } from "@/lib/pure/household/profiles";
import { closingIncome } from "@/lib/pure/investments/closing-figures";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { getEffectiveCash } from "@/server/services/budget/account-balances";
import { getEffectiveOtherLiabilities } from "@/server/services/debts/other-liabilities";
import { getEffectiveOtherAssets } from "@/server/services/net-worth/other-assets";
import { loadYearGross } from "@/server/services/net-worth/year-gross-income";
import { loadEffectiveSalaryProfile } from "@/server/services/profiles/salary-profile";

/** The day a budget app's account balances were last fetched; null for a typed cash figure. */
async function cashFetchedOn(
  db: DbOrTx,
  source: Awaited<ReturnType<typeof getEffectiveCash>>["source"],
) {
  if (source === "manual") return null;
  const { cacheGet } = await import("@/lib/budget-api");
  const cached = await cacheGet(db, source, "accounts");
  return cached && calendarDateOf(cached.fetchedAt);
}

/** `year`'s figures as of its Dec 31. Pay comes from Historical, else (the year in progress or the
 *  one just ended) the active Salary Profile. A linked account the budget app doesn't list is
 *  counted in `missing` and left out of its figure. */
export async function loadYearCloseFigures(
  db: DbOrTx,
  asOf: Date,
  year: number,
) {
  const yearEnd = new Date(year, 11, 31);
  // One query at a time: the save reads these inside its transaction.
  const settings = await listAppSettings(db);
  const home = await getHome(db);
  const loans = await getMortgageLoans(db);
  const extraPayments = await getExtraPayments(db);
  const cash = await getEffectiveCash(db, settings);
  const otherAssets = await getEffectiveOtherAssets(db, settings, yearEnd);
  const debts = await getEffectiveOtherLiabilities(db, { asOf: yearEnd });

  const justEnded = year === asOf.getFullYear() - 1;
  const gross = await loadYearGross(
    { db, ...readsOf(db) },
    await loadEffectiveSalaryProfile(db, null),
    justEnded ? yearEnd : asOf,
    year,
  );
  const income = closingIncome(gross.perPerson, (person) =>
    workedInYear(gross.jobs, person.id, year),
  );
  // An open year can hold a restored or imported row, whose income stands when pay gives none.
  const stored = await getNetWorthRowOfYear(db, year);

  return {
    cash: cash.cash,
    cashEntered: cash.cashEntered,
    cashFetchedOn: await cashFetchedOn(db, cash.source),
    houseValue: homeMarketValue(home),
    mortgageBalance: computeMortgageBalance(
      loans,
      extraPayments,
      yearEnd,
      asOf,
    ),
    otherAssets,
    otherLiabilities: debts.total,
    missing: {
      cashAccounts: cash.missingAccounts,
      creditCards: debts.creditCardMissing,
    },
    income: {
      ...income,
      estimate: income.estimate ?? toNumberOrNull(stored?.grossIncome),
    },
    /** Each loan the mortgage balance leaves out. */
    loanNotes: leftOutMortgageNotes(loans),
  };
}
