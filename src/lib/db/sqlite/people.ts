// AUTO-GENERATED from ../pg/ by scripts/gen-sqlite-schema.ts — do not edit.
// Part of the Drizzle schema (SQLite) — see schema-pg.ts.

import {
  sqliteTable,
  text,
  integer,
  uniqueIndex,
  index,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { decimalText } from "../sqlite-decimal";

// ────────────────────────────────────────────────────────────────────────────
// 1. People & Jobs
// ────────────────────────────────────────────────────────────────────────────

export const people = sqliteTable(
  "people",
  {
    id: integer("id", { mode: "number" }).primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    dateOfBirth: text("date_of_birth").notNull(),
    isPrimaryUser: integer("is_primary_user", { mode: "boolean" })
      .notNull()
      .default(false),
    /** Nothing reads or writes this: a joint return's spouses are its two adults (`spousePair`).
     *  The bridge release drops it. */
    spousePersonId: integer("spouse_person_id").references(
      (): AnySQLiteColumn => people.id,
      { onDelete: "set null" },
    ),
    /** Whether they're enrolled in Medicare Part D, once 65. On for every row saved before
     *  tag 0032. */
    medicarePartD: integer("medicare_part_d", { mode: "boolean" })
      .notNull()
      .default(true),
    /** The first month Medicare covers them ("YYYY-MM"). Null: the month they turn 65
     *  (`medicareStartMonth`). */
    medicareStart: text("medicare_start"),
  },
  (table) => [index("people_spouse_person_id_idx").on(table.spousePersonId)],
);

export const jobs = sqliteTable(
  "jobs",
  {
    id: integer("id", { mode: "number" }).primaryKey({ autoIncrement: true }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    employerName: text("employer_name").notNull(),
    title: text("title"),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    /** A permanent placeholder job that Salary Profiles use for what-if scenarios, never a real
     *  one: endDate is always null, but "active job" lookups skip it (findActiveJob /
     *  filterActiveJobs in lib/pure/household/profiles.ts). */
    isSpeculative: integer("is_speculative", { mode: "boolean" })
      .notNull()
      .default(false),
    /** After-tax money put into this employer's plan in one tax year (IRC 415(c)(2)(B)'s, beyond the
     *  deferrals), and that year. Null: not entered. Another year's amount reads as not entered. */
    afterTaxContributionAmount: decimalText("after_tax_contribution_amount"),
    afterTaxContributionYear: integer("after_tax_contribution_year"),
    /** The year whose January 1 check was paid the December before, set by the person. Null: every
     *  check is paid on its calendar day (PayCalendar in lib/pure/paycheck/pay-periods-in-year.ts). */
    firstCheckEarlyYear: integer("first_check_early_year"),
  },
  (table) => [
    index("jobs_person_id_idx").on(table.personId),
    index("jobs_is_speculative_idx").on(table.isSpeculative),
    // Exactly one speculative job per person — a DB-enforced invariant, not
    // just an app convention.
    uniqueIndex("jobs_one_speculative_per_person_idx")
      .on(table.personId)
      .where(sql`${table.isSpeculative} = true`),
  ],
);
