// Part of the Drizzle schema (PostgreSQL) — see schema-pg.ts.

import {
  pgTable,
  serial,
  text,
  varchar,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { decimal } from "../pg-decimal";
import { people } from "./people";
import { budgetProfiles } from "./budget";
import type { SimulationPresetKey } from "@/lib/constants";
import type { GrowthChoice } from "@/lib/constants/growth-choice";
import type { ReturnSource } from "@/lib/constants/return-source";
import {
  FI_SPENDING_DEFAULT,
  type FiSpendingMode,
} from "@/lib/config/fi-spending";

/**
 * Retirement Profiles: a thin parent like contribution/salary profiles; the assumptions stay
 * on `retirement_settings`' typed decimal columns (keyed by profile_id), not JSON. Each profile
 * is a complete world: no baseline, default, inheritance or read-time merge.
 */
export const retirementProfiles = pgTable(
  "retirement_profiles",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull().unique(),
    description: text("description"),
    /**
     * Tax-law year this profile is priced under: `resolveTaxParams`'s base year (`onMissing:
     * "nearest"`). NULL = the latest enacted tax data ("Latest = current law" in the UI).
     */
    taxParamsYear: integer("tax_params_year"),
    /** The Retirement budget: a Budget Profile and its column, or a typed yearly amount, which
     *  wins over the profile's total (the profile still dates expense endings). A null part
     *  reads today's Budget: the active Budget Profile, its active column. */
    retirementBudgetProfileId: integer(
      "retirement_budget_profile_id",
    ).references(() => budgetProfiles.id, { onDelete: "set null" }),
    retirementBudgetColumn: integer("retirement_budget_column"),
    retirementBudgetAmount: decimal("retirement_budget_amount", {
      precision: 14,
      scale: 2,
    }),
    /** The profile's one growth choice (GLIDE_PATH_KEYS), which the plan and the Simulation both
     *  read: a built-in mix (`default` = Balanced), `moneyGuy` (Money Guy's rate, with Balanced's
     *  swings), `typedRates` (the household's rates by age in `return_rate_table`, with Balanced's
     *  swings) or `custom` (its own rows in `retirement_profile_glide_paths`). Null = not answered:
     *  the plan asks for it. No database default, so a row from a backup without this column asks
     *  too. */
    growthChoice: varchar("growth_choice", {
      length: 20,
    }).$type<SimulationPresetKey>(),
    /** What the profile's Simulation ran on before `growth_choice`. Never written; only the
     *  question that asks for the growth choice reads it. */
    glidePath: varchar("glide_path", { length: 20 })
      .notNull()
      .default("default")
      .$type<SimulationPresetKey>(),
    /** Where the profile's Simulation takes its shipped asset classes from: market history as
     *  stored, or Vanguard's forecast above inflation (loadGrowthModel). Closed set: RETURN_SOURCES. */
    returnSource: varchar("return_source", { length: 10 })
      .notNull()
      .default("history")
      .$type<ReturnSource>(),
    /** Stored, never read: no figure takes a per-profile growth choice. Closed set:
     *  GROWTH_CHOICES. */
    growth: varchar("growth", { length: 10 })
      .notNull()
      .default("table")
      .$type<GrowthChoice>(),
    /** The FI rate: the FI target is yearly spending over it. No withdrawal strategy reads it.
     *  Null (a profile with no settings rows at the upgrade) reads the default 4%. */
    fiRate: decimal("fi_rate", { precision: 8, scale: 6 }),
    /** "FI target spending": the yearly spending the FI target covers. */
    fiSpending: text("fi_spending")
      .$type<FiSpendingMode>()
      .notNull()
      .default(FI_SPENDING_DEFAULT),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("retirement_profiles_retirement_budget_profile_id_idx").on(
      table.retirementBudgetProfileId,
    ),
  ],
);

/**
 * Per-person retirement assumptions within a profile (only what the engine reads per person,
 * e.g. end_age). Every profile holds a row for every person (kept on profile create/duplicate,
 * person create/delete): with no baseline, a missing row is a missing retirement age.
 */
export const retirementProfilePeople = pgTable(
  "retirement_profile_people",
  {
    id: serial("id").primaryKey(),
    profileId: integer("profile_id")
      .notNull()
      .references(() => retirementProfiles.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    retirementAge: integer("retirement_age").notNull(),
    endAge: integer("end_age").notNull(),
    /** PIA: the monthly benefit at full retirement age, in today's dollars. What it pays follows
     *  from `ssStartAge`; a spouse's top-up is worked out from it. Null until it is filled in. */
    socialSecurityPia: decimal("social_security_pia", {
      precision: 14,
      scale: 2,
    }),
    ssStartAge: integer("ss_start_age"),
    /** Rule of 55 override: true or null = the computed status; false = this person's employer
     *  plans are ineligible ("what if I'm not at a qualifying job"). Never forces eligibility on. */
    ruleOf55Override: boolean("rule_of_55_override"),
    /** This person's yearly raise while working; the only copy. Null = none typed: pay follows
     *  inflation. 0 is a typed answer: no raise. */
    salaryAnnualIncrease: decimal("salary_annual_increase", {
      precision: 8,
      scale: 6,
    }),
  },
  (table) => [
    uniqueIndex("retirement_profile_people_profile_person_unq").on(
      table.profileId,
      table.personId,
    ),
    index("retirement_profile_people_profile_id_idx").on(table.profileId),
    index("retirement_profile_people_person_id_idx").on(table.personId),
  ],
);

/**
 * The Retirement budget's changes by year: a household row on its profile, the monthly budget
 * the projection spends from that year on, until the next change.
 */
export const retirementBudgetChanges = pgTable(
  "retirement_budget_changes",
  {
    id: serial("id").primaryKey(),
    profileId: integer("profile_id")
      .notNull()
      .references(() => retirementProfiles.id, { onDelete: "cascade" }),
    projectionYear: integer("projection_year").notNull(),
    overrideMonthlyBudget: decimal("override_monthly_budget", {
      precision: 14,
      scale: 2,
    }).notNull(),
    notes: text("notes"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("retirement_budget_changes_profile_year_idx").on(
      table.profileId,
      table.projectionYear,
    ),
    index("retirement_budget_changes_profile_id_idx").on(table.profileId),
  ],
);
