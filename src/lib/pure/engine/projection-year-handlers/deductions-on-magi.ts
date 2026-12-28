/** A projected year's return deductions on a MAGI. */
import { returnDeductions } from "@/lib/pure/tax/return-deductions";
import { countOnReturn } from "../return-people";
import type { ProjectionContext } from "./types";

type TaxRates =
  ProjectionContext["input"]["decumulationDefaults"]["distributionTaxRates"];

/** The year's basic deduction with its §63(f) add-ons, ungrown, and its senior deduction on `magi`.
 *  `taxRates` are the year's own (`yearTaxRates`), `age` the primary person's. */
export function deductionsOnMagi(
  input: ProjectionContext["input"],
  { year, age, taxRates }: { year: number; age: number; taxRates: TaxRates },
  magi: number,
) {
  return returnDeductions({
    terms: {
      basic: taxRates.standardDeduction,
      addOnPerCondition: taxRates.additionalStdDeduction65PerSenior,
      senior: {
        perPerson: taxRates.obbbaSeniorDeductionPerPerson,
        phaseoutStart: taxRates.obbbaSeniorPhaseoutStart,
        phaseoutRate: taxRates.obbbaSeniorPhaseoutRate,
        sunsetYear: taxRates.obbbaSeniorSunsetYear,
      },
    },
    over65: countOnReturn(input, age, "taxAge65", year),
    magi,
    year,
  });
}
