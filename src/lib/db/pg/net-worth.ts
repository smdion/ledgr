// Part of the Drizzle schema (PostgreSQL) — see schema-pg.ts.

import {
  pgTable,
  serial,
  text,
  integer,
  date,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { decimal } from "../pg-decimal";
import { jsonb } from "../pg-jsonb";
import { people } from "./people";
import type { FiSpendingMode } from "@/lib/config/fi-spending";
import type { YearCloseRecord } from "../shapes/year-close-record";

// ────────────────────────────────────────────────────────────────────────────
// 8. Net worth (annual)
// ────────────────────────────────────────────────────────────────────────────

export const netWorthAnnual = pgTable("net_worth_annual", {
  id: serial("id").primaryKey(),
  yearEndDate: date("year_end_date").notNull().unique(),
  // Null: not known. Zero: none, or a year stored when zero could also mean not entered.
  grossIncome: decimal("gross_income", { precision: 14, scale: 2 }),
  combinedAgi: decimal("combined_agi", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  ssaEarnings: decimal("ssa_earnings", { precision: 14, scale: 2 }),
  effectiveTaxRate: decimal("effective_tax_rate", { precision: 8, scale: 6 }),
  taxesPaid: decimal("taxes_paid", { precision: 14, scale: 2 }),
  // Assets
  cash: decimal("cash", { precision: 14, scale: 2 }).notNull().default("0"),
  houseValue: decimal("house_value", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  retirementTotal: decimal("retirement_total", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  hsa: decimal("hsa", { precision: 14, scale: 2 }).notNull().default("0"),
  ltBrokerage: decimal("lt_brokerage", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  espp: decimal("espp", { precision: 14, scale: 2 }).notNull().default("0"),
  rBrokerage: decimal("r_brokerage", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  otherAssets: decimal("other_assets", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  // Liabilities
  mortgageBalance: decimal("mortgage_balance", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  otherLiabilities: decimal("other_liabilities", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  // Breakdowns
  taxFreeTotal: decimal("tax_free_total", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  taxDeferredTotal: decimal("tax_deferred_total", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  portfolioTotal: decimal("portfolio_total", { precision: 14, scale: 2 })
    .notNull()
    .default("0"),
  propertyTaxes: decimal("property_taxes", { precision: 14, scale: 2 }),
  // The FI target recorded at finalize, and the FI target spending it covered.
  // Null in a year finalized before they were recorded.
  fiTarget: decimal("fi_target", { precision: 14, scale: 2 }),
  fiSpending: text("fi_spending").$type<FiSpendingMode>(),
  // Point-in-time tax location breakdown captured at finalization.
  // Shape: { retirement: { taxFree: N, preTax: N, hsa: N, afterTax: N }, portfolio: { afterTax: N } }
  portfolioByTaxLocation: jsonb("portfolio_by_tax_location")
    .$type<{
      retirement: Record<string, number>;
      portfolio: Record<string, number>;
    }>()
    .notNull(),
});

// At most one row per closed year: what the close recorded because it can't be rebuilt later. No
// foreign keys: it holds names, not ids.
export const yearCloseRecords = pgTable("year_close_records", {
  id: serial("id").primaryKey(),
  year: integer("year").notNull().unique(),
  /** The household's day of the close. */
  recordedOn: date("recorded_on").notNull(),
  record: jsonb("record").$type<YearCloseRecord>().notNull(),
});

// Home improvement individual items — cumulative sum per year
export const homeImprovementItems = pgTable("home_improvement_items", {
  id: serial("id").primaryKey(),
  year: integer("year").notNull(),
  description: text("description").notNull(),
  cost: decimal("cost", { precision: 14, scale: 2 }).notNull(),
  note: text("note"),
});

// A person's recorded salary + paid bonus for one year: a direct fact like other Historical
// fields, not derived from a job (jobs carry no pay). The in-progress year has no row; it
// auto-fills from the active Salary Profile until recorded.
export const historicalSalaries = pgTable(
  "historical_salaries",
  {
    id: serial("id").primaryKey(),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    salary: decimal("salary", { precision: 14, scale: 2 }).notNull(),
    bonus: decimal("bonus", { precision: 14, scale: 2 }).notNull().default("0"),
  },
  (table) => [
    uniqueIndex("historical_salaries_person_year_idx").on(
      table.personId,
      table.year,
    ),
  ],
);

// Other asset items — carry-forward: latest value per name for a given year
export const otherAssetItems = pgTable(
  "other_asset_items",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    year: integer("year").notNull(),
    value: decimal("value", { precision: 14, scale: 2 }).notNull(),
    note: text("note"),
  },
  (table) => [
    uniqueIndex("other_asset_items_name_year_idx").on(table.name, table.year),
  ],
);

// Notes on any historical table cell
export const historicalNotes = pgTable(
  "historical_notes",
  {
    id: serial("id").primaryKey(),
    year: integer("year").notNull(),
    field: text("field").notNull(),
    note: text("note").notNull(),
  },
  (table) => [
    uniqueIndex("historical_notes_year_field_idx").on(table.year, table.field),
  ],
);
