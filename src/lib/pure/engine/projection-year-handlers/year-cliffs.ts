/** The decumulation year's IRMAA and ACA cliff checks. */
import { checkAca } from "../aca-check";
import { acaHouseholdSize } from "@/lib/config/aca-tables";
import type { DecumulationYear, ProjectionContext } from "./types";
import type { RepricedFlow } from "./conversion-year-reprice";
import { settleIrmaaCharge, type IrmaaCharge } from "./irmaa-charge";
import type { recordRetiredTaxYear } from "./whole-tax-year";

/** The year's IRMAA charge (the year-start one, else settled from the tax
 *  year it recorded) and the ACA cliff. */
export function yearCliffChecks(
  ctx: ProjectionContext,
  thisYear: DecumulationYear,
  flow: RepricedFlow,
  yearStartIrmaa: IrmaaCharge | undefined,
  { income, taxYear }: ReturnType<typeof recordRetiredTaxYear>,
) {
  const { input } = ctx;
  const { personsUnder65 } = thisYear;
  const { routeWarnings } = flow.route;
  const irmaa = yearStartIrmaa ?? settleIrmaaCharge(ctx, thisYear, taxYear);
  routeWarnings.push(...irmaa.warnings);

  // ACA: checked while anyone is under 65 (AGE_RULES.medicare, as IRMAA), on
  // the whole tax year, as the IRMAA tiers are.
  const acaResult = checkAca({
    enableAcaAwareness: input.enableAcaAwareness,
    anyPersonUnder65: personsUnder65 > 0,
    householdSize:
      input.householdSize ??
      acaHouseholdSize(input.perPersonBirthYears?.length, input.filingStatus),
    income,
    fplGrowthFactor: thisYear.tables.fplGrowthFactor,
    fplByHousehold: thisYear.taxRates.fplByHousehold,
  });
  const { acaStatus, acaMagiHeadroom } = acaResult;
  routeWarnings.push(...acaResult.warnings);

  return { irmaa, acaStatus, acaMagiHeadroom };
}
