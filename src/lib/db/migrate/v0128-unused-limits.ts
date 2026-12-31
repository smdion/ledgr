/** Yearly limits Ledgr doesn't use, saved by older versions, leave the limits table. No figure reads
 *  one. Each one's year, name, value and note stay in a setting, for it can be a household's own. */
// No import from migration-converters.ts, which registers this one.
import { jsonArray, type Row, type Update } from "./converter-rows";
import type { RowDelete, RowInsert } from "./converter-writes";
import { rowsOf } from "./v0112-retirement-one-source";

const LIMITS = "contribution_limits";
const SETTINGS = "app_settings";

/** The setting that holds the limits taken out. Nothing reads it: it is there to put one back. */
export const KEPT_LIMITS_KEY = "contribution_limits_before_bridge";

/** Every limit this version uses. A version that adds one adds it here too (a test compares the
 *  list with TAX_LIMIT_KEYS), or a restore would take it out of the table. */
export const USED_LIMIT_TYPES: readonly string[] = [
  "401k_employee_limit",
  "401k_catchup_limit",
  "401k_super_catchup_limit",
  "401k_total_additions_limit",
  "401k_compensation_limit",
  "ira_limit",
  "ira_catchup_limit",
  "hsa_individual_limit",
  "hsa_family_limit",
  "hsa_catchup_limit",
  "standard_deduction_mfj",
  "standard_deduction_single",
  "standard_deduction_hoh",
  "additional_std_deduction_65_married",
  "additional_std_deduction_65_unmarried",
  "obbba_senior_deduction_per_person",
  "obbba_senior_deduction_phaseout_start_mfj",
  "obbba_senior_deduction_phaseout_start_unmarried",
  "obbba_senior_deduction_phaseout_rate",
  "obbba_senior_deduction_sunset_year",
  "child_tax_credit_per_child",
  "child_tax_credit_phaseout_start_mfj",
  "child_tax_credit_phaseout_start_other",
  "child_tax_credit_phaseout_per_1000",
  "ss_wage_base",
  "fica_ss_rate",
  "fica_medicare_rate",
  "fica_medicare_surtax_rate",
  "fica_medicare_surtax_threshold",
  "fica_medicare_surtax_liability_mfj",
  "fica_medicare_surtax_liability_single",
  "fica_medicare_surtax_liability_hoh",
  "roth_ira_phaseout_start_mfj",
  "roth_ira_phaseout_end_mfj",
  "roth_ira_phaseout_start_single",
  "roth_ira_phaseout_end_single",
  "roth_ira_phaseout_start_hoh",
  "roth_ira_phaseout_end_hoh",
  "ira_deduction_phaseout_start_mfj",
  "ira_deduction_phaseout_end_mfj",
  "ira_deduction_phaseout_start_single",
  "ira_deduction_phaseout_end_single",
  "ira_deduction_phaseout_start_hoh",
  "ira_deduction_phaseout_end_hoh",
  "hdhp_min_deductible_self",
  "hdhp_min_deductible_family",
  "qcd_annual_limit",
  "supplemental_tax_rate",
  "supplemental_mandatory_rate",
  "supplemental_mandatory_threshold",
];

/** A limit as the setting keeps it. */
const keptLimit = (row: Row) => ({
  taxYear: Number(row["tax_year"]),
  limitType: String(row["limit_type"]),
  value: String(row["value"]),
  notes: row["notes"] ?? null,
});

// Gated on a limit outside the list: a replay finds none left.
export const UNUSED_LIMITS_CONVERTER = {
  tables: [LIMITS, SETTINGS],
  runs: "afterSql",
  rowCounts: { grows: [SETTINGS], shrinks: [LIMITS] },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const unused = rowsOf(tables, LIMITS).filter(
      (row) => !USED_LIMIT_TYPES.includes(String(row["limit_type"])),
    );
    const deletes: RowDelete[] = unused.map((row) => ({
      table: LIMITS,
      id: Number(row["id"]),
    }));
    const updates: Update[] = [];
    const inserts: RowInsert[] = [];
    if (unused.length > 0) {
      const kept = rowsOf(tables, SETTINGS).find(
        (row) => row["key"] === KEPT_LIMITS_KEY,
      );
      const value = [
        ...((kept && jsonArray(kept["value"])) ?? []),
        ...unused.map(keptLimit),
      ];
      if (kept)
        updates.push({
          table: SETTINGS,
          id: Number(kept["id"]),
          set: { value },
        });
      else
        inserts.push({
          table: SETTINGS,
          row: { key: KEPT_LIMITS_KEY, value },
        });
    }
    return {
      updates,
      deletes,
      inserts,
      notes: [
        `${unused.length} yearly limits no figure uses taken out of the limits, kept in the setting ${KEPT_LIMITS_KEY}`,
      ],
    };
  },
} as const;
