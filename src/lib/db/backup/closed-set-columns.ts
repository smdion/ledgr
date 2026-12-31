/**
 * The text columns of the versioned tables that hold a value from a set the
 * config defines, and the check a restore or import runs on a backup's rows
 * once backup-transforms has brought them to today's schema.
 */
import { getTableColumns, getTableName, type Table } from "drizzle-orm";
import * as schema from "../schema-pg";
import { TAX_DATA_ORIGIN_VALUES } from "../migrate/reference-reconcile-core";
import { isPostgres } from "../dialect";
import { BackupRefusal, type BackupSource } from "./backup-refusal";
import { refuseOversizeNumbers } from "./numeric-columns";
import { nullDanglingLinks } from "./restore-dangling-links";
import {
  getAllCategories,
  PARENT_CATEGORY_VALUES,
} from "@/lib/config/account-types";
import { BUDGET_API_SERVICE_VALUES } from "@/lib/config/budget-apps";
import { FI_SPENDING_VALUES } from "@/lib/config/fi-spending";
import {
  RETURN_FILING_STATUS_VALUES,
  TAX_TABLE_ROWS,
  W4_FILING_STATUS_VALUES,
} from "@/lib/config/filing-status";
import { WITHDRAWAL_STRATEGY_VALUES } from "@/lib/config/withdrawal-strategies";
import { SIMULATION_PRESET_KEYS } from "@/lib/constants";
import { RETURN_SOURCES } from "@/lib/constants/return-source";
import { WITHDRAWAL_ROUTING_MODES } from "@/lib/config/withdrawal-routing";
import {
  ACCOUNT_OWNERSHIP_VALUES,
  API_SYNC_DIRECTION_VALUES,
  COMPOSITION_BUCKET_VALUES,
  CONTRIBUTION_SCALING_VALUES,
  COUNTS_AS_VALUES,
  DEBT_KIND_VALUES,
  EMPLOYER_MATCH_TYPE_VALUES,
  FACTS_BASIS_VALUES,
  HOLDING_PERIOD_BASIS_VALUES,
  HOLDING_SOURCE_VALUES,
  HSA_COVERAGE_TYPE_VALUES,
  INVESTMENT_TRANSACTION_KIND_VALUES,
  MATCH_TAX_TREATMENT_VALUES,
  PORTFOLIO_TAX_TYPE_VALUES,
  RETIREMENT_BEHAVIOR_VALUES,
  RETURN_FIGURE_KIND_VALUES,
  SECURITY_FACT_SOURCE_VALUES,
  SECURITY_KIND_VALUES,
  TARGET_MODE_VALUES,
  TAX_TREATMENT_VALUES,
  UTILITY_KIND_VALUES,
  UTILITY_SOURCE_VALUES,
  UTILITY_UNIT_VALUES,
} from "@/lib/config/enum-values";

export type ClosedSetColumn = {
  table: string;
  column: string;
  values: readonly string[];
  nullable: boolean;
  /** A screen sets the column again, so text outside the set goes in as it is and the pages that
   *  read it stop (server/services/stored-values). In any other column it is refused. */
  hasScreen: boolean;
};

type SelectOf<T extends Table> = T["$inferSelect"];
type ColumnSets<T extends Table> = {
  [K in keyof SelectOf<T>]?: readonly NonNullable<SelectOf<T>[K]>[];
};

/** A table's closed-set columns, `onScreen` naming the ones a screen sets. */
function columnsOf<T extends Table>(
  table: T,
  sets: ColumnSets<T>,
  onScreen: (keyof ColumnSets<T>)[] = [],
): ClosedSetColumn[] {
  const columns = new Map(Object.entries(getTableColumns(table)));
  return Object.entries(sets).map(([key, values]) => {
    const column = columns.get(key)!;
    return {
      table: getTableName(table),
      column: column.name,
      values: [...(values ?? [])].map(String),
      nullable: !column.notNull,
      hasScreen: onScreen.some((k) => k === key),
    };
  });
}

/** Every closed-set column of a versioned table, built from today's config. */
export function closedSetColumns(): ClosedSetColumn[] {
  const s = schema;
  const categories = getAllCategories();
  const parent = PARENT_CATEGORY_VALUES;
  const origin = TAX_DATA_ORIGIN_VALUES;
  const service = BUDGET_API_SERVICE_VALUES;
  return [
    ...columnsOf(
      s.retirementSettings,
      {
        withdrawalStrategy: WITHDRAWAL_STRATEGY_VALUES,
        withdrawalRoutingMode: WITHDRAWAL_ROUTING_MODES,
        filingStatus: RETURN_FILING_STATUS_VALUES,
      },
      ["withdrawalStrategy", "withdrawalRoutingMode", "filingStatus"],
    ),
    ...columnsOf(
      s.retirementProfiles,
      {
        growthChoice: SIMULATION_PRESET_KEYS,
        glidePath: SIMULATION_PRESET_KEYS,
        returnSource: RETURN_SOURCES,
        fiSpending: FI_SPENDING_VALUES,
      },
      ["growthChoice", "returnSource", "fiSpending"],
    ),
    ...columnsOf(s.netWorthAnnual, { fiSpending: FI_SPENDING_VALUES }),
    ...columnsOf(s.savingsGoals, { targetMode: TARGET_MODE_VALUES }),
    ...columnsOf(
      s.contributionAccounts,
      {
        parentCategory: parent,
        accountType: categories,
        taxTreatment: TAX_TREATMENT_VALUES,
        employerMatchType: EMPLOYER_MATCH_TYPE_VALUES,
        employerMatchTaxTreatment: MATCH_TAX_TREATMENT_VALUES,
        hsaCoverageType: HSA_COVERAGE_TYPE_VALUES,
        ownership: ACCOUNT_OWNERSHIP_VALUES,
      },
      ["employerMatchType"],
    ),
    ...columnsOf(s.portfolioAccounts, {
      parentCategory: parent,
      accountType: categories,
      taxType: PORTFOLIO_TAX_TYPE_VALUES,
    }),
    ...columnsOf(s.performanceAccounts, {
      parentCategory: parent,
      accountType: categories,
      ownershipType: ACCOUNT_OWNERSHIP_VALUES,
      retirementBehavior: RETIREMENT_BEHAVIOR_VALUES,
      contributionScaling: CONTRIBUTION_SCALING_VALUES,
    }),
    ...columnsOf(s.accountPerformance, { parentCategory: parent }),
    ...columnsOf(s.taxBrackets, {
      filingStatus: W4_FILING_STATUS_VALUES,
      origin,
    }),
    ...columnsOf(s.ltcgBrackets, { filingStatus: TAX_TABLE_ROWS, origin }),
    ...columnsOf(s.irmaaBrackets, { filingStatus: TAX_TABLE_ROWS, origin }),
    ...columnsOf(s.contributionLimits, { origin }),
    ...columnsOf(s.budgetItems, {
      apiSyncDirection: API_SYNC_DIRECTION_VALUES,
      countsAs: COUNTS_AS_VALUES,
    }),
    ...columnsOf(s.budgetItemCategoryLinks, {
      service,
      syncDirection: API_SYNC_DIRECTION_VALUES,
    }),
    ...columnsOf(s.savingsGoalCategoryLinks, { service }),
    ...columnsOf(s.debts, { kind: DEBT_KIND_VALUES }),
    ...columnsOf(s.utilityService, {
      kind: UTILITY_KIND_VALUES,
      usageUnit: UTILITY_UNIT_VALUES,
    }),
    ...columnsOf(s.utilityReading, { source: UTILITY_SOURCE_VALUES }),
    ...columnsOf(s.securities, {
      kind: SECURITY_KIND_VALUES,
      factsBasis: FACTS_BASIS_VALUES,
    }),
    ...columnsOf(s.securityFacts, { source: SECURITY_FACT_SOURCE_VALUES }),
    ...columnsOf(s.holdingObservations, { source: HOLDING_SOURCE_VALUES }),
    ...columnsOf(s.holdingPeriods, { basis: HOLDING_PERIOD_BASIS_VALUES }),
    ...columnsOf(s.investmentTransactions, {
      kindOverride: INVESTMENT_TRANSACTION_KIND_VALUES,
    }),
    ...columnsOf(s.assetClassBuckets, { bucket: COMPOSITION_BUCKET_VALUES }),
    ...columnsOf(s.assetClassParams, { kind: RETURN_FIGURE_KIND_VALUES }),
  ];
}

/** A backup value outside its set, and the rows that held it. */
export type OutsideValue = {
  table: string;
  column: string;
  value: unknown;
  rows: number;
};

/** A table as the refusal names it: its own name in words, but for the snapshots' balances. */
function tableText(table: string): string {
  if (table === getTableName(schema.portfolioAccounts))
    return "Portfolio balances";
  const words = table.replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A backup holding values Ledgr doesn't have in columns no screen sets.
 *  Thrown before anything is written. */
export class ClosedSetRefusal extends BackupRefusal {
  constructor(readonly outside: OutsideValue[]) {
    const values = outside.map(
      ({ table, column, value, rows }) =>
        `${tableText(table)}: ${column.replace(/_/g, " ")} ${JSON.stringify(value)} (${rows} ${rows === 1 ? "row" : "rows"})`,
    );
    super(
      `This backup can't be restored. It holds values Ledgr can't use, and no screen could fix them afterwards: ${values.join("; ")}. Nothing was changed. Choose another version or an earlier backup.`,
    );
    this.name = "ClosedSetRefusal";
  }
}

function isRow(row: unknown): row is Record<string, unknown> {
  return typeof row === "object" && row !== null;
}

function goesIn(col: ClosedSetColumn, value: unknown): boolean {
  if (value === null) return col.nullable;
  return (
    typeof value === "string" && (col.hasScreen || col.values.includes(value))
  );
}

/** Throws ClosedSetRefusal for a value that can't go in, naming each once with
 *  its rows. A row without the column is left to the insert. */
function refuseOutsideValues(tables: Record<string, unknown[]>): void {
  const refused = new Map<string, OutsideValue>();
  for (const col of closedSetColumns())
    for (const record of tables[col.table] ?? []) {
      if (!isRow(record) || !(col.column in record)) continue;
      const value = record[col.column];
      if (goesIn(col, value)) continue;
      const key = `${col.table}\0${col.column}\0${JSON.stringify(value)}`;
      const seen = refused.get(key);
      if (seen) seen.rows++;
      else
        refused.set(key, {
          table: col.table,
          column: col.column,
          value,
          rows: 1,
        });
    }
  if (refused.size > 0) throw new ClosedSetRefusal([...refused.values()]);
}

/** A backup's rows with its dangling SET NULL links set to null
 *  (restore-dangling-links), and their notes; a closed-set value no screen
 *  sets again is refused, and on PostgreSQL a number too large for its column. */
function checkBackupRows(
  tables: Record<string, unknown[]>,
  from: BackupSource,
) {
  if (isPostgres()) refuseOversizeNumbers(tables, from);
  const checked = nullDanglingLinks(tables, from);
  refuseOutsideValues(checked.tables);
  return checked;
}

/** The check on a stored version's rows (a refusal says to restore another). */
export const checkRestoredValues = (tables: Record<string, unknown[]>) =>
  checkBackupRows(tables, "restore");

/** The check on an uploaded backup file's rows. */
export const checkImportedValues = (tables: Record<string, unknown[]>) =>
  checkBackupRows(tables, "import");
