/** The engine payload's tax year. */
import { filingRules } from "@/lib/config/filing-status";
import type {
  retirementFilingStatus,
  workingYearsFilingStatus,
} from "@/lib/pure/tax/filing-status";
import {
  rateTableFor,
  type RateTableRow,
  type RateTables,
} from "@/lib/pure/tax/rate-tables";
import {
  resolveTaxParams,
  type TaxParamsRowSets,
  type TaxSection,
} from "@/lib/pure/tax/resolve-tax-params";
import {
  planTaxTables,
  type TaxYearInput,
} from "@/lib/pure/tax/distribution-tax-rates";
import type { IrsLimitYears } from "@/lib/pure/tax/stored-tax-year";
import { IRMAA_TABLES_LABEL } from "@/lib/config/settings-sections";
import { HELD_LIMIT_KEYS } from "@/lib/config/tax-limit-keys";

/**
 * The tax year every per-year slice is resolved on, through one call,
 * and the plan's rate table. A missing table stops the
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
  rateTables: RateTables,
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
  const statusRates = (year: number) =>
    statusRateTable(rateTables, year, filingStatus);
  const bracketData = statusRates(sectionYears.withholding);
  const earlier = earlierTaxYears(rows, statusRates, asOfYear, latestTaxYear);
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
  };
}

/** The return working years file when this year's status isn't the plan's own: that status with its
 *  tables, resolved as the plan's are (`resolvedOn`). None when the two are the same. */
export function workingYearReturnOf(
  filingStatus: ReturnType<typeof workingYearsFilingStatus>,
  plansStatus: ReturnType<typeof retirementFilingStatus>,
  resolvedOn: (
    status: NonNullable<typeof filingStatus>,
  ) => ReturnType<typeof resolveTaxYear>,
) {
  if (!filingStatus || filingStatus === plansStatus) return undefined;
  const {
    resolvedTax,
    earlierTaxYears: earlier,
    ...own
  } = resolvedOn(filingStatus);
  const newest = {
    ...own,
    limitsMap: resolvedTax.limits,
    sectionYears: resolvedTax.sectionYears,
  };
  return {
    filingStatus,
    taxTables: planTaxTables(newest, earlier, filingStatus),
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

/** The filing status's rate table for a stored tax year. No status set: an
 *  empty table, and no projection runs. */
function statusRateTable(
  rateTables: RateTables,
  year: number,
  filingStatus: ReturnType<typeof retirementFilingStatus>,
): RateTableRow[] {
  if (filingStatus === null) return [];
  const { survivorRow } = filingRules(filingStatus);
  const table = rateTableFor(rateTables, year, survivorRow);
  if (!table) throw new Error(`No ${filingStatus} income tax rate table.`);
  return table;
}

/**
 * Each stored tax year before the plan's newest that a year from `asOfYear` on reads, oldest
 * first, resolved as the newest is. A year missing a table is kept and reads it from the newest
 * complete year at or before it, else the oldest (`sectionYears`).
 */
function earlierTaxYears(
  rows: TaxParamsRowSets,
  statusRates: (year: number) => RateTableRow[],
  asOfYear: number,
  newestYear: number,
) {
  const years: TaxYearInput[] = [];
  for (let year = asOfYear; year < newestYear; year++) {
    const resolved = resolveYear(rows, year);
    const taken = years.at(-1)?.latestTaxYear;
    if (resolved.resolvedYear >= newestYear || resolved.resolvedYear === taken)
      continue;
    const { ltcgByStatus, irmaaByStatus, sectionYears } = resolved;
    if (!everyTableYear(sectionYears) || !ltcgByStatus || !irmaaByStatus)
      continue;
    years.push({
      limitsMap: resolved.limits,
      bracketData: statusRates(sectionYears.withholding),
      ltcgBracketData: ltcgByStatus,
      irmaaBracketData: irmaaByStatus,
      latestTaxYear: resolved.resolvedYear,
      sectionYears,
    });
  }
  return years;
}
