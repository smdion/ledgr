/** The Dashboard's Retirement card: the plan's retirement money, contributions, limit room and
 *  nest egg, Retirement accounts only. */
import {
  categoriesWithIrsLimit,
  type AccountCategory,
} from "@/lib/config/account-types";
import { PERF_CATEGORY_RETIREMENT } from "@/lib/config/display-labels";
import { inMoneyParent } from "@/lib/config/in-money-parent";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import { sumBy } from "@/lib/utils/math";
import { filterYearByParentCategory } from "./parent-category-filter";
import { shownNestEgg, type NestEggPoint } from "./shown-nest-egg";
import { yearOneWithdrawal } from "./withdrawal-reading";

type TaxTypeMoney = {
  preTax: number;
  taxFree: number;
  hsa: number;
  afterTax: number;
};

/** The parts of a projection response the card's figures read. */
type CardProjection<Result> = {
  result: Result;
  settings: { retirementAge: number; endAge: number };
  irsGroupLimits: Record<string, number>;
  portfolioByTaxTypeByParentCat: Record<string, TaxTypeMoney>;
  contributionSpecs: readonly {
    category: AccountCategory;
    parentCategory?: string | null;
    baseAnnual: number;
    matchAnnual: number;
  }[];
  decumulationExpenses: number;
};

export function retirementFigures<
  Result extends {
    projectionByYear: EngineYearProjection[];
    sustainableWithdrawal: number;
  },
>(
  projected: CardProjection<Result>,
  currentAge: number,
  atRetirement: NestEggPoint | null | undefined,
) {
  const retirementResult = {
    ...projected.result,
    projectionByYear: projected.result.projectionByYear.map((yearRow) =>
      filterYearByParentCategory(yearRow, PERF_CATEGORY_RETIREMENT),
    ),
  };
  const retirementSpecs = projected.contributionSpecs.filter(
    inMoneyParent(PERF_CATEGORY_RETIREMENT),
  );
  const retirementPortfolio =
    projected.portfolioByTaxTypeByParentCat[PERF_CATEGORY_RETIREMENT];
  const { retirementAge, endAge } = projected.settings;
  const portfolioTotal = retirementPortfolio
    ? retirementPortfolio.preTax +
      retirementPortfolio.taxFree +
      retirementPortfolio.hsa +
      retirementPortfolio.afterTax
    : 0;
  const annualContributions = sumBy(retirementSpecs, (s) => s.baseAnnual);
  const employerContributions = sumBy(retirementSpecs, (s) => s.matchAnnual);
  // Room is measured against what goes into limited accounts only.
  const limitedContributions = sumBy(
    retirementSpecs.filter((s) =>
      categoriesWithIrsLimit().includes(s.category),
    ),
    (s) => s.baseAnnual,
  );
  // The household's limits, each shared limit counted once.
  const limits = sumBy(Object.values(projected.irsGroupLimits), (v) => v);
  return {
    retirementResult,
    retirementPortfolio,
    retirementAge,
    endAge,
    currentAge,
    portfolioTotal,
    annualContributions,
    employerContributions,
    yearsToRetirement: Math.max(0, retirementAge - currentAge),
    sustainableWithdrawal: yearOneWithdrawal(retirementResult)?.today,
    // Already retired: the figure is this year's close, so the label says this year.
    nestEggAge: Math.max(retirementAge, currentAge),
    // The nest egg reading's, in today's dollars; with no row at that age, today's portfolio.
    nestEggDisplay: atRetirement
      ? shownNestEgg(atRetirement, "real", portfolioTotal)
      : { kind: "baseline" as const, baseline: portfolioTotal },
    totalWithMatch: annualContributions + employerContributions,
    retirementBudget: projected.decumulationExpenses,
    taxAdvSpace:
      limits > 0 && limitedContributions < limits
        ? limits - limitedContributions
        : 0,
  };
}
