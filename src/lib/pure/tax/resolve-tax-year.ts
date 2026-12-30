/** The engine payload's tax year. */
import { filingRules } from "@/lib/config/filing-status";
import type { retirementFilingStatus } from "@/lib/pure/tax/filing-status";
import {
  readWithholdingTables,
  resolveTaxParams,
  type TaxParamsRowSets,
  type TaxSection,
} from "@/lib/pure/tax/resolve-tax-params";
import type { TaxYearInput } from "@/lib/pure/tax/distribution-tax-rates";
import type { IrsLimitYears } from "@/lib/pure/tax/stored-tax-year";
import { IRMAA_TABLES_LABEL } from "@/lib/config/settings-sections";
import { HELD_LIMIT_KEYS } from "@/lib/config/tax-limit-keys";

/**
 * The tax year every per-year slice is resolved on, through one call,
 * and the plan's withholding table. A missing table stops the
 * projection rather than pricing that tax at a guess.
 */
export function resolveTaxYear(
  filingStatus: ReturnType<typeof retirementFilingStatus>,
  retProfiles: readonly { id: number; taxParamsYear: number | null }[],
  activeProfileId: number | null,
  allTaxParams: TaxParamsRowSets["vintage"],
  allLimits: TaxParamsRowSets["contributionLimits"],
  allTaxBrackets: TaxParamsRowSets["withholdingBrackets"],
  allLtcgBrackets: TaxParamsRowSets["ltcgBrackets"],
  allIrmaaBrackets: TaxParamsRowSets["irmaaBrackets"],
  asOfYear: number,
) {
  const rows: TaxParamsRowSets = {
    vintage: allTaxParams,
    contributionLimits: allLimits,
    withholdingBrackets: allTaxBrackets,
    ltcgBrackets: allLtcgBrackets,
    irmaaBrackets: allIrmaaBrackets,
  };
  // The active profile's pinned year (`tax_params_year`, null: the newest
  // enacted), even for a historical snapshot. An unseeded pin year takes
  // the newest earlier one: the projection grows it forward.
  const activeProfile = retProfiles.find((p) => p.id === activeProfileId);
  const requestedTaxYear = activeProfile?.taxParamsYear ?? undefined;
  const resolvedTax = resolveYear(rows, requestedTaxYear);
  const latestTaxYear = resolvedTax.resolvedYear;
  // No complete year of a table means an emptied one (the tax-data file is
  // applied on every start and restore). Nothing stands in for it.
  const sectionNames: Record<TaxSection, string> = {
    withholding: "withholding tables (Tax Brackets)",
    ltcg: "capital-gains brackets (LTCG Brackets)",
    irmaa: IRMAA_TABLES_LABEL,
  };
  const missingSections = resolvedTax.missing;
  const { sectionYears } = resolvedTax;
  const ltcgBracketData = resolvedTax.ltcgByStatus;
  const irmaaBracketData = resolvedTax.irmaaByStatus;
  if (!everyTableYear(sectionYears) || !ltcgBracketData || !irmaaBracketData)
    throw new Error(
      `Tax data is missing: no complete year of ${
        missingSections.map((s) => sectionNames[s]).join(", ") || "a tax table"
      } (Settings → Reference Data).`,
    );

  // A complete year has every status's table: never a guessed empty one.
  const withholding = statusWithholding(resolvedTax, filingStatus);
  if (!withholding) throw new Error(`No ${filingStatus} withholding table.`);
  const { bracketData, rateNotes } = withholding;
  const earlier = earlierTaxYears(rows, filingStatus, asOfYear, latestTaxYear);
  // The IRS limits of the same stored years: each projection year, and the
  // pages' year-0 caps, read their own (`yearIrsLimits`).
  const irsLimitYears: IrsLimitYears = {
    limits: resolvedTax.limits,
    limitsYear: latestTaxYear,
    ...(earlier.length > 0 && {
      earlierLimits: earlier.map((y) => ({
        year: y.latestTaxYear,
        limits: y.limitsMap,
      })),
    }),
    held: HELD_LIMIT_KEYS,
  };

  return {
    resolvedTax: { ...resolvedTax, sectionYears },
    latestTaxYear,
    earlierTaxYears: earlier,
    irsLimitYears,
    ltcgBracketData,
    irmaaBracketData,
    bracketData,
    rateNotes,
  };
}

/** A year's limits and each table from its own newest complete year (a new
 *  year's limits can land before its withholding/LTCG/IRMAA tables): the
 *  engine grows each from that year. */
function resolveYear(rows: TaxParamsRowSets, year: number | undefined) {
  return resolveTaxParams(rows, year, { onMissing: "nearest" });
}

/** True when every table has a complete year (`missing` is empty). */
function everyTableYear(
  sectionYears: Record<TaxSection, number | null>,
): sectionYears is Record<TaxSection, number> {
  return Object.values(sectionYears).every((year) => year != null);
}

/** The filing status's withholding table, read as the paycheck reads it (a
 *  negative rate reads as 0% with a note, the stored table kept); null when
 *  the year has none. No status set: an empty table, and no projection runs. */
function statusWithholding(
  resolved: ReturnType<typeof resolveYear>,
  filingStatus: ReturnType<typeof retirementFilingStatus>,
) {
  if (filingStatus === null) return { bracketData: [], rateNotes: [] };
  const withholding =
    resolved.withholdingBrackets?.[filingRules(filingStatus).survivorRow]
      ?.false;
  if (!withholding) return null;
  const { tables, rateNotes } = readWithholdingTables([
    {
      filingStatus,
      w4Checkbox: false,
      brackets: withholding as {
        threshold: number;
        baseWithholding: number;
        rate: number;
      }[],
    },
  ]);
  return { bracketData: tables[0]!.brackets, rateNotes };
}

/**
 * Each stored tax year before the plan's newest that a year from `asOfYear` on reads, oldest
 * first, resolved as the newest is. A year missing a table is kept and reads it from the newest
 * complete year at or before it, else the oldest (`sectionYears`).
 */
function earlierTaxYears(
  rows: TaxParamsRowSets,
  filingStatus: ReturnType<typeof retirementFilingStatus>,
  asOfYear: number,
  newestYear: number,
) {
  const years: TaxYearInput[] = [];
  for (let year = asOfYear; year < newestYear; year++) {
    const resolved = resolveYear(rows, year);
    const taken = years.at(-1)?.latestTaxYear;
    if (resolved.resolvedYear >= newestYear || resolved.resolvedYear === taken)
      continue;
    const withholding = statusWithholding(resolved, filingStatus);
    const { ltcgByStatus, irmaaByStatus, sectionYears } = resolved;
    if (
      !withholding ||
      !everyTableYear(sectionYears) ||
      !ltcgByStatus ||
      !irmaaByStatus
    )
      continue;
    years.push({
      limitsMap: resolved.limits,
      bracketData: withholding.bracketData,
      ltcgBracketData: ltcgByStatus,
      irmaaBracketData: irmaaByStatus,
      latestTaxYear: resolved.resolvedYear,
      sectionYears,
    });
  }
  return years;
}
