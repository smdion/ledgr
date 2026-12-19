/** Pure builders mapping app data (history, projection, contribution and holdings summaries)
 *  into the MilestoneInput that evaluateMilestones() judges. */
import type { RaiseYear } from "@/lib/pure/household/raise-history";
import type {
  BuyingMonth,
  DownYear,
} from "@/lib/pure/investments/always-buying";
import {
  getAccountTypeConfig,
  getAllCategories,
  isRetirementMoney,
  isRetirementParent,
  isTaxableCategory,
} from "@/lib/config/account-types";
import { canSwitchFunds } from "@/lib/pure/investments/fund-findings";
import { sharesHouseholdLimit } from "@/lib/pure/contributions/limit-coverage";
import type { AccountCategory } from "@/lib/config/account-types";
import {
  FUND_MAIN_BUCKET_SHARE,
  type SavingsTargetSource,
  type CheckpointSource,
} from "@/lib/config/milestones";
import type { CompositionBucket } from "@/lib/config/enum-values";
import { safeDivide, sumBy } from "@/lib/utils/math";
import { isLoanOwed } from "@/lib/pure/debts/loan-dates";
import type { EFundResult } from "@/lib/pure/savings/efund.types";
import { checkupMonthsOf } from "@/lib/pure/savings/efund";
import {
  householdSavings,
  householdTotalCompensation,
  isHighIncomeHousehold,
  withCurrentJob,
  type SavingsRatePerson,
} from "@/lib/pure/contributions/savings-rate";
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

/** Calendar year of a payoff date. A date-only string's year is read as written (its first four
 *  digits), never via `new Date()`, which reads a Jan 1 date as the prior year west of UTC. */
function payoffYearOf(payoffDate: Date | string): number {
  return typeof payoffDate === "string"
    ? Number(payoffDate.slice(0, 4))
    : payoffDate.getFullYear();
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
  grossIncome: number;
  perfContributions: number | null;
  perfEmployerMatch: number | null;
  perfGainLoss: number | null;
  aawScoreMarket: number;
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
    netWorth: row.netWorthMarket,
    liquid: row.portfolioTotal + row.cash,
    cash: row.cash,
    retirement,
    brokerage:
      retirement === null ? null : Math.max(0, row.portfolioTotal - retirement),
    grossIncome: row.grossIncome,
    contributions:
      !row.isCurrent &&
      row.perfContributions !== null &&
      row.perfEmployerMatch !== null
        ? row.perfContributions + row.perfEmployerMatch
        : null,
    gain: !row.isCurrent ? row.perfGainLoss : null,
    wealthScore: row.aawScoreMarket,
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
  /** The account's own parent category (Retirement / Portfolio). */
  parentCategory: string;
  limit: number;
  employeeContrib: number;
  totalContrib: number;
  /** A year's contributions through payroll (`bonusContrib` of it from bonus checks only), and outside it. */
  payrollDeductedContrib: number;
  bonusContrib: number;
  nonPayrollContrib: number;
  /** HSA coverage behind the limit; null/absent when not set. */
  hsaCoverageType?: string | null;
};

/** Contributions vs IRS limits per person per limit group; a household limit counts once only
 *  when shared (`sharesHouseholdLimit`). Employee money only unless `matchCountsTowardLimit`;
 *  "retirement" when any account is Retirement-parented. */
export function milestoneLimits(
  people: readonly {
    name: string;
    accountTypes: readonly LimitAccount[];
    /** Paychecks left this year, salary and pay periods a year (null: unknown). */
    checksLeft?: number | null;
    salary?: number | null;
    periodsPerYear?: number;
    spouse: boolean; // a joint-return spouse (returnSpouses): only they share a family HSA limit
  }[],
  joint: readonly LimitAccount[],
  filingStatus = "", // the household's filing status (whether an HSA limit is shared)
): MilestoneLimit[] {
  const rows = new Map<string, MilestoneLimit>();
  // Shared household limits, by limit group, from the spouses' and the joint accounts.
  const pool = people.filter((p) => p.spouse).flatMap((p) => p.accountTypes);
  const all = [...pool, ...joint];
  const shared = new Set(
    all.flatMap((a) => {
      const group = configOf(a.categoryKey)?.irsLimitGroup;
      if (!group) return [];
      const coverages = all
        .filter((b) => configOf(b.categoryKey)?.irsLimitGroup === group)
        .map((b) => b.hsaCoverageType ?? null);
      return sharesHouseholdLimit(a.categoryKey, filingStatus, coverages)
        ? [group]
        : [];
    }),
  );
  // Through payroll or outside it, from where the money goes today.
  const route = (a: LimitAccount): boolean | null =>
    a.payrollDeductedContrib > 0
      ? true
      : a.nonPayrollContrib > 0
        ? false
        : null;
  type Checks = Pick<MilestoneLimit, "checksLeft" | "checkRoom">;
  const add = (owner: string, a: LimitAccount, checks: Checks = {}) => {
    const config = configOf(a.categoryKey);
    // No limit found (IRS limits not entered yet): kept at 0, judged "not enough data".
    if (!config || !config.irsLimitGroup) return;
    const pooled = shared.has(config.irsLimitGroup) && pool.includes(a);
    const who = pooled ? "Household" : owner;
    const key = `${who}|${config.irsLimitGroup}`;
    const contributed = config.matchCountsTowardLimit
      ? a.totalContrib
      : a.employeeContrib;
    const retirement = isRetirementMoney(a.parentCategory);
    const existing = rows.get(key);
    if (existing) {
      existing.contributed += contributed;
      existing.limit = Math.max(existing.limit, a.limit);
      existing.retirement ||= retirement;
      existing.payroll = existing.payroll ?? route(a);
    } else {
      rows.set(key, {
        fooStep5: config.fooStep === 5,
        retirement,
        owner: who,
        label: config.displayLabel,
        contributed,
        limit: a.limit,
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
        composition: { buckets: Record<CompositionBucket, number> } | null;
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
      const buckets = h.facts.composition?.buckets;
      if (buckets && h.value)
        for (const [b, share] of Object.entries(buckets) as [
          CompositionBucket,
          number,
        ][]) {
          const cls = classOfBucket.get(b);
          if (!cls || share <= 0) continue;
          const w = where.get(cls) ?? { taxable: 0, sheltered: 0 };
          if (taxable) w.taxable += h.value * share;
          else w.sheltered += h.value * share;
          where.set(cls, w);
        }
      const er = h.facts.expenseRatio?.value;
      if (er == null || !buckets) continue;
      const main = (
        Object.entries(buckets) as [CompositionBucket, number][]
      ).find(([, share]) => share >= FUND_MAIN_BUCKET_SHARE);
      if (!main) continue;
      const key = String(h.securityId ?? h.symbol ?? h.name);
      funds.set(key, {
        name: h.symbol ?? h.name ?? "A fund",
        bucket: main[0],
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

/** After-tax ("mega backdoor") room per person under `irsLimitKeys.totalAdditions`: min(limit, pay)
 *  less base deferrals and match; no pay, none known or no limit row leaves the room unknown.
 *  Assumes one employer plan and no profit sharing. */
export function megaBackdoorRoom(
  people: readonly {
    name: string;
    /** Pay (salary + bonus), 415(c)'s cap; 0 or null reads as not known (no salary entry is 0). */
    compensation: number | null;
    accountTypes: readonly {
      categoryKey: string;
      employeeContrib: number;
      employerMatch: number;
    }[];
  }[],
  limitsRecord: Record<string, number>,
): NonNullable<MilestoneInput["megaBackdoor"]> {
  const out: NonNullable<MilestoneInput["megaBackdoor"]> = [];
  for (const p of people) {
    let plan = false;
    let limit: number | undefined;
    let base: number | undefined;
    let employee = 0;
    let employer = 0;
    for (const a of p.accountTypes) {
      const keys = configOf(a.categoryKey)?.irsLimitKeys;
      if (!keys?.totalAdditions) continue;
      plan = true;
      limit = limitsRecord[keys.totalAdditions];
      base = limitsRecord[keys.base];
      employee += a.employeeContrib;
      employer += a.employerMatch;
    }
    if (!plan) continue;
    const cap = limit && p.compensation ? Math.min(limit, p.compensation) : 0;
    out.push(
      cap && base !== undefined
        ? {
            owner: p.name,
            room: Math.max(0, cap - Math.min(employee, base) - employer),
            limit: cap,
          }
        : { owner: p.name, room: null, limit: null },
    );
  }
  return out;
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

/** Everything the app already computes → the engine's input. The one place these figures are mapped:
 *  the page and the dashboard card both read "liquid", the savings rate and housing cost from it. */
export function buildMilestoneInput(raw: {
  inputs: {
    asOfYear: number;
    years: MilestoneYear[];
    fiTarget: number | null;
    customGoals: CustomGoal[];
    checklist: MilestoneChecklist;
    checkpointSource: CheckpointSource;
    savingsTargetSource: SavingsTargetSource;
    debts?: MilestoneDebt[] | null;
    otherDebt?: { manual: number; creditCardMapped: number } | null;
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
    /** The year's IRS limits, by key. */
    limits?: Record<string, number>;
    filingStatus?: string; // with the return's `spouses`: whether an HSA limit is shared
    spouses: readonly number[];
  } | null;
  highIncomeThreshold: number;
  /** SimpleFIN deposit months (investments.computeBuyingMonths). */
  buyingMonths?: BuyingMonth[] | null;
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
  const cashToday = inputs.years.at(-1)?.cash ?? 0;

  let savings: MilestoneInput["savings"] = null;
  let match: MilestoneInput["match"] = null;
  let limits: MilestoneInput["limits"] = null;
  let retirementUnlimited: MilestoneInput["retirementUnlimited"] = null;
  let mega: MilestoneInput["megaBackdoor"] = null;
  const c = raw.contributions;
  // The match, the limits and the mega backdoor read each person's own account rows.
  const people = c?.people.filter((p) => p.accountTypes.length > 0) ?? [];
  const savers = c ? withCurrentJob(c.people) : [];
  // Savings figures once anyone has a current job (the reading's people) or rows of their own.
  if (c && (savers.length > 0 || people.length > 0)) {
    // Money Guy's fixed rules (no display switch): the full year; step 6 Retirement, 7 adds Portfolio.
    const highIncome = isHighIncomeHousehold(
      householdTotalCompensation(c.people),
      raw.highIncomeThreshold,
    );
    const saved = (excludeMatch: boolean, includePortfolio: boolean) =>
      householdSavings(savers, c.jointAccountTypes, "projected", {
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
    const named = people.map((p) => ({
      ...p,
      name: p.person.name,
      spouse: c.spouses.includes(p.person.id),
    }));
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
    mega = c.limits
      ? megaBackdoorRoom(
          named.map((p) => ({
            ...p,
            compensation: p.totalCompensation ?? p.salary ?? null,
          })),
          c.limits,
        )
      : null;
    limits = milestoneLimits(named, c.jointAccountTypes, c.filingStatus);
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
  const years = inputs.years.filter(
    (y) =>
      y.isCurrent || y.netWorth !== 0 || y.liquid !== 0 || y.grossIncome !== 0,
  );
  return {
    asOfYear: inputs.asOfYear,
    years,
    projection: raw.projection
      ? {
          years: milestoneProjectionYears(
            raw.projection.projectionByYear,
            cashToday,
          ),
          inflationRate: raw.projection.annualInflation,
        }
      : null,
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
  };
}
