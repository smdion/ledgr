/** The emergency fund reading: the fund and its months as the Savings page and the Financial
 *  Checkup count them, the savings goals, cash, and Retirement and Portfolio money kept apart. */
import { z } from "zod/v4";
import { BUDGET_SERVICES } from "@/lib/config/budget-apps";
import { goalStatusLabel } from "@/lib/config/display-labels/goal-status";
import { PORTFOLIO_TAX_TYPE_VALUES } from "@/lib/config/enum-values";
import type { Dollars, Missing } from "@/lib/pure/readings/reading-state";
import type {
  EmergencyFundReading,
  EmergencyFundVerdict,
} from "@/lib/pure/savings/emergency-fund-reading";
import { efundWords } from "@/lib/pure/savings/efund-words";
import { EFUND_MEANINGS as M } from "@/server/readings/meanings/emergency-fund";
import { LABEL_LIMIT, untrusted } from "@/server/tools/privacy";
import type { Meaning } from "@/server/tools/figures";
import type {
  Answer,
  Basis,
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import { defineReading } from "@/server/readings/define";
import type { Period } from "@/server/readings/envelope-types";
import { ledgr, where, type LedgrText } from "@/server/readings/ledgr-text";

const SHOWN_ON = { page: "Savings", card: "Emergency Fund" };

const CASH = "Cash only; the savings goals' recorded balances are part of it";
const GOALS =
  "Savings goals: their recorded balances are part of Cash, not extra to it; lent-out money is not in Cash";
const FUND = "The emergency fund goal only";
const RETIREMENT = "Retirement money only (Portfolio money and cash left out)";
const PORTFOLIO = "Portfolio money only (Retirement money and cash left out)";

const today = { today: true } as const;
const spec =
  (basis: Basis, scope: string) =>
  (meaning: Meaning, dollars: Dollars = null, period?: Period): FigureSpec => ({
    meaning,
    basis,
    dollars,
    period,
    scope,
  });
/** A balance or a gap as it stands. */
const NOW = "now";
const [checkup, fund, goals, cash, retirement, portfolio] = [
  spec("recorded", "The Financial Checkup's emergency fund row"),
  spec("recorded", FUND),
  spec("recorded", GOALS),
  spec("recorded", CASH),
  spec("recorded", RETIREMENT),
  spec("recorded", PORTFOLIO),
];
const [setting, budgetBased] = [spec("setting", FUND), spec("budget", FUND)];

const SPECS = {
  checkupMonths: checkup(M.checkupMonths),
  checkupAlert: checkup(M.alert),
  checkupMinMonths: spec("general", "The Financial Checkup")(M.minMonths),
  checkupFullMonths: spec("general", "The Financial Checkup")(M.fullMonths),
  checkupShortfall: checkup(M.shortfall, today, "still to save"),
  fundBalance: fund(M.balance, today, NOW),
  selfLoans: fund(M.selfLoans, today, NOW),
  balanceWithRepay: fund(M.balanceWithRepay, today, "once loans are repaid"),
  currentMonths: fund(M.currentMonths),
  repaidMonths: fund(M.repaidMonths),
  essentialMonthly: budgetBased(M.essentialMonthly, today, { every: "month" }),
  targetMonths: setting(M.targetMonths),
  targetAmount: fund(M.targetAmount, today, "to reach"),
  neededAfterRepay: fund(M.neededAfterRepay, today, "still to save"),
  totalSaved: goals(M.totalSaved, today, NOW),
  goalBalance: goals(M.goalBalance, today, NOW),
  emergencyGoalBalance: goals(M.emergencyGoalBalance, today, NOW),
  goalTarget: goals(M.goalTarget, today, "to reach"),
  goalMonthly: spec("budget", GOALS)(M.goalMonthly, today, { every: "month" }),
  goalStatus: spec("budget", GOALS)(M.goalStatus),
  goalMonthsToTarget: spec("budget", GOALS)(M.goalMonthsToTarget),
  cash: cash(M.cash, today, NOW),
  cashSource: cash(M.cashSource),
  cacheAgeDays: cash(M.cacheAgeDays),
  retirementTotal: retirement(M.retirementTotal),
  accessibleNow: retirement(M.accessibleNow),
  locked: retirement(M.locked),
  notJudged: retirement(M.notJudged),
  retirementPreTax: retirement(M.preTax),
  retirementTaxFree: retirement(M.taxFree),
  retirementHsa: retirement(M.hsa),
  retirementAfterTax: retirement(M.afterTax),
  portfolioTotal: portfolio(M.portfolioTotal),
  portfolioPreTax: portfolio(M.preTax),
  portfolioTaxFree: portfolio(M.taxFree),
  portfolioHsa: portfolio(M.hsa),
  portfolioAfterTax: portfolio(M.afterTax),
};

type F = FigureBuilder<keyof typeof SPECS>;
type Reading = EmergencyFundReading;

const VERDICT: Readonly<Record<EmergencyFundVerdict, string>> = {
  reached: "Reached: the fund covers the Checkup's target months",
  onTrack: "On track: the fund is building toward the Checkup's target months",
  behind: "Behind: the fund covers fewer months than the Checkup's target",
  noEssentials: "No months: no essential spending is set",
  notSetUp: "No emergency fund goal",
};

/** The Checkup row's sentence with each number cited as a figure, in the order written. */
function sentenceOf(r: Reading, f: F, once: Once) {
  const { months } = r.checkup;
  const essential = r.emergencyFund?.essentialMonthly ?? null;
  if (months === null) return { template: ledgr(r.sentence), figures: [] };
  const cited: FigureId[] = [];
  const cite = (id: FigureId) => {
    cited.push(id);
    return `{${id}}`;
  };
  const { headline, nextStep } = efundWords(months, essential, {
    months: () =>
      cite(once("checkupMonths", () => f.months("checkupMonths", months))),
    target: (n) =>
      cite(once("checkupMinMonths", () => f.count("checkupMinMonths", n))),
    shortfall: (n) => cite(f.money("checkupShortfall", n)),
    essentials: (n) =>
      cite(once("essentialMonthly", () => f.money("essentialMonthly", n))),
  });
  return {
    template: ledgr(nextStep ? `${headline}. ${nextStep}` : headline),
    figures: cited,
  };
}

type Once = (key: string, make: () => FigureId) => FigureId;

function fundFigures(
  fundReading: NonNullable<Reading["emergencyFund"]>,
  f: F,
  once: Once,
): FigureId[] {
  const g = fundReading;
  const nullable = <T>(v: T | null, make: (v: T) => FigureId) =>
    v === null ? [] : [make(v)];
  return [
    f.money("fundBalance", g.balance),
    f.money("selfLoans", g.selfLoans),
    f.money("balanceWithRepay", g.balanceWithRepay),
    ...nullable(g.currentMonths, (v) => f.months("currentMonths", v)),
    ...nullable(g.repaidMonths, (v) => f.months("repaidMonths", v)),
    ...nullable(g.essentialMonthly, (v) =>
      once("essentialMonthly", () => f.money("essentialMonthly", v)),
    ),
    f.count("targetMonths", g.targetMonths),
    ...nullable(g.targetAmount, (v) => f.money("targetAmount", v)),
    ...nullable(g.neededAfterRepay, (v) => f.money("neededAfterRepay", v)),
  ];
}

function goalFigures(r: Reading, f: F): FigureId[] {
  const rows = r.savingsGoals.goals.flatMap((g) => {
    const row = untrusted(g.name, LABEL_LIMIT);
    return [
      f.money(
        g.isEmergencyFund ? "emergencyGoalBalance" : "goalBalance",
        g.current,
        { row },
      ),
      f.money("goalTarget", g.target, { row }),
      f.money("goalMonthly", g.monthlyAllocation, { row }),
      f.text("goalStatus", ledgr(goalStatusLabel(g.status)), { row }),
      ...(g.monthsToTarget === null
        ? []
        : [f.months("goalMonthsToTarget", g.monthsToTarget, { row })]),
    ];
  });
  return [f.money("totalSaved", r.savingsGoals.totalSaved), ...rows];
}

function cashFigures(r: Reading, f: F): FigureId[] {
  const { amount, source, cacheAgeDays } = r.cash;
  if (amount === null) return [];
  const from =
    source === "manual"
      ? "Entered in Ledgr"
      : `The budget app (${BUDGET_SERVICES[source].label})`;
  return [
    f.money("cash", amount),
    f.text("cashSource", ledgr(from)),
    ...(cacheAgeDays === null ? [] : [f.count("cacheAgeDays", cacheAgeDays)]),
  ];
}

/** Retirement and Portfolio money, each with the day of the snapshot it is as of. */
function snapshotFigures(r: Reading, f: F): FigureId[] {
  const dollars: Dollars = r.snapshotDate
    ? { recordedOn: r.snapshotDate }
    : null;
  // With no snapshot day, the amounts still say what they are from.
  const own = {
    dollars,
    ...(!dollars && { period: "in the latest snapshot" }),
  };
  const split = (
    byTaxBucket: Record<(typeof PORTFOLIO_TAX_TYPE_VALUES)[number], number>,
    names: Record<
      (typeof PORTFOLIO_TAX_TYPE_VALUES)[number],
      keyof typeof SPECS
    >,
  ) =>
    PORTFOLIO_TAX_TYPE_VALUES.map((t) =>
      f.money(names[t], byTaxBucket[t], own),
    );
  const { retirement: held, portfolio: outside } = r;
  return [
    ...(held
      ? [
          f.money("retirementTotal", held.total, own),
          f.money("accessibleNow", held.accessibleNow, own),
          f.money("locked", held.locked, own),
          f.money("notJudged", held.notJudged, own),
          ...split(held.byTaxBucket, {
            preTax: "retirementPreTax",
            taxFree: "retirementTaxFree",
            hsa: "retirementHsa",
            afterTax: "retirementAfterTax",
          }),
        ]
      : []),
    ...(outside
      ? [
          f.money("portfolioTotal", outside.total, own),
          ...split(outside.byTaxBucket, {
            preTax: "portfolioPreTax",
            taxFree: "portfolioTaxFree",
            hsa: "portfolioHsa",
            afterTax: "portfolioAfterTax",
          }),
        ]
      : []),
  ];
}

/** What the reading can't give: the fund's months, and a group of money the snapshot lacks. */
function missingOf(r: Reading): Missing<LedgrText>[] {
  const none = (key: string, label: string, group: string) => ({
    key,
    label: ledgr(label),
    status: "notEntered" as const,
    says: ledgr(`No ${group} money is in the latest portfolio snapshot.`),
    enterOn: where("Portfolio", "Portfolio Snapshots"),
  });
  const { kind } = r.verdict;
  return [
    ...(kind === "notSetUp"
      ? [
          {
            key: "emergencyFund",
            label: ledgr("Emergency fund"),
            status: "notSetUp" as const,
            says: ledgr(r.sentence),
            enterOn: where("Savings", "Goals"),
          },
        ]
      : []),
    ...(kind === "noEssentials"
      ? [
          {
            key: "essentialExpenses",
            label: ledgr("Essential expenses"),
            status: "notEntered" as const,
            says: ledgr(r.sentence),
            enterOn: where("Budget", "Budget"),
          },
        ]
      : []),
    ...(r.cash.amount === null
      ? [
          {
            key: "cash",
            label: ledgr("Cash"),
            status: "notEntered" as const,
            says: ledgr("No cash amount is entered."),
            enterOn: where("Net Worth", "Assets & Liabilities"),
          },
        ]
      : []),
    ...(r.retirement
      ? []
      : [none("retirement", "Retirement money", "Retirement")]),
    ...(r.portfolio ? [] : [none("portfolio", "Portfolio money", "Portfolio")]),
  ];
}

const LEAVES_OUT = [
  "The home, other assets and debts: net_worth_history has them.",
  "Tax owed on what comes out: Ledgr doesn't work it out for an emergency draw.",
  "Each sinking fund's upcoming planned spending: the Savings page shows it.",
].map(ledgr);

/** The emergency fund reading's envelope parts. */
function emergencyFundParts(r: Reading, f: F): EnvelopeParts {
  const cache = new Map<string, FigureId>();
  const once: Once = (key, make) => {
    const found = cache.get(key);
    if (found) return found;
    const made = make();
    cache.set(key, made);
    return made;
  };
  const pageSays = sentenceOf(r, f, once);
  const { months, alert, minMonths, fullMonths } = r.checkup;
  const hasMonths = months !== null;
  const figures = [
    ...(hasMonths
      ? [
          once("checkupMonths", () => f.months("checkupMonths", months)),
          f.yesNo("checkupAlert", alert),
          once("checkupMinMonths", () =>
            f.count("checkupMinMonths", minMonths),
          ),
          f.count("checkupFullMonths", fullMonths),
        ]
      : []),
    ...(r.emergencyFund ? fundFigures(r.emergencyFund, f, once) : []),
    ...goalFigures(r, f),
    ...cashFigures(r, f),
    ...snapshotFigures(r, f),
  ];
  const answer: Answer = {
    basis: "recorded",
    leads: hasMonths,
    verdict: ledgr(VERDICT[r.verdict.kind]),
    figures: [...new Set(figures)],
  };
  return {
    asOf: null,
    scope: ledgr(
      "Cash, Retirement money and Portfolio money are kept apart: Ledgr shows no total of them.",
    ),
    pageSays,
    answers: [answer],
    missing: missingOf(r),
    notes: r.notes,
    leavesOut: LEAVES_OUT,
  };
}

export const emergencyFund = defineReading({
  key: "emergencyFund",
  procedure: "projection.readings.getEmergencyFund",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "emergency_fund",
    answers:
      "Call this for money the household could reach in an emergency: the emergency fund and how many months it covers, the savings goals, cash, and how much money is Retirement and how much Portfolio. Two months figures differ on purpose: Current Months is the fund's balance today, the Checkup's Repaid Months counts money lent out of the fund as if it were back; name the one you give. The fund's money to reach today is Current Fund: Self-Loan money is lent out.",
    notFor:
      "It doesn't give the home, other assets or debts: net_worth_history does.",
    input: z.strictObject({}),
    args: () => undefined,
  },
  // No figure of it is a Simulation run's, so the instant is never counted from.
  read: () => ({ now: new Date(0) }),
  envelope: emergencyFundParts,
});
