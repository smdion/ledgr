// Part of the Drizzle schema (PostgreSQL) — see schema-pg.ts.

import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
import { decimal } from "../pg-decimal";
import { retirementProfiles } from "./retirement-profiles";
import type {
  CompositionBucket,
  ReturnFigureKind,
} from "@/lib/config/enum-values";

// ────────────────────────────────────────────────────────────────────────────
// 15. Monte Carlo (asset classes + presets + glide paths)
// ────────────────────────────────────────────────────────────────────────────

export const assetClassParams = pgTable(
  "asset_class_params",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull().unique(),
    meanReturn: decimal("mean_return", { precision: 12, scale: 6 }).notNull(),
    stdDev: decimal("std_dev", { precision: 12, scale: 6 }).notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    /** The published forecast or series the return and volatility come from; null when they are
     *  the household's own. */
    source: text("source"),
    /** The first and last year a series covers; null for a forecast or the household's own. */
    firstYear: integer("first_year"),
    lastYear: integer("last_year"),
    kind: text("kind").$type<ReturnFigureKind>(),
  },
  (table) => [index("asset_class_params_is_active_idx").on(table.isActive)],
);

/**
 * The asset class each holdings-composition bucket counts toward (one per bucket; a class may
 * take several). No row = left out of the mix-vs-target comparison.
 */
export const assetClassBuckets = pgTable(
  "asset_class_buckets",
  {
    bucket: text("bucket").$type<CompositionBucket>().primaryKey(),
    assetClassId: integer("asset_class_id")
      .notNull()
      .references(() => assetClassParams.id, { onDelete: "cascade" }),
  },
  (table) => [index("asset_class_buckets_class_idx").on(table.assetClassId)],
);

export const assetClassCorrelations = pgTable(
  "asset_class_correlations",
  {
    id: serial("id").primaryKey(),
    classAId: integer("class_a_id")
      .notNull()
      .references(() => assetClassParams.id, { onDelete: "cascade" }),
    classBId: integer("class_b_id")
      .notNull()
      .references(() => assetClassParams.id, { onDelete: "cascade" }),
    correlation: decimal("correlation", { precision: 12, scale: 6 }).notNull(),
    /** Where the value comes from, or that it was set on this install. Null: no converter or
     *  seed has marked the row. */
    source: text("source"),
  },
  (table) => [
    uniqueIndex("asset_class_correlations_pair_idx").on(
      table.classAId,
      table.classBId,
    ),
    index("asset_class_correlations_class_a_idx").on(table.classAId),
    index("asset_class_correlations_class_b_idx").on(table.classBId),
  ],
);

export const glidePathAllocations = pgTable(
  "glide_path_allocations",
  {
    id: serial("id").primaryKey(),
    age: integer("age").notNull(),
    assetClassId: integer("asset_class_id")
      .notNull()
      .references(() => assetClassParams.id, { onDelete: "cascade" }),
    allocation: decimal("allocation", { precision: 12, scale: 6 }).notNull(),
  },
  (table) => [
    uniqueIndex("glide_path_age_class_idx").on(table.age, table.assetClassId),
    index("glide_path_asset_class_idx").on(table.assetClassId),
  ],
);

/**
 * A Retirement Profile's own Custom glide path (`retirement_profiles.growth_choice = 'custom'`).
 * The rows are the mix by age; deleting the profile or an asset class deletes them.
 */
export const retirementProfileGlidePaths = pgTable(
  "retirement_profile_glide_paths",
  {
    id: serial("id").primaryKey(),
    profileId: integer("profile_id")
      .notNull()
      .references(() => retirementProfiles.id, { onDelete: "cascade" }),
    age: integer("age").notNull(),
    assetClassId: integer("asset_class_id")
      .notNull()
      .references(() => assetClassParams.id, { onDelete: "cascade" }),
    allocation: decimal("allocation", { precision: 12, scale: 6 }).notNull(),
  },
  (table) => [
    uniqueIndex("retirement_profile_gp_idx").on(
      table.profileId,
      table.age,
      table.assetClassId,
    ),
    index("retirement_profile_gp_profile_idx").on(table.profileId),
    index("retirement_profile_gp_asset_class_idx").on(table.assetClassId),
  ],
);

// --- Monte Carlo: Presets (DB-driven, replaces hardcoded MC_PRESETS) ---

export const simulationPresets = pgTable(
  "mc_presets",
  {
    id: serial("id").primaryKey(),
    key: text("key").notNull().unique(), // 'aggressive', 'default', 'conservative'
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
  },
  (table) => [index("mc_presets_is_active_idx").on(table.isActive)],
);

export const simulationPresetGlidePaths = pgTable(
  "mc_preset_glide_paths",
  {
    id: serial("id").primaryKey(),
    presetId: integer("preset_id")
      .notNull()
      .references(() => simulationPresets.id, { onDelete: "cascade" }),
    age: integer("age").notNull(),
    assetClassId: integer("asset_class_id")
      .notNull()
      .references(() => assetClassParams.id, { onDelete: "cascade" }),
    allocation: decimal("allocation", { precision: 12, scale: 6 }).notNull(),
  },
  (table) => [
    uniqueIndex("mc_preset_gp_idx").on(
      table.presetId,
      table.age,
      table.assetClassId,
    ),
    index("mc_preset_gp_preset_idx").on(table.presetId),
    index("mc_preset_gp_asset_class_idx").on(table.assetClassId),
  ],
);

// --- Monte Carlo: User-created simulation presets ---

export const simulationUserPresets = pgTable("mc_user_presets", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  simulations: integer("simulations").notNull().default(1000),
  returnMean: decimal("return_mean", { precision: 12, scale: 6 }).notNull(),
  returnStdDev: decimal("return_std_dev", {
    precision: 12,
    scale: 6,
  }).notNull(),
  inflationMean: decimal("inflation_mean", {
    precision: 12,
    scale: 6,
  }).notNull(),
  inflationStdDev: decimal("inflation_std_dev", {
    precision: 12,
    scale: 6,
  }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// --- Contribution profiles (what-if contribution overrides) ---
