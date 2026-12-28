/** ACA: checks if MAGI crosses the ACA subsidy cliff (pre-65 retirees). */
import { roundToCents } from "../../utils/math";
import { getAcaSubsidyCliff } from "../../config/aca-tables";
import type { ProjectionReason } from "../../config/projection-notes";
import { yearMagi, type MagiIncome } from "@/lib/pure/tax/year-income";
import type { EngineDecumulationYear } from "./types/projection-result";

export interface AcaInput {
  enableAcaAwareness: boolean | undefined;
  /** Anyone has a retired month before Medicare (it ends the credit only for the person on it). */
  monthBeforeMedicare: boolean;
  householdSize: number;
  /** The year's income; ACA's MAGI adds the whole Social Security benefit. */
  income: MagiIncome<"aca">;
  /** `(1 + inflationRate) ^ (year - fplYear)` (bracket-growth.ts `taxTableYears`); grows the
   *  400%-FPL cliff forward. Required so no caller skips growth by omission. */
  fplGrowthFactor: number;
  /** The coverage year's poverty levels (`fpl_by_household`). */
  fplByHousehold: Record<number, number>;
}

interface AcaResult {
  acaStatus: EngineDecumulationYear["acaStatus"];
  acaMagiHeadroom: number;
  warnings: ProjectionReason[];
}

/**
 * Check if projected MAGI stays below the ACA subsidy cliff.
 * Reports headroom and warns if cliff is exceeded.
 */
export function checkAca(input: AcaInput): AcaResult {
  const {
    enableAcaAwareness,
    monthBeforeMedicare,
    householdSize,
    income,
    fplGrowthFactor,
    fplByHousehold,
  } = input;

  const warnings: ProjectionReason[] = [];

  if (!enableAcaAwareness || !monthBeforeMedicare) {
    return { acaStatus: "not_checked", acaMagiHeadroom: 0, warnings };
  }

  // The coverage year's 400%-FPL cliff, grown forward.
  const acaCliff = roundToCents(
    getAcaSubsidyCliff(householdSize, fplByHousehold) * fplGrowthFactor,
  );
  const projectedMagi = yearMagi(income, "aca");
  const acaMagiHeadroom = roundToCents(Math.max(0, acaCliff - projectedMagi));
  // Not more than 400% keeps the credit (IRC 36B(c)(1)(A)), to the cent.
  const acaStatus = projectedMagi <= acaCliff ? "kept" : "lost";

  if (acaStatus === "lost") {
    const overage = roundToCents(projectedMagi - acaCliff);
    // Brokerage gains also erode the premium credit below the cliff, so the
    // engine doesn't re-rank withdrawals; it reports whether sourcing the
    // overage from Roth (no MAGI) would have stayed under the cliff.
    warnings.push({
      kind: "aca-subsidy-lost",
      magi: projectedMagi,
      cliff: acaCliff,
      over: overage,
      brokerageCovers: income.realizedGains >= overage,
    });
  }

  return { acaStatus, acaMagiHeadroom, warnings };
}
