/**
 * The closed-set table and the check an import or restore runs with it.
 *
 * The walk: every text column the schema types by a union (its `$type`) is
 * listed in UNION_TYPED below, and the type check fails on one that isn't.
 * Each listed column of a versioned table must be in closedSetColumns().
 */
import { describe, it, expect, vi } from "vitest";
import { getTableColumns, getTableName } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import * as pgSchema from "@/lib/db/schema-pg";
import { VERSION_TABLE_NAMES } from "@/lib/db/backup/version-tables";
import {
  ClosedSetRefusal,
  closedSetColumns,
  checkImportedValues,
  checkRestoredValues,
} from "@/lib/db/backup/closed-set-columns";
import { storedStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { VERSION_PREVIEW_WITHHELD_TABLES } from "@/lib/db/backup/version-tables";

vi.mock("@/lib/logger", () => ({ log: vi.fn(), logWarnOnce: vi.fn() }));

type Schema = typeof pgSchema;
type TableExport = {
  [N in keyof Schema]: Schema[N] extends PgTable ? N : never;
}[keyof Schema];
/** Keys whose select type is a string union narrower than `string`. */
type UnionKeys<T> = {
  [K in keyof T]-?: NonNullable<T[K]> extends string
    ? string extends NonNullable<T[K]>
      ? never
      : K
    : never;
}[keyof T];
type UnionTypedColumn = {
  [N in TableExport]: `${N}.${UnionKeys<Schema[N]["$inferSelect"]> & string}`;
}[TableExport];

// A plain-text column is not union-typed (the walk tells them apart).
// @ts-expect-error -- account_type is stored as plain text
const plainText: UnionTypedColumn = "contributionAccounts.accountType";

/** Every union-typed text column: checked on import, or not in a backup. */
const UNION_TYPED: Record<UnionTypedColumn, "checked" | "not versioned"> = {
  "budgetApiCache.service": "not versioned",
  "taxDataUpdates.status": "not versioned",
  "securities.kind": "checked",
  "securities.factsBasis": "checked",
  "securityFacts.source": "checked",
  "holdingObservations.source": "checked",
  "holdingPeriods.basis": "checked",
  "investmentTransactions.kindOverride": "checked",
  "budgetItems.apiSyncDirection": "checked",
  "budgetItems.countsAs": "checked",
  "budgetItemCategoryLinks.service": "checked",
  "budgetItemCategoryLinks.syncDirection": "checked",
  "contributionAccounts.taxTreatment": "checked",
  "contributionAccounts.employerMatchType": "checked",
  "contributionAccounts.employerMatchTaxTreatment": "checked",
  "contributionAccounts.hsaCoverageType": "checked",
  "contributionAccounts.ownership": "checked",
  "contributionLimits.origin": "checked",
  "assetClassBuckets.bucket": "checked",
  "assetClassParams.kind": "checked",
  "debts.kind": "checked",
  "utilityService.kind": "checked",
  "utilityService.usageUnit": "checked",
  "utilityReading.source": "checked",
  "performanceAccounts.ownershipType": "checked",
  "performanceAccounts.retirementBehavior": "checked",
  "performanceAccounts.contributionScaling": "checked",
  "portfolioAccounts.taxType": "checked",
  "retirementProfiles.growthChoice": "checked",
  "retirementProfiles.glidePath": "checked",
  "retirementProfiles.returnSource": "checked",
  "retirementSettings.filingStatus": "checked",
  "retirementProfiles.fiSpending": "checked",
  "netWorthAnnual.fiSpending": "checked",
  "savingsGoalCategoryLinks.service": "checked",
  "taxBrackets.filingStatus": "checked",
  "taxBrackets.origin": "checked",
  "ltcgBrackets.filingStatus": "checked",
  "ltcgBrackets.origin": "checked",
  "irmaaBrackets.filingStatus": "checked",
  "irmaaBrackets.origin": "checked",
};

/** Stored as plain text, but writers take only a config set. */
const UNTYPED_CHECKED = [
  "retirement_settings.withdrawal_strategy",
  "retirement_settings.withdrawal_routing_mode",
  "savings_goals.target_mode",
  "contribution_accounts.account_type",
  "performance_accounts.account_type",
  "portfolio_accounts.account_type",
  "contribution_accounts.parent_category",
  "portfolio_accounts.parent_category",
  "performance_accounts.parent_category",
  "account_performance.parent_category",
];

const CLOSED_SET_COLUMNS = closedSetColumns();
const listed = new Set(CLOSED_SET_COLUMNS.map((c) => `${c.table}.${c.column}`));

function sqlName(entry: string): { table: string; column: string } {
  const [exportName, key] = entry.split(".") as [TableExport, string];
  const table = pgSchema[exportName];
  const columns = getTableColumns(table) as Record<string, { name: string }>;
  return { table: getTableName(table), column: columns[key]!.name };
}

describe("the closed-set table", () => {
  it("holds every union-typed column of a versioned table", () => {
    expect(plainText).toBe("contributionAccounts.accountType");
    for (const [entry, kind] of Object.entries(UNION_TYPED)) {
      const { table, column } = sqlName(entry);
      if (kind === "not versioned") {
        expect(VERSION_TABLE_NAMES, entry).not.toContain(table);
      } else {
        expect(VERSION_TABLE_NAMES, entry).toContain(table);
        expect(listed, entry).toContain(`${table}.${column}`);
      }
    }
  });

  it("holds the plain-text columns that hold a config set, and nothing else", () => {
    const typed = Object.entries(UNION_TYPED)
      .filter(([, kind]) => kind === "checked")
      .map(([entry]) => sqlName(entry))
      .map(({ table, column }) => `${table}.${column}`);
    expect([...listed].sort()).toEqual([...typed, ...UNTYPED_CHECKED].sort());
  });

  it("lets a value outside its set in only where Profiles sets it again and the plan stops on it", () => {
    expect(
      CLOSED_SET_COLUMNS.filter((c) => c.hasScreen).map(
        (c) => `${c.table}.${c.column}`,
      ),
    ).toEqual([
      "retirement_settings.withdrawal_strategy",
      "retirement_settings.withdrawal_routing_mode",
      "retirement_settings.filing_status",
      "retirement_profiles.growth_choice",
      "retirement_profiles.return_source",
      "retirement_profiles.fi_spending",
      "contribution_accounts.employer_match_type",
    ]);
  });

  it("checks no table that holds credentials", () => {
    for (const c of CLOSED_SET_COLUMNS)
      expect(VERSION_PREVIEW_WITHHELD_TABLES).not.toContain(c.table);
  });

  it("has no column twice and no empty set", () => {
    expect(listed.size).toBe(CLOSED_SET_COLUMNS.length);
    for (const c of CLOSED_SET_COLUMNS)
      expect(c.values.length).toBeGreaterThan(0);
  });
});

const settingsRow = (withdrawalStrategy: unknown) => ({
  id: 1,
  person_id: 1,
  withdrawal_strategy: withdrawalStrategy,
});
const accountRow = (account_type: unknown) => ({
  id: 7,
  account_type,
  parent_category: "Retirement",
});

describe("checkImportedValues and checkRestoredValues", () => {
  it("returns a valid backup's tables as the same arrays", () => {
    const tables = {
      retirement_settings: [settingsRow("guyton_klinger")],
      contribution_accounts: [
        { ...accountRow("401k"), hsa_coverage_type: null },
      ],
      people: [{ id: 1, name: "Robin" }],
    };
    const out = checkImportedValues(tables);
    for (const [name, rows] of Object.entries(tables))
      expect(out.tables[name]).toBe(rows);
  });

  it("lets a value a screen sets again in as it is", () => {
    const rows = [settingsRow("retired_strategy")];
    const out = checkImportedValues({ retirement_settings: rows });
    expect(out.tables.retirement_settings).toBe(rows);
  });

  it.each([
    ["null in a NOT NULL column", settingsRow(null)],
    ["a number", settingsRow(3)],
  ])("refuses %s even there", (_label, row) => {
    expect(() => checkImportedValues({ retirement_settings: [row] })).toThrow(
      ClosedSetRefusal,
    );
  });

  it.each([
    ["case", "Fixed"],
    ["a trailing space", "fixed "],
    ["empty", ""],
  ])("treats %s as outside the set", (_label, target_mode) => {
    expect(() =>
      checkImportedValues({ savings_goals: [{ id: 1, target_mode }] }),
    ).toThrow(ClosedSetRefusal);
  });

  it("leaves a row without the column to the insert (the schema default)", () => {
    const rows = [{ id: 1, person_id: 1 }];
    const out = checkImportedValues({ retirement_settings: rows });
    expect(out.tables.retirement_settings).toBe(rows);
  });

  it("keeps a profile on the Money Guy mix", () => {
    const rows = [{ id: 1, glide_path: "moneyGuy" }];
    const out = checkImportedValues({ retirement_profiles: rows });
    expect(out.tables.retirement_profiles).toBe(rows);
  });

  it("takes null in a nullable column", () => {
    const rows = [{ id: 1, filing_status: null }];
    expect(
      checkImportedValues({ retirement_settings: rows }).tables
        .retirement_settings,
    ).toBe(rows);
  });

  it("refuses the whole backup over a value no screen sets again, naming each", () => {
    const tables = {
      portfolio_accounts: [accountRow("abc")],
      retirement_settings: [settingsRow("retired_strategy")],
      contribution_accounts: [accountRow("solo401k"), accountRow("solo401k")],
      performance_accounts: [{ id: 3, ownership_type: "Joint" }],
    };
    let thrown: unknown;
    try {
      checkImportedValues(tables);
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(ClosedSetRefusal);
    const refusal = thrown as ClosedSetRefusal;
    expect(refusal.outside).toEqual([
      {
        table: "contribution_accounts",
        column: "account_type",
        value: "solo401k",
        rows: 2,
      },
      {
        table: "portfolio_accounts",
        column: "account_type",
        value: "abc",
        rows: 1,
      },
      {
        table: "performance_accounts",
        column: "ownership_type",
        value: "Joint",
        rows: 1,
      },
    ]);
    expect(refusal.message).toBe(
      `This backup can't be restored. It holds values Ledgr can't use, and no screen could fix them afterwards: Contribution accounts: account type "solo401k" (2 rows); Portfolio balances: account type "abc" (1 row); Performance accounts: ownership type "Joint" (1 row). Nothing was changed. Choose another version or an earlier backup.`,
    );
  });

  it.each([
    ["contribution_accounts", "employer_match_tax_treatment", "roth"],
    ["contribution_accounts", "ownership", "community"],
    ["contribution_accounts", "hsa_coverage_type", "family_plus"],
    ["performance_accounts", "retirement_behavior", "never"],
    ["performance_accounts", "contribution_scaling", "doubles"],
    ["tax_brackets", "origin", "verified"],
    ["budget_items", "api_sync_direction", "sideways"],
  ])("%s.%s refuses %s", (table, column, value) => {
    const tables = { [table]: [{ id: 1, [column]: value }] };
    expect(() => checkImportedValues(tables)).toThrow(ClosedSetRefusal);
    expect(() => checkRestoredValues(tables)).toThrow(ClosedSetRefusal);
  });
});

describe("the stored-strategy lookup", () => {
  it("finds a current key and nothing for an Object member's name", () => {
    expect(storedStrategyConfig("fixed")?.label).toBe("Fixed");
    for (const key of [
      "constructor",
      "toString",
      "__proto__",
      "hasOwnProperty",
    ])
      expect(storedStrategyConfig(key)).toBeUndefined();
  });
});
