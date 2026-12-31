/** Builds the MilestoneInput that evaluateMilestones() judges from the app's summaries. */
import type { PlanStart } from "@/lib/pure/household/household-timeline";
import type { RaiseYear } from "@/lib/pure/household/raise-history";
import type {
  BuyingMonth,
  DownYear,
} from "@/lib/pure/investments/always-buying";
import {
  getAccountTypeConfig,
  getAllCategories,
  getLimitGroup,
  isRetirementMoney,
  isRetirementParent,
  isTaxableCategory,
  type AccountCategory,
} from "@/lib/config/account-types";
import { canSwitchFunds } from "@/lib/pure/investments/fund-findings";
import type { AfterTaxPlan } from "@/lib/pure/contributions/after-tax-room";
import { sharesHouseholdLimit } from "@/lib/pure/contributions/limit-coverage";
import {
  FUND_MAIN_BUCKET_SHARE,
  type SavingsTargetSource,
  type CheckpointSource,
} from "@/lib/config/milestones";
import { wholeFundShare } from "@/lib/pure/investments/fund-facts";
import {
  COMPOSITION_BUCKET_VALUES,
  type CompositionBucket,
} from "@/lib/config/enum-values";
import { safeDivide, sumBy } from "@/lib/utils/math";
import { isLoanOwed } from "@/lib/pure/debts/loan-dates";
import type { EFundResult } from "@/lib/pure/savings/efund.types";
import { checkupMonthsOf } from "@/lib/pure/savings/efund";
import { currentCards } from "@/lib/pure/contributions/ended-job-money";
import {
  countedPeople,
  householdSavings,
  householdTotalCompensation,
  isHighIncomeHousehold,
  type SavingsRatePerson,
} from "@/lib/pure/contributions/savings-rate";
import { yearEndMoney } from "./balance-milestones";
import type {
  CustomGoal,
  MilestoneDebt,
  MatchShortfall,
  MilestoneChecklist,
  MilestoneInput,
  MilestoneLimit,
  MilestoneEngineYear,
  MilestoneProjectionYear,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones";

/** Account-type config for a category key, or null when it isn't one. */
function configOf(key: string) {
  return getAllCategories().includes(key as AccountCategory)
    ? getAccountTypeConfig(key as AccountCategory)
    : null;
}

/** Calendar year of a payoff date, whatever the zone: a schedule date's UTC year (it is noon UTC
 *  on its day), or a string's first four digits, as written. */
function payoffYearOf(payoffDate: Date | string): number {
  return typeof payoffDate === "string"
    ? Number(payoffDate.slice(0, 4))
    : payoffDate.getUTCFullYear();
}

// Input builders: pure mappings from what the app already computes.

/** A year-end history row → the milestones' view of it. Retirement vs brokerage follows each account's
 *  own parent: the tax-location breakdown, else the year's rows; neither, unknown (0 if none invested). */
export function milestoneYearFromHistory(row: {
  year: number;
  isCurrent: boolean;
  averageAge: number;
  netWorthMarket: number;
  portfolioTotal: number;
  portfolioByTaxLocation: { retirement: Record<string, number> } | null;
  performanceByParentCategory: Record<string, { endingBalance: number }>;
  cash: number;
  /** The year's gross income — wealthFormulaIncome(row), not averaged. */
  grossIncome: number | null;
  /** All the money that went in, the employer's included. */
  perfContributions: number | null;
  perfGainLoss: number | null;
  wealthScoreMarket: number | null;
  fiProgress: number | null;
  mortgageBalance: number;
  otherLiabilities: number;
}): MilestoneYear {
  const parents = Object.entries(row.performanceByParentCategory);
  const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);
  const retirement = row.portfolioByTaxLocation
    ? sum(Object.values(row.portfolioByTaxLocation.retirement))
    : parents.length > 0
      ? sum(
          parents
            .filter(([parent]) => isRetirementParent(parent))
            .map(([, p]) => p.endingBalance),
        )
      : row.portfolioTotal === 0
        ? 0
        : null;
  return {
    year: row.year,
    isCurrent: row.isCurrent,
    age: row.averageAge,
    ...yearEndMoney(row),
    cash: row.cash,
    retirement,
    brokerage:
      retirement === null ? null : Math.max(0, row.portfolioTotal - retirement),
    grossIncome: row.grossIncome,
    contributions: !row.isCurrent ? row.perfContributions : null,
    gain: !row.isCurrent ? row.perfGainLoss : null,
    wealthScore: row.wealthScoreMarket,
    fiProgress: row.fiProgress,
    mortgageBalance: row.mortgageBalance,
    otherLiabilities: row.otherLiabilities,
  };
}

/** Projection years → the milestones' view (today's cash held flat). */
export function milestoneProjectionYears(
  years: readonly MilestoneEngineYear[],
  cashToday: number,
): MilestoneProjectionYear[] {
  return years.map((y) => {
    const working = y.phase === "accumulation" ? y : null;
    return {
      year: y.year,
      age: y.age,
      // FI milestones are liquid net worth: every account plus cash.
      liquid: y.allAccountsBalance + cashToday,
      salary: working ? working.projectedSalary : null,
      contributions: working
        ? working.totalEmployee + working.totalEmployer
        : null,
    };
  });
}

type LimitAccount = {
  categoryKey: string;
  accountType: string;
  parentCategory: string; // the account's own (Retirement / Portfolio)
  limit: number;
  householdLimit?: number; // a joint account's: its limit group's household limit
  employeeContrib: number;
  /** What the year's limit counts: money in, and the plan on the checks left. */
  limitMoney: { contributions: number; employerMatch: number };
  /** A year's contributions through payroll (`bonusContrib` of it from bonus checks only), and outside it. */
  payrollDeductedContrib: number;
  bonusContrib: number;
  nonPayrollContrib: number;
  hsaCoverageType?: string | null; // behind the limit; null/absent when not set
  endedJob?: true; // an ended job's line, or a contribution's that is switched off
};

type LimitPerson = {
  accountTypes: readonly LimitAccount[];
  /** Paychecks left this year, salary and pay periods a year (null: unknown). */
  checksLeft?: number | null;
  salary?: number | null;
  periodsPerYear?: number;
};

type SummaryContributions = NonNullable<
  Parameters<typeof buildMilestoneInput>[0]["contributions"]
>;

/** milestoneLimits of a contribution summary. */
export function householdLimits(
  summary: Pick<SummaryContributions, "filingStatus" | "spouses"> & {
    people: readonly (LimitPerson & { person: { id: number; name: string } })[];
    jointAccountTypes: readonly LimitAccount[];
  },
): MilestoneLimit[] {
  return milestoneLimits(
    summary.people.map((p) => ({
      ...p,
      name: p.person.name,
      spouse: summary.spouses.includes(p.person.id),
    })),
    summary.jointAccountTypes,
    summary.filingStatus,
  );
}

/** What this year's limits can still take, over what is in and what is planned. */
export const limitRoomLeft = (limits: readonly MilestoneLimit[]) =>
  sumBy(limits, (l) => Math.max(0, l.limit - l.contributed));

/** Contributions vs IRS limits per limit group, a person's or the household's (`isHouseholds`). Only
 *  employee money unless `matchCountsTowardLimit`; "retirement" when any is Retirement-parented.
 *  An ended job's money fills the limit its person still contributes to; it makes no row alone. */
export function milestoneLimits(
  everyone: readonly (LimitPerson & {
    name: string;
    spouse: boolean; // a joint-return spouse (returnSpouses): only they share a family HSA limit
  })[],
  joint: readonly LimitAccount[],
  filingStatus = "", // the household's filing status (whether an HSA limit is shared)
): MilestoneLimit[] {
  const rows = new Map<string, MilestoneLimit>();
  const people = everyone.map((p) => ({
    ...p,
    accountTypes: currentCards(p.accountTypes),
  }));
  const pool = people.filter((p) => p.spouse).flatMap((p) => p.accountTypes);
  /** One household limit: a joint account's, with everyone's own money in it, or the spouses'. */
  const isHouseholds = (a: LimitAccount) => {
    const inGroup = (b: LimitAccount) =>
      getLimitGroup(b.categoryKey) === getLimitGroup(a.categoryKey);
    const coverage = pool.filter(inGroup).map((b) => b.hsaCoverageType ?? null);
    return (
      joint.some(inGroup) ||
      (pool.includes(a) &&
        sharesHouseholdLimit(a.categoryKey, filingStatus, coverage))
    );
  };
  // Through payroll or outside it, from where the money goes today.
  const route = (a: LimitAccount): boolean | null =>
    a.payrollDeductedContrib > 0
      ? true
      : a.nonPayrollContrib > 0
        ? false
        : null;
  type Checks = Pick<MilestoneLimit, "checksLeft" | "checkRoom">;
  const rowKey = (who: string, limitGroup: string) => `${who}|${limitGroup}`;
  const countedMoney = (
    { limitMoney }: LimitAccount,
    config: { matchCountsTowardLimit: boolean },
  ) =>
    config.matchCountsTowardLimit
      ? limitMoney.contributions + limitMoney.employerMatch
      : limitMoney.contributions;
  const add = (owner: string, a: LimitAccount, checks: Checks = {}) => {
    const config = configOf(a.categoryKey);
    if (!config || !config.irsLimitGroup) return;
    const who = isHouseholds(a) ? "Household" : owner;
    const key = rowKey(who, config.irsLimitGroup);
    const contributed = countedMoney(a, config);
    const retirement = isRetirementMoney(a.parentCategory);
    const limit = a.householdLimit ?? a.limit;
    const existing = rows.get(key);
    if (existing) {
      existing.contributed += contributed;
      // A joint account (added last) brings the household's.
      if (joint.includes(a) || limit > existing.limit) existing.limit = limit;
      existing.retirement ||= retirement;
      existing.payroll = existing.payroll ?? route(a);
    } else {
      rows.set(key, {
        fooStep5: config.fooStep === 5,
        retirement,
        owner: who,
        label: config.displayLabel,
        contributed,
        limit,
        payroll: route(a),
        // A household-wide group has no one person's paychecks.
        checksLeft: who === owner ? (checks.checksLeft ?? null) : null,
        checkRoom: who === owner ? (checks.checkRoom ?? null) : null,
      });
    }
  };
  for (const p of people) {
    const { salary, periodsPerYear: periods, checksLeft } = p;
    const deducted = sumBy(
      p.accountTypes,
      (a) => a.payrollDeductedContrib - a.bonusContrib,
    );
    const room = salary && periods ? (salary - deducted) / periods : null;
    const checkRoom = room === null ? null : Math.max(0, room);
    for (const a of p.accountTypes) add(p.name, a, { checksLeft, checkRoom });
  }
  for (const a of joint) add("Household", a);
  for (const { name, accountTypes } of everyone)
    for (const a of accountTypes.filter((line) => line.endedJob)) {
      const config = configOf(a.categoryKey);
      if (!config?.irsLimitGroup) continue;
      const row =
        rows.get(rowKey(name, config.irsLimitGroup)) ??
        rows.get(rowKey("Household", config.irsLimitGroup));
      if (row) row.contributed += countedMoney(a, config);
    }
  return [...rows.values()];
}

/** A year's employee contributions to Retirement accounts with no IRS limit (a brokerage for retirement). */
export function retirementUnlimitedContributions(
  accounts: readonly LimitAccount[],
): number {
  return accounts
    .filter((a) => {
      if (!isRetirementMoney(a.parentCategory)) return false;
      const config = configOf(a.categoryKey);
      return !config?.irsLimitGroup;
    })
    .reduce((sum, a) => sum + a.employeeContrib, 0);
}

/** Bogleheads view of the linked holdings: class shares of the money whose
 *  mix is known (the Benchmarks page's denominator) vs glide-path targets. */
export function milestoneHoldings(overview: {
  allocation: {
    total: number;
    unknown: number;
    rows: {
      name: string;
      value: number;
      targetPct: number | null;
      /** The fund categories counted toward this class. */
      buckets?: readonly CompositionBucket[];
    }[];
    unmapped?: { value: number }[];
  };
  /** SimpleFIN accounts not linked to a Ledgr account (left out). */
  unlinkedAccounts?: { total: number }[];
  cost: { expenseRatio: number | null; coveredShare: number };
  accounts?: {
    accountType?: string | null;
    holdings: {
      securityId: number | null;
      name: string | null;
      symbol: string | null;
      value?: number;
      facts: {
        expenseRatio: { value: number } | null;
        composition: Parameters<typeof wholeFundShare>[0] | null;
      };
    }[];
  }[];
}): MilestoneInput["holdings"] {
  const { total, unknown, rows } = overview.allocation;
  if (total <= 0) return null;
  const known = total - unknown;
  const classOfBucket = new Map<CompositionBucket, string>();
  for (const r of rows)
    for (const b of r.buckets ?? []) classOfBucket.set(b, r.name);
  // Each class's dollars by where they sit: taxable or tax-advantaged.
  const where = new Map<string, { taxable: number; sheltered: number }>();
  // Each fund once (it can sit in several accounts), by its main category.
  const funds = new Map<
    string,
    {
      name: string;
      bucket: CompositionBucket;
      expenseRatio: number;
      switchable: boolean;
      /** Across every account holding it. */
      value: number;
    }
  >();
  for (const a of overview.accounts ?? []) {
    const taxable = a.accountType ? isTaxableCategory(a.accountType) : false;
    for (const h of a.holdings) {
      const mix = h.facts.composition;
      if (mix && h.value)
        for (const b of COMPOSITION_BUCKET_VALUES) {
          const share = wholeFundShare(mix, b);
          const cls = classOfBucket.get(b);
          if (!cls || share <= 0) continue;
          const w = where.get(cls) ?? { taxable: 0, sheltered: 0 };
          w[taxable ? "taxable" : "sheltered"] += h.value * share;
          where.set(cls, w);
        }
      const er = h.facts.expenseRatio?.value;
      const main = COMPOSITION_BUCKET_VALUES.find(
        (b) => mix && wholeFundShare(mix, b) >= FUND_MAIN_BUCKET_SHARE,
      );
      if (er == null || !main) continue;
      const key = String(h.securityId ?? h.symbol ?? h.name);
      funds.set(key, {
        name: h.symbol ?? h.name ?? "A fund",
        bucket: main,
        expenseRatio: er,
        switchable:
          (funds.get(key)?.switchable ?? false) ||
          canSwitchFunds(a.accountType ?? null),
        value: (funds.get(key)?.value ?? 0) + (h.value ?? 0),
      });
    }
  }
  return {
    coverage: safeDivide(known, total, 0),
    knownValue: known,
    unlinkedValue: (overview.allocation.unmapped ?? []).reduce(
      (sum, u) => sum + u.value,
      0,
    ),
    unlinkedAccountsValue: (overview.unlinkedAccounts ?? []).reduce(
      (sum, a) => sum + a.total,
      0,
    ),
    classes: rows.map((r) => ({
      name: r.name,
      share: safeDivide(r.value, known, 0),
      targetShare: r.targetPct,
      taxableValue: where.get(r.name)?.taxable,
      shelteredValue: where.get(r.name)?.sheltered,
    })),
    expenseRatio: overview.cost.expenseRatio,
    costCoverage: overview.cost.coveredShare,
    funds: [...funds.values()],
  };
}

type MilestoneAccount = LimitAccount &
  SavingsRatePerson["accountTypes"][number] & {
    employerMatch: number;
    employerMatchAvailable: number;
    /** Percent of pay elected (whole number); null for a fixed amount. */
    currentPctOfSalary?: number | null;
    /** Percent of pay that gets the full match; null when the match doesn't depend on it. */
    fullMatchPctOfSalary?: number | null;
  };

/** Accounts short of their full employer match ($1+ a year), with the rate that gets it. */
export function matchShortfalls(
  people: readonly {
    name: string;
    accountTypes: readonly MilestoneAccount[];
  }[],
): MatchShortfall[] {
  return people.flatMap((p) =>
    p.accountTypes.flatMap((a) => {
      const missed = a.employerMatchAvailable - a.employerMatch;
      return missed >= 1
        ? [
            {
              owner: p.name,
              label: a.accountType,
              missed,
              currentPct: a.currentPctOfSalary ?? null,
              fullPct: a.fullMatchPctOfSalary ?? null,
            },
          ]
        : [];
    }),
  );
}

/** The contribution summary on a full year at today's rate (`isFullYear`). */
type FullYearSummary = {
  people: (SavingsRatePerson & { currentJobsPay: number; result: unknown })[];
  jointAccountTypes: SavingsRatePerson["accountTypes"];
};

/** The years as every rule on pay judges them: this year's pay is every job held today as if held
 *  all year, also once the year is closed early; a past year keeps what it paid. Null with no job
 *  today: what an ended job paid isn't a year's pay, and $0 would read as a known income. */
export function atFullYearPay(
  { years, asOf }: { years: readonly MilestoneYear[]; asOf: PlanStart },
  summary: { people: readonly { currentJobsPay: number }[] } | null,
): MilestoneYear[] {
  const pay = sumBy(summary?.people ?? [], (p) => p.currentJobsPay);
  return years.map((y) =>
    y.year === asOf.year ? { ...y, grossIncome: pay || null } : y,
  );
}

/** The one place the app's figures become a MilestoneInput: the page and the dashboard read it. */
export function buildMilestoneInput(raw: {
  inputs: {
    asOf: PlanStart;
    years: MilestoneYear[];
    fiTarget: number | null;
    customGoals: CustomGoal[];
    checklist: MilestoneChecklist;
    checkpointSource: CheckpointSource;
    savingsTargetSource: SavingsTargetSource;
    debts?: MilestoneDebt[] | null;
    otherDebt?: MilestoneInput["otherDebt"];
    raises?: RaiseYear[] | null;
    downYears?: DownYear[];
    borrowing?: MilestoneInput["borrowing"];
  };
  contributions: {
    people: (Omit<SavingsRatePerson, "accountTypes"> & {
      person: { id: number; name: string };
      result: unknown;
      accountTypes: MilestoneAccount[];
      /** The active job's paychecks left this year and pay periods a year. */
      checksLeft?: number;
      periodsPerYear?: number;
    })[];
    jointAccountTypes: MilestoneAccount[];
    afterTaxPlans: readonly AfterTaxPlan[];
    filingStatus?: string; // with the return's `spouses`: whether an HSA limit is shared
    spouses: readonly number[];
  } | null;
  /** The same summary on a full year at today's rate (`isFullYear`): the savings rate's, and this
   *  year's pay in every rule. The limits and the match stay on `contributions`, this year's. */
  fullYear: FullYearSummary | null;
  highIncomeThreshold: number;
  budgetLeft?: number | null; // savings.computeMonthlyLeft
  buyingMonths?: BuyingMonth[] | null; // investments.computeBuyingMonths
  brokerageGoals?: { name: string; targetYear: number }[] | null;
  /** The emergency fund goal's figures; null with no goal. */
  efund: EFundResult | null;
  mortgage: {
    loans: {
      id: number;
      principalAndInterest: string | number;
      pmi: string | number;
      insuranceAndTaxes: string | number;
      interestRate?: string | number | null;
    }[];
    activeLoanId: number | null;
    activeLoanResult: {
      remainingMonths: number;
      payoffDate: Date | string;
      currentBalance?: number;
      paidOffDate?: Date | string;
    } | null;
  } | null;
  projection: {
    projectionByYear: Parameters<typeof milestoneProjectionYears>[0];
    annualInflation: number;
  } | null;
  holdings: Parameters<typeof milestoneHoldings>[0] | null;
}): MilestoneInput {
  const { inputs, efund } = raw;

  let savings: MilestoneInput["savings"] = null;
  let match: MilestoneInput["match"] = null;
  let limits: MilestoneInput["limits"] = null;
  let retirementUnlimited: MilestoneInput["retirementUnlimited"] = null;
  let mega: MilestoneInput["megaBackdoor"] = null;
  const c = raw.contributions;
  // The match and the mega backdoor read each person's own cards, the current jobs'.
  const people = (c?.people ?? [])
    .map((p) => ({ ...p, accountTypes: currentCards(p.accountTypes) }))
    .filter((p) => p.accountTypes.length > 0);
  const yearly = raw.fullYear;
  const savers = countedPeople(yearly?.people ?? []);
  if (yearly && savers.length > 0) {
    // Money Guy's fixed rules (no display switch): the full year; step 6 Retirement, 7 adds Portfolio.
    const highIncome = isHighIncomeHousehold(
      householdTotalCompensation(yearly.people),
      raw.highIncomeThreshold,
    );
    const saved = (excludeMatch: boolean, includePortfolio: boolean) =>
      householdSavings(savers, yearly.jointAccountTypes, "projected", {
        excludeMatch,
        includePortfolio,
      });
    const breakdown = saved(highIncome, true);
    const retirementOnly = saved(highIncome, false);
    const withMatch = saved(false, true);
    savings = {
      rate: breakdown.rate,
      retirementRate: retirementOnly.rate,
      saved: breakdown.total,
      savedWithMatch: withMatch.total,
      compensation: breakdown.compensation,
      matchCounted: !highIncome,
      highIncome,
      highIncomeThreshold: raw.highIncomeThreshold,
      breakdown,
    };
  }
  if (c && people.length > 0) {
    const named = people.map((p) => ({ ...p, name: p.person.name }));
    const accounts = people
      .flatMap((p) => p.accountTypes)
      .concat(c.jointAccountTypes);
    match = {
      captured: sumBy(accounts, (a) => a.employerMatch),
      available: sumBy(accounts, (a) =>
        Math.max(a.employerMatch, a.employerMatchAvailable),
      ),
      shortfalls: matchShortfalls(named),
    };
    retirementUnlimited = retirementUnlimitedContributions(accounts);
    mega = named.flatMap((p) =>
      c.afterTaxPlans
        .filter((plan) => plan.personId === p.person.id)
        .map((plan) => ({ owner: p.name, ...plan })),
    );
    limits = householdLimits(c);
  }

  let mortgage: MilestoneInput["mortgage"] = null;
  const m = raw.mortgage;
  if (m) {
    const loan = m.loans.find((l) => l.id === m.activeLoanId);
    // A reached Paid Off Date reads as ended (`payoff`): the loan is not active.
    const owed = m.activeLoanResult;
    const active = Boolean(loan && owed && isLoanOwed(owed));
    mortgage = {
      active,
      monthlyHousingCost: loan
        ? Number(loan.principalAndInterest) +
          Number(loan.pmi) +
          Number(loan.insuranceAndTaxes)
        : 0,
      payoffYear: active && owed ? payoffYearOf(owed.payoffDate) : null,
      balance: active ? (owed?.currentBalance ?? null) : null,
      annualRate: loan?.interestRate != null ? Number(loan.interestRate) : null,
      principalAndInterest: loan ? Number(loan.principalAndInterest) : null,
    };
  }

  // Years before the records start (all zeros) say nothing: "net worth ≥ $0" would read as reached.
  const years = atFullYearPay(inputs, yearly).filter(
    (y) => y.isCurrent || y.netWorth !== 0 || y.liquid !== 0 || !!y.grossIncome,
  );
  return {
    asOfYear: inputs.asOf.year,
    years,
    projection: raw.projection && {
      years: milestoneProjectionYears(
        raw.projection.projectionByYear,
        inputs.years.at(-1)?.cash ?? 0,
      ),
      prices: {
        planStart: inputs.asOf,
        annualInflation: raw.projection.annualInflation,
      },
    },
    fiTarget: inputs.fiTarget,
    savings,
    match,
    limits,
    retirementUnlimited,
    efundMonths: checkupMonthsOf(efund),
    efundEssentialMonthly: efund ? efund.essentialMonthlyExpenses : null,
    mortgage,
    holdings: raw.holdings ? milestoneHoldings(raw.holdings) : null,
    checklist: inputs.checklist,
    customGoals: inputs.customGoals,
    debts: inputs.debts ?? null,
    otherDebt: inputs.otherDebt ?? null,
    raises: inputs.raises ?? null,
    borrowing: inputs.borrowing ?? null,
    buying: {
      months: raw.buyingMonths ?? null,
      downYears: inputs.downYears ?? [],
    },
    checkpointSource: inputs.checkpointSource,
    savingsTargetSource: inputs.savingsTargetSource,
    megaBackdoor: mega,
    brokerageGoals: raw.brokerageGoals ?? null,
    budgetLeft: raw.budgetLeft,
  };
}
