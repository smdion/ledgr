// Part of the Drizzle schema (PostgreSQL) — see schema-pg.ts.

import { sql } from "drizzle-orm";
import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  varchar,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { decimal } from "../pg-decimal";
import { jsonb } from "../pg-jsonb";
import type { ReturnFilingStatus } from "@/lib/config/filing-status";
import { contributionProfiles, salaryProfiles } from "./contribution-profiles";
import { people } from "./people";
import { performanceAccounts } from "./performance";
import { retirementProfiles } from "./retirement-profiles";

// ────────────────────────────────────────────────────────────────────────────
// 10. Retirement settings
// ────────────────────────────────────────────────────────────────────────────

export const retirementSettings = pgTable(
  "retirement_settings",
  {
    id: serial("id").primaryKey(),
    // One row per person per profile (composite unique index below), so each retirement
    // profile holds its own household settings.
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    annualInflation: decimal("annual_inflation", {
      precision: 8,
      scale: 6,
    }).notNull(),
    spendingRaise: decimal("post_retirement_inflation", {
      precision: 8,
      scale: 6,
    }),
    salaryCap: decimal("salary_cap", { precision: 14, scale: 2 }),
    taxMultiplier: decimal("tax_multiplier", { precision: 8, scale: 6 })
      .notNull()
      .default("1.0"),
    /** Target marginal rate for Roth optimization (e.g. 0.12 = stay in 12% bracket); writers keep it set. */
    rothBracketTarget: decimal("roth_bracket_target", {
      precision: 8,
      scale: 6,
    }).default("0.12"),
    /** Enable automatic Roth conversions during decumulation (fills target bracket). */
    enableRothConversions: boolean("enable_roth_conversions")
      .notNull()
      .default(false),
    /** Target marginal rate for Roth conversions (null = inherit from rothBracketTarget). */
    rothConversionTarget: decimal("roth_conversion_target", {
      precision: 8,
      scale: 6,
    }),
    /** Withdrawal/spending strategy (see withdrawal-strategies.ts registry). */
    withdrawalStrategy: varchar("withdrawal_strategy", { length: 30 })
      .notNull()
      .default("fixed"),
    /** The household's `withdrawalRoutingMode` (WHICH accounts fund a year; `withdrawalStrategy`
     *  is HOW MUCH), read by `buildDecumulationDefaults`. An enum in zod
     *  (`retirementSettingsInput`), not a CHECK (that forces SQLite's table recreate). */
    withdrawalRoutingMode: varchar("withdrawal_routing_mode", { length: 20 })
      .notNull()
      .default("bracket_filling"),
    /** The household's withdrawal ORDER (Waterfall's; bracket_filling's Traditional order).
     *  NULL = `getDefaultDecumulationOrder()`; zod refuses repeats, the engine completes it. */
    withdrawalOrder: jsonb("withdrawal_order").$type<string[]>(),
    /** The household's percentage-mode splits (per-account fractions). NULL =
     *  `DEFAULT_WITHDRAWAL_SPLITS`. A missing account is 0; the router scales a year's sum to 100%. */
    withdrawalSplits:
      jsonb("withdrawal_splits").$type<Record<string, number>>(),
    /** G-K: upper guardrail — if currentRate < initialRate × this, increase spending (e.g. 0.80). */
    gkUpperGuardrail: decimal("gk_upper_guardrail", {
      precision: 8,
      scale: 6,
    }).default("0.80"),
    /** G-K: lower guardrail — if currentRate > initialRate × this, decrease spending (e.g. 1.20). */
    gkLowerGuardrail: decimal("gk_lower_guardrail", {
      precision: 8,
      scale: 6,
    }).default("1.20"),
    /** G-K: spending increase percentage when upper guardrail triggers (e.g. 0.10 = 10%). */
    gkIncreasePct: decimal("gk_increase_pct", {
      precision: 8,
      scale: 6,
    }).default("0.10"),
    /** G-K: spending decrease percentage when lower guardrail triggers (e.g. 0.10 = 10%). */
    gkDecreasePct: decimal("gk_decrease_pct", {
      precision: 8,
      scale: 6,
    }).default("0.10"),
    /** G-K: skip inflation adjustment in years following a portfolio loss. */
    gkSkipInflationAfterLoss: boolean("gk_skip_inflation_after_loss")
      .notNull()
      .default(true),
    /** Spending Decline: annual real decline rate (e.g. 0.02 = 2%). */
    sdAnnualDeclineRate: decimal("sd_annual_decline_rate", {
      precision: 12,
      scale: 6,
    }).default("0.02"),
    /** Constant Percentage: withdrawal % of current balance. */
    cpWithdrawalPercent: decimal("cp_withdrawal_percent", {
      precision: 12,
      scale: 6,
    }).default("0.05"),
    /** Constant Percentage: floor as % of initial withdrawal. */
    cpFloorPercent: decimal("cp_floor_percent", {
      precision: 12,
      scale: 6,
    }).default("0.90"),
    /** Endowment: withdrawal % of rolling average balance. */
    enWithdrawalPercent: decimal("en_withdrawal_percent", {
      precision: 12,
      scale: 6,
    }).default("0.05"),
    /** Endowment: rolling window in years. */
    enRollingYears: integer("en_rolling_years").default(10),
    /** Endowment: floor as % of initial withdrawal. */
    enFloorPercent: decimal("en_floor_percent", {
      precision: 12,
      scale: 6,
    }).default("0.90"),
    /** Vanguard Dynamic: base withdrawal %. */
    vdBasePercent: decimal("vd_base_percent", {
      precision: 12,
      scale: 6,
    }).default("0.05"),
    /** Vanguard Dynamic: max YoY spending increase. */
    vdCeilingPercent: decimal("vd_ceiling_percent", {
      precision: 12,
      scale: 6,
    }).default("0.05"),
    /** Vanguard Dynamic: max YoY spending decrease. */
    vdFloorPercent: decimal("vd_floor_percent", {
      precision: 12,
      scale: 6,
    }).default("0.025"),
    /** RMD Spending: multiplier on IRS RMD amount. */
    rmdMultiplier: decimal("rmd_multiplier", {
      precision: 12,
      scale: 6,
    }).default("1.0"),
    /** VPW: the most the yearly percentage reaches (null = config default). */
    vpwCap: decimal("vpw_cap", { precision: 12, scale: 6 }),
    /** VPW: the age the table runs to (null = config default). */
    vpwEndAge: integer("vpw_end_age"),
    /**
     * For every strategy sized from the balance: true = Social Security pays part of the strategy's
     * amount (spending); false or null = the amount is what leaves the portfolio (the published
     * definition).
     */
    ssInAmount: boolean("ss_in_amount"),
    /** The choice per strategy that earlier versions kept. Unread: only the bridge's converter
     *  (v0128-social-security-in-amount.ts) looks at them, so they go once the bridge is behind. */
    cpSsInAmount: boolean("cp_ss_in_amount"),
    enSsInAmount: boolean("en_ss_in_amount"),
    vdSsInAmount: boolean("vd_ss_in_amount"),
    rmdSsInAmount: boolean("rmd_ss_in_amount"),
    vpwSsInAmount: boolean("vpw_ss_in_amount"),
    /** RMD-forced withdrawal beyond spending need: "reinvest" into brokerage
     *  (default) or "spend" (consumed, so net worth ends lower). */
    rmdExcessHandling: varchar("rmd_excess_handling", { length: 20 })
      .notNull()
      .default("reinvest"),
    /** The Retirement brokerage reinvested RMD money goes to (never a Portfolio account). Null =
     *  spread over Retirement brokerages by balance, also the fallback (with a warning) for an
     *  invalid account. Household-grain per profile, on the primary person's row. */
    rmdExcessTargetPerformanceAccountId: integer(
      "rmd_excess_target_performance_account_id",
    ).references(() => performanceAccounts.id, { onDelete: "set null" }),
    /** Enable IRMAA awareness — constrain Roth conversions/withdrawals near Medicare surcharge cliffs (65+). */
    enableIrmaaAwareness: boolean("enable_irmaa_awareness")
      .notNull()
      .default(false),
    /** Years someone with a job has stopped: stop saving altogether. */
    gapYearStopSaving: boolean("gap_year_stop_saving").notNull().default(false),
    /** IRMAA surcharges are paid on top of the retirement budget, not inside
     *  it. The surcharge only: base Part B and D premiums aren't modeled. */
    irmaaOnTopOfBudget: boolean("irmaa_on_top_of_budget")
      .notNull()
      .default(false),
    /** Filing status for retirement projections. Null = "Auto": follow
     *  this year's filing status (lib/pure/tax/filing-status.ts — the household
     *  setting). Resolved by resolveRetirementFilingStatus. */
    filingStatus: text("filing_status").$type<ReturnFilingStatus>(),

    /** The profile this row belongs to; with person_id, the row's key (unique index below).
     *  Nullable only because SQLite can't SET NOT NULL without a table recreate: every write
     *  sets it, and a NULL can't weaken the unique index. */
    profileId: integer("profile_id").references(() => retirementProfiles.id, {
      onDelete: "cascade",
    }),

    /** Distribution tax rates, household-grain (same on every person's row). Nullable on
     *  purpose: null = never set and reads as 0 (`!= null ? rate : 0`), kept distinct from a
     *  chosen 0%. */
    distributionTaxRateTraditional: decimal(
      "distribution_tax_rate_traditional",
      {
        precision: 8,
        scale: 6,
      },
    ),
    distributionTaxRateRoth: decimal("distribution_tax_rate_roth", {
      precision: 8,
      scale: 6,
    }),
    distributionTaxRateBrokerage: decimal("distribution_tax_rate_brokerage", {
      precision: 8,
      scale: 6,
    }),
  },
  (table) => [
    index("retirement_settings_person_id_idx").on(table.personId),
    index("retirement_settings_profile_id_idx").on(table.profileId),
    index("retirement_settings_rmd_excess_target_idx").on(
      table.rmdExcessTargetPerformanceAccountId,
    ),
    // profile_id stays nullable (avoids SQLite's table recreate); NULLs are never equal in a
    // unique index and every write sets one, so this holds one row per person per profile.
    uniqueIndex("retirement_settings_profile_person_unq").on(
      table.profileId,
      table.personId,
    ),
  ],
);

/**
 * A Retirement Profile's salary changes by year, a row per person and year.
 */
export const retirementSalaryOverrides = pgTable(
  "retirement_salary_overrides",
  {
    id: serial("id").primaryKey(),
    /** The Retirement Profile it belongs to. Nullable only because SQLite can't SET NOT NULL
     *  without a table recreate: every write sets it. */
    profileId: integer("profile_id").references(() => retirementProfiles.id, {
      onDelete: "cascade",
    }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    projectionYear: integer("projection_year").notNull(),
    overrideSalary: decimal("override_salary", {
      precision: 14,
      scale: 2,
    }).notNull(),
    /** Contribution Profile this year switches to (contribution side only). */
    contributionProfileId: integer("contribution_profile_id").references(
      () => contributionProfiles.id,
      { onDelete: "set null" },
    ),
    /** Salary Profile this year switches to. Independent of
     *  contributionProfileId — only this row's own personId's entry from the
     *  referenced profile is injected (the table's grain is per person-year). */
    salaryProfileId: integer("salary_profile_id").references(
      () => salaryProfiles.id,
      { onDelete: "set null" },
    ),
    notes: text("notes"),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("retirement_salary_overrides_profile_person_year_idx").on(
      table.profileId,
      table.personId,
      table.projectionYear,
    ),
    index("retirement_salary_overrides_person_id_idx").on(table.personId),
    index("retirement_salary_overrides_contribution_profile_id_idx").on(
      table.contributionProfileId,
    ),
    index("retirement_salary_overrides_salary_profile_id_idx").on(
      table.salaryProfileId,
    ),
  ],
);

/**
 * A Retirement Profile's contribution (`accumulation`) and withdrawal (`decumulation`) changes by
 * year, a row per kind; and the household's one `brokerage` row, the Brokerage page's planned
 * events, which no plan reads and no profile owns.
 */
export const projectionOverrides = pgTable(
  "projection_overrides",
  {
    id: serial("id").primaryKey(),
    /** The Retirement Profile whose changes these are; null on the `brokerage` row. */
    profileId: integer("profile_id").references(() => retirementProfiles.id, {
      onDelete: "cascade",
    }),
    overrideType: text("override_type").notNull(),
    overrides: jsonb("overrides").$type<Record<string, unknown>[]>().notNull(),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
  },
  (table) => [
    uniqueIndex("projection_overrides_profile_type_idx").on(
      table.profileId,
      table.overrideType,
    ),
    // NULLs are never equal in a unique index: this holds the household's one row per kind.
    uniqueIndex("projection_overrides_household_type_idx")
      .on(table.overrideType)
      .where(sql`${table.profileId} IS NULL`),
  ],
);
