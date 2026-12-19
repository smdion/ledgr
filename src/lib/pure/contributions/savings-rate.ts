import { isRetirementMoney } from "@/lib/config/account-types";
import { safeDivide } from "@/lib/utils/math";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import type { ViewAwareTotals } from "./view-metrics";
import { endedJobMoneyIn, type EndedJobMoney } from "./ended-job-money";

/** The part of a card (AccountTypeSnapshot) householdSavings reads. */
type SavingsAccount = {
  endedJob?: EndedJobMoney | undefined;
  parentCategory: string;
  employeeContrib: number;
  tradContrib: number;
  taxFreeContrib: number;
  afterTaxContrib: number;
  hsaContrib: number;
  views: Record<ViewMode, { employeeContrib: number; totalContrib: number }>;
};

/** The part of a person (PersonSnapshot) the household savings rate reads. */
export type SavingsRatePerson = {
  totalCompensation?: number | null;
  salary?: number | null;
  accountTypes: SavingsAccount[];
  totals: {
    views: Record<
      ViewMode,
      Pick<
        ViewAwareTotals,
        | "retirementWithoutMatch"
        | "retirementWithMatch"
        | "portfolioWithoutMatch"
        | "portfolioWithMatch"
        | "compensation"
      >
    >;
  };
};

/** Everyone's total compensation (else salary): what `isHighIncomeHousehold` judges. */
export function householdTotalCompensation(
  people: Pick<SavingsRatePerson, "totalCompensation" | "salary">[],
): number {
  return people.reduce((s, d) => s + (d.totalCompensation ?? d.salary ?? 0), 0);
}

/** Whether the headline savings rate leaves the employer match out by default. A line not known
 *  yet (still loading) is never crossed; surfaces that judge with it wait. */
export function isHighIncomeHousehold(
  householdTotalComp: number,
  highIncomeThreshold: number | undefined,
): boolean {
  return (
    highIncomeThreshold !== undefined &&
    householdTotalComp >= highIncomeThreshold
  );
}

/** Who the household rate counts: everyone with a current job (a `result`) or a card. */
export const countedPeople = <
  P extends { result: unknown; accountTypes: readonly unknown[] },
>(
  people: readonly P[],
) => people.filter((p) => p.result != null || p.accountTypes.length > 0);

export type SavingsGroup = "retirement" | "portfolio";

const TREATMENTS = [
  ["preTax", "tradContrib"],
  ["taxFree", "taxFreeContrib"],
  ["afterTax", "afterTaxContrib"],
  ["hsa", "hsaContrib"],
] as const;
export type SavingsTreatment = (typeof TREATMENTS)[number][0];

/** Household savings rate for a view: all contributions over its compensation, by goal group, tax
 *  treatment (scaled to the view's employee dollars) and employer match, as shares of that pay. */
export function householdSavings(
  people: SavingsRatePerson[],
  jointAccounts: SavingsAccount[],
  viewMode: ViewMode,
  {
    excludeMatch,
    includePortfolio = true,
    jointPay = 0,
  }: {
    excludeMatch: boolean;
    /** Ended jobs' pay beside their money on the joint accounts (endedPayByCard). */
    jointPay?: number | undefined;
    /** false: Retirement accounts only (Portfolio money left out of the rate). */
    includePortfolio?: boolean;
  },
) {
  const compensation = people.reduce(
    (s, d) => s + d.totals.views[viewMode].compensation,
    jointPay,
  );
  const share = (n: number) => safeDivide(n, compensation, 0);
  const groupOf = (a: SavingsAccount): SavingsGroup =>
    isRetirementMoney(a.parentCategory) ? "retirement" : "portfolio";
  const groups = (["retirement", "portfolio"] as const).map((group) => {
    const persons = people.map((d) => d.totals.views[viewMode]);
    const joint = jointAccounts.filter((a) => groupOf(a) === group);
    const employee =
      persons.reduce((s, v) => s + v[`${group}WithoutMatch`], 0) +
      joint.reduce((s, a) => s + a.views[viewMode].employeeContrib, 0);
    const withMatch =
      persons.reduce((s, v) => s + v[`${group}WithMatch`], 0) +
      joint.reduce((s, a) => s + a.views[viewMode].totalContrib, 0);
    const accounts = [
      ...people.flatMap((d) =>
        d.accountTypes.filter((a) => groupOf(a) === group),
      ),
      ...joint,
    ];
    const plan = accounts.reduce((s, a) => s + a.employeeContrib, 0);
    const ended = endedJobMoneyIn(accounts, viewMode);
    const scale = safeDivide(employee - ended.total, plan, 0);
    const lines: { key: SavingsTreatment | "match"; share: number }[] =
      TREATMENTS.map(([key, field]) => {
        const planned = accounts.reduce((s, a) => s + a[field], 0);
        return { key, share: share(planned * scale + ended[key]) };
      });
    if (!excludeMatch)
      lines.push({ key: "match", share: share(withMatch - employee) });
    const total = excludeMatch ? employee : withMatch;
    return {
      group,
      total,
      share: share(total),
      lines: lines.filter((l) => l.share > 0),
    };
  });
  const counted = groups.filter(
    (g) => g.total !== 0 && (includePortfolio || g.group !== "portfolio"),
  );
  const total = counted.reduce((s, g) => s + g.total, 0);
  return { compensation, total, rate: share(total), groups: counted };
}

export type HouseholdSavings = ReturnType<typeof householdSavings>;
