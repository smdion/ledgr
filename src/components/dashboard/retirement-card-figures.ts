import { yearOfPlanAge } from "@/lib/pure/household/plan-age";
import { yearOneWithdrawal } from "@/lib/pure/retirement/withdrawal-reading";
import type { RouterOutputs } from "@/lib/trpc";
import { shownNestEgg } from "@/components/retirement-projection/shown-nest-egg";
import type { useDashboardProjection } from "@/lib/hooks/use-dashboard-projection";
import { sumBy } from "@/lib/utils/math";
import { categoriesWithIrsLimit } from "@/lib/config/account-types";
import { PERF_CATEGORY_RETIREMENT } from "@/lib/config/display-labels";
import { inMoneyParent } from "@/lib/config/in-money-parent";
import type { AccountCategory } from "@/lib/config/account-types";
import { filterYearByParentCategory } from "@/lib/pure/retirement/parent-category-filter";

export function retirementCardFigures(
  projected: Extract<
    NonNullable<ReturnType<typeof useDashboardProjection>["data"]>,
    { settings: unknown }
  > & {
    result: NonNullable<
      Extract<
        NonNullable<ReturnType<typeof useDashboardProjection>["data"]>,
        { settings: unknown }
      >["result"]
    >;
  },
  nestEgg: RouterOutputs["projection"]["readings"]["getNestEgg"] | undefined,
) {
  const { settings, irsGroupLimits, portfolioByTaxTypeByParentCat } = projected;
  const retirementResult = {
    ...projected.result,
    projectionByYear: projected.result.projectionByYear.map((yearRow) =>
      filterYearByParentCategory(yearRow, PERF_CATEGORY_RETIREMENT),
    ),
  };
  const years = retirementResult.projectionByYear;
  const retirementSpecs = projected.contributionSpecs.filter(
    inMoneyParent(PERF_CATEGORY_RETIREMENT),
  );
  const retPortfolio = portfolioByTaxTypeByParentCat[PERF_CATEGORY_RETIREMENT];
  const retirementAge = settings.retirementAge;
  const endAge = settings.endAge;
  const currentAge = years[0]?.age ?? 0;
  const firstRow = years[0] ?? {
    year: new Date().getFullYear(),
    age: currentAge,
  };
  const yearOf = (age: number) => yearOfPlanAge(firstRow, age);
  const portfolioTotal = retPortfolio
    ? retPortfolio.preTax +
      retPortfolio.taxFree +
      retPortfolio.hsa +
      retPortfolio.afterTax
    : 0;
  const annualContributions = sumBy(retirementSpecs, (s) => s.baseAnnual);
  const employerContributions = sumBy(retirementSpecs, (s) => s.matchAnnual);
  // Room is measured against what goes into limited accounts only.
  const limitedContributions = sumBy(
    retirementSpecs.filter((s) =>
      categoriesWithIrsLimit().includes(s.category as AccountCategory),
    ),
    (s) => s.baseAnnual,
  );
  // The household's limits, each shared limit counted once.
  const retLimits = sumBy(Object.values(irsGroupLimits), (v) => v);
  const yearsToRet = Math.max(0, retirementAge - currentAge);
  const sustainableWithdrawal = yearOneWithdrawal(retirementResult)?.today;
  // Already retired: the figure is this year's close, so the label says this year.
  const nestEggAge = Math.max(retirementAge, currentAge);
  // The nest egg reading's, in today's dollars; with no row at that age, today's portfolio.
  const atRetirement = nestEgg?.atRetirement;
  const nestEggDisplay = atRetirement
    ? shownNestEgg(atRetirement, "real", portfolioTotal)
    : { kind: "baseline" as const, baseline: portfolioTotal };
  const totalWithMatch = annualContributions + employerContributions;
  const retirementBudget = projected.decumulationExpenses;
  const taxAdvSpace =
    retLimits > 0 && limitedContributions < retLimits
      ? retLimits - limitedContributions
      : 0;

  return {
    settings,
    retirementResult,
    retPortfolio,
    retirementAge,
    endAge,
    currentAge,
    yearOf,
    portfolioTotal,
    annualContributions,
    employerContributions,
    yearsToRet,
    sustainableWithdrawal,
    nestEggAge,
    nestEggDisplay,
    totalWithMatch,
    retirementBudget,
    taxAdvSpace,
  };
}
