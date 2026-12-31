import { isRetirementMoney } from "@/lib/config/account-types";
import { roundToCents, safeDivide, sumBy } from "@/lib/utils/math";
import { marksOfTotal, type SoFarMarks } from "./money-so-far";
import type { ViewMode } from "./view-mode";
import type { ViewAwareTotals } from "./view-metrics";
import type { TaxSideMoney } from "./tax-side-money";

/** The part of a card (AccountTypeSnapshot) the savings rate reads (`endedJob`: currentCards). */
export type SavingsAccount = {
  endedJob?: true | undefined;
  parentCategory: string;
  taxSides: Record<ViewMode, TaxSideMoney>;
  soFar: SoFarMarks;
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
export type SavingsTreatment = keyof TaxSideMoney;

/** Household savings rate for a view: all contributions over its compensation, by goal group, tax
 *  treatment (each card's own money in the view) and employer match, as shares of that pay. */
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
  const allAccounts = [
    ...people.flatMap((d) => d.accountTypes),
    ...jointAccounts,
  ];
  const accountsOf = (group: SavingsGroup) =>
    allAccounts.filter((a) => groupOf(a) === group);
  const groups = (["retirement", "portfolio"] as const).map((group) => {
    const persons = people.map((d) => d.totals.views[viewMode]);
    const joint = jointAccounts.filter((a) => groupOf(a) === group);
    const employee =
      persons.reduce((s, v) => s + v[`${group}WithoutMatch`], 0) +
      joint.reduce((s, a) => s + a.views[viewMode].employeeContrib, 0);
    const withMatch =
      persons.reduce((s, v) => s + v[`${group}WithMatch`], 0) +
      joint.reduce((s, a) => s + a.views[viewMode].totalContrib, 0);
    const accounts = accountsOf(group);
    const line = (key: SavingsTreatment) => ({
      key,
      share: share(sumBy(accounts, (a) => a.taxSides[viewMode][key])),
    });
    const lines: { key: SavingsTreatment | "match"; share: number }[] = [
      line("preTax"),
      line("taxFree"),
      line("afterTax"),
      line("hsa"),
    ];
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
  return {
    compensation,
    total,
    rate: share(total),
    groups: counted,
    /** What is known of each total's money so far (Year to date only): a group with none of it
     *  recorded has no entry in `groups`. */
    soFar: {
      retirement: marksOfTotal(accountsOf("retirement")),
      portfolio: marksOfTotal(accountsOf("portfolio")),
      total: marksOfTotal(
        includePortfolio ? allAccounts : accountsOf("retirement"),
      ),
    },
  };
}

export type HouseholdSavings = ReturnType<typeof householdSavings>;

/** The employer's part of the household's savings: them with its match, less them without. */
export const employerMatchIn = (
  withMatch: Pick<HouseholdSavings, "total">,
  withoutMatch: Pick<HouseholdSavings, "total">,
): number => roundToCents(withMatch.total - withoutMatch.total);
