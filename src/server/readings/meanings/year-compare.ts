/** What each figure of the chat's year comparison means, in the Compare Years page's words. */
import { YEAR_COMPARE_CONTRIBUTION_ROWS as CONTRIBUTIONS } from "@/lib/config/display-labels/year-compare-contributions";
import { YEAR_COMPARE_OUTLOOK_ROWS as OUTLOOK } from "@/lib/config/display-labels/year-compare-outlook";
import { YEAR_COMPARE_PAY_ROWS as PAY } from "@/lib/config/display-labels/year-compare-pay";
import {
  SAVINGS_RATE_ROW,
  taxTypeBalanceLabel,
  YEAR_COMPARE_INVESTMENT_ROWS as INVESTMENTS,
  YEAR_COMPARE_ROWS as ROWS,
  YEAR_COMPARE_TAX_ROWS as TAXES,
} from "@/lib/config/display-labels/year-compare-rows";
import type { Meaning } from "@/server/tools/figures";

const CHANGE_ROW =
  "The row names the figure and both years, the earlier one first.";
const OWN_YEAR = "The row is the year.";
const SPLIT = `A closed year's is the split recorded when it was closed, and this year's is the latest snapshot's. ${OWN_YEAR}`;

export const YEAR_COMPARE_MEANINGS = {
  netWorth: {
    label: ROWS.netWorth,
    means:
      "Everything owned less everything owed at the year's end, with the home at its estimated value. For the year in progress: accounts as of the latest snapshot, and cash, home and debts as of today. The row is the year.",
    calculation: "HH-22",
  },
  yearChange: {
    label: ROWS.yearChange,
    means: `Net worth's change from the end of the year before to this year's end, or to today for the year in progress. The saving, gains, debt, home and everything-else figures add up to it. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  saved: {
    label: ROWS.saved,
    means: `Money put into the investment accounts during the year, the employer's included. Cash saved elsewhere is in "${ROWS.everythingElse}". ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  gains: {
    label: ROWS.gains,
    means: `What the investment accounts earned or lost during the year. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  debtPaidDown: {
    label: ROWS.debtPaidDown,
    means: `How much the mortgage and other debts fell during the year. A new loan makes it negative. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  homeValueChange: {
    label: ROWS.homeValueChange,
    means: `The change in the home's estimated value during the year. In the year a home is bought it is the whole value. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  everythingElse: {
    label: ROWS.everythingElse,
    means: `The rest of the year's change: cash, other assets, money taken out of accounts, transfers, fees, and any gap between the Performance records and the account balances. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  mortgageBalance: {
    label: ROWS.mortgageBalance,
    means: `What was owed on the mortgages at the year's end. Ledgr works it out from today's loan terms and extra payments, unless a note says otherwise, so it is not a lender's statement. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  mortgageInterest: {
    label: ROWS.mortgageInterest,
    means: `The interest the mortgages' payment schedules charge for the year's payments, worked out from today's loan terms. It is not the interest a lender reported, and it leaves other debts out. ${OWN_YEAR}`,
    calculation: "HH-02",
  },
  start: {
    label: INVESTMENTS.start,
    means: `What all investment accounts held at the start of the year, from the Performance records. ${OWN_YEAR}`,
    calculation: "HH-09",
  },
  moneyIn: {
    label: INVESTMENTS.moneyIn,
    means: `Money put into all investment accounts during the year, the employer's included. ${OWN_YEAR}`,
    calculation: "HH-09",
  },
  growth: {
    label: INVESTMENTS.growth,
    means: `What all investment accounts earned or lost during the year, apart from money in, money out and fees. ${OWN_YEAR}`,
    calculation: "HH-09",
  },
  takenOut: {
    label: INVESTMENTS.takenOut,
    means: `Money taken out of the investment accounts during the year. Absent when neither year has any. ${OWN_YEAR}`,
    calculation: "HH-09",
  },
  moved: {
    label: INVESTMENTS.moved,
    means: `Money moved between accounts during the year: positive in, negative out. Absent when neither year has any. ${OWN_YEAR}`,
    calculation: "HH-09",
  },
  accountFees: {
    label: INVESTMENTS.accountFees,
    means: `Fees charged to the accounts during the year. Fund costs aren't here: they are inside the growth. Absent when neither year has any. ${OWN_YEAR}`,
    calculation: "HH-09",
  },
  end: {
    label: INVESTMENTS.end,
    means: `What all investment accounts held at the year's end, from the Performance records. For the year in progress it is as of the last Performance update, which can be older than the latest snapshot. ${OWN_YEAR}`,
    calculation: "HH-09",
  },
  yearReturn: {
    label: INVESTMENTS.yearReturn,
    means: `The year's rate of return for all accounts, as the Performance page shows it: the growth over the year's average invested money. ${OWN_YEAR}`,
    calculation: "HH-07",
  },
  ownMoney: {
    label: CONTRIBUTIONS.ownMoney,
    means: `Money the household put into all investment accounts during the year, without the employer's. With "${CONTRIBUTIONS.employerMoney}" it makes "${INVESTMENTS.moneyIn}". ${OWN_YEAR}`,
    calculation: "LIM-30",
  },
  employerMoney: {
    label: CONTRIBUTIONS.employerMoney,
    means: `Money employers put into the investment accounts during the year, an employee stock plan's discount included. Zero can mean that only the total was recorded. Absent when neither year has any. ${OWN_YEAR}`,
    calculation: "LIM-30",
  },
  takeHome: {
    label: PAY.takeHome,
    means: `The household's take-home for the whole year, regular checks and bonus, after federal taxes and paycheck deductions and before state and local income tax. It is Ledgr's estimate, not pay received: a closed year keeps the one made when it was closed. Absent: none was recorded, or the year is in progress, whose estimate the Dashboard shows. ${OWN_YEAR}`,
    calculation: "HH-79",
  },
  grossIncome: {
    label: TAXES.grossIncome,
    means: `The year's gross income, as the Historical page has it. For a year that isn't closed it is Ledgr's estimate for the whole year. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  agi: {
    label: TAXES.agi,
    means: `The household's adjusted gross income for the year, as entered on the Historical page. Absent: none was entered. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  taxesPaid: {
    label: TAXES.taxesPaid,
    means: `Taxes paid for the year, as entered on the Historical page. Absent: none was entered. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  effectiveRate: {
    label: TAXES.effectiveRate,
    means: `The year's effective tax rate, as entered on the Historical page. Ledgr doesn't work it out from the taxes paid. ${OWN_YEAR}`,
    calculation: "HH-21",
  },
  preTax: {
    label: taxTypeBalanceLabel("preTax"),
    means: `What the Traditional (pre-tax) parts of all investment accounts held at the year's end. ${SPLIT}`,
    calculation: "HH-21",
  },
  taxFree: {
    label: taxTypeBalanceLabel("taxFree"),
    means: `What the Roth parts of all investment accounts held at the year's end. ${SPLIT}`,
    calculation: "HH-21",
  },
  hsa: {
    label: taxTypeBalanceLabel("hsa"),
    means: `What the HSAs held at the year's end. Absent when neither year has any. ${SPLIT}`,
    calculation: "HH-21",
  },
  afterTax: {
    label: taxTypeBalanceLabel("afterTax"),
    means: `What the taxable accounts held at the year's end. ${SPLIT}`,
    calculation: "HH-21",
  },
  otherTaxType: {
    label: TAXES.otherTaxType,
    means: `Money the year's record has under a tax type this version of Ledgr doesn't know. Absent when neither year has any. ${SPLIT}`,
    calculation: "HH-21",
  },
  savingsRate: {
    label: SAVINGS_RATE_ROW,
    means: `Money put into the investment accounts during the year, the employer's included, divided by the year's gross pay. The year in progress counts both so far, its money with the contributions planned since Performance was last updated. It is not the Contributions page's savings rate. Absent: the year has no contribution total or no known pay. ${OWN_YEAR}`,
    calculation: "HH-77",
  },
  fiTarget: {
    label: OUTLOOK.fiTarget,
    means: `The savings that make work optional at the FI rate, as recorded when the year was closed. This calendar year's is today's, even once closed. Absent: none was recorded, or a note says why there is none. ${OWN_YEAR}`,
    calculation: "HH-74",
  },
  fiProgress: {
    label: OUTLOOK.fiProgress,
    means: `The year end's investments and cash as a share of that year's FI target. ${OWN_YEAR}`,
    calculation: "HH-74",
  },
  changePoints: {
    label: "Change between the two years, in points",
    means: `The later year's rate less the earlier year's, in percentage points. ${CHANGE_ROW}`,
    calculation: "HH-21",
  },
  change: {
    label: "Change between the two years",
    means: `The later year's figure less the earlier year's, in dollars. ${CHANGE_ROW}`,
    calculation: "HH-21",
  },
  changePercent: {
    label: "Change between the two years %",
    means: `That change as a fraction of the size of the earlier year's figure (its absolute value). Absent when that figure was zero. ${CHANGE_ROW}`,
    calculation: "HH-21",
  },
} satisfies Record<string, Meaning>;
