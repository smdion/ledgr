/**
 * The held-values tag (v0128-held-values.ts) as the restore step runs it. The real migrator runs the
 * same rows on both databases in v0114-squash-cases.ts, and the pages' figures before and after are
 * compared in tests/integration/held-values-figures.test.ts.
 */
import { describe, it, expect } from "vitest";
import { transformFromSource } from "@/lib/db/backup/restore-source";
import { readAutoVersionSchedule } from "@/lib/db/backup/auto-version-schedule";
import { HELD_MATCH_CONVERTER } from "@/lib/db/migrate/v0128-held-match";
import { HELD_RATES_CONVERTER } from "@/lib/db/migrate/v0128-held-rates";
import {
  BUDGET_TEXT_CONVERTER,
  HELD_VALUES_CONVERTERS,
  HELD_VALUES_TAG,
  ONE_EMERGENCY_FUND_CONVERTER,
  VERSION_SCHEDULE_CONVERTER,
} from "@/lib/db/migrate/v0128-held-values";
import { MIGRATION_CONVERTERS } from "@/lib/db/migrate/migration-converters";
import { pgJournal, sqliteJournal } from "../helpers/release-journals";
import { expectRestoreReplaySafe } from "./converter-replay";
import { AFTER, asText, BEFORE, shown, TAG } from "./held-values-cases";

const CONVERTERS = HELD_VALUES_CONVERTERS[HELD_VALUES_TAG];
type Row = Record<string, unknown>;

describe("the held-values tag", () => {
  it("is in both journals, with its converters", () => {
    expect(HELD_VALUES_TAG).toBe(TAG);
    for (const journal of [pgJournal, sqliteJournal])
      expect(journal.entries.map((e) => e.tag)).toContain(TAG);
    expect(MIGRATION_CONVERTERS[TAG]).toBe(CONVERTERS);
  });

  it.each([
    ["values", () => structuredClone(BEFORE)],
    ["text", asText],
  ] as const)(
    "each value becomes the one it is read as, and a replay writes nothing (JSON as %s)",
    (_, backup) => {
      expect(shown(expectRestoreReplaySafe(CONVERTERS, backup()))).toEqual(
        AFTER,
      );
    },
  );

  it.each([
    ["postgres", () => structuredClone(BEFORE)],
    ["sqlite", asText],
  ] as const)(
    "a %s backup from this very version converts the same: by value, never by version",
    (dialect, backup) => {
      const { tables } = transformFromSource(
        backup(),
        {
          from: pgJournal.entries.at(-1)!.tag,
          to: pgJournal.entries.at(-1)!.tag,
        },
        dialect,
        "2026-12-30T12:00:00.000Z",
      );
      expect(shown(tables)).toEqual(AFTER);
    },
  );

  it("names each row and field in the log", () => {
    const notes = CONVERTERS.flatMap((c) => c.convert(BEFORE).notes);
    expect(notes).toEqual([
      "7 saved plan rates outside their limits set to the limit the plan runs on: retirement_settings 801 annual_inflation; retirement_settings 802 annual_inflation; retirement_settings 801 post_retirement_inflation; retirement_settings 802 post_retirement_inflation; retirement_settings 801 tax_multiplier; retirement_settings 802 tax_multiplier; retirement_profile_people 811 salary_annual_increase",
      "5 saved employer matches below 0 set to a match of $0: contribution_accounts 301 employer_match_rate; contribution_accounts 302 employer_match_rate, employer_max_match_pct; contribution_accounts 303 employer_match_value; contribution_profiles 821 contribution_active_fields (contribution_accounts 302, 303, 304); contribution_profiles 822 contribution_active_fields (contribution_accounts 304)",
      "1 accounts the household shares, with no job, taken off payroll: contribution_accounts 305 is_payroll_deducted",
      "1 budget lines with amounts saved as text set to numbers: budget_items 831 amounts",
      "1 saved Relocation comparisons with amounts outside their limits set to what they are read as: relocation_scenarios 841 params currentExpenseOverride, relocationExpenseOverride, largePurchases, yearAdjustments",
      "2 extra emergency fund marks taken off: savings_goals 851 is_emergency_fund; savings_goals 853 is_emergency_fund",
      "1 unreadable schedules for automatic versions removed, so the default is stored as it runs: app_settings 991",
    ]);
  });
});

describe("a saved rate that isn't a number", () => {
  it("stays, but for the tax multiplier, which reads as 1", () => {
    const tables = expectRestoreReplaySafe(HELD_RATES_CONVERTER, {
      retirement_settings: [
        {
          id: 1,
          annual_inflation: "NaN",
          post_retirement_inflation: "NaN",
          tax_multiplier: "NaN",
        },
      ],
      retirement_profile_people: [{ id: 2, salary_annual_increase: "NaN" }],
    });
    expect(tables).toEqual({
      retirement_settings: [
        {
          id: 1,
          annual_inflation: "NaN",
          post_retirement_inflation: "NaN",
          tax_multiplier: "1",
        },
      ],
      retirement_profile_people: [{ id: 2, salary_annual_increase: "NaN" }],
    });
  });
});

describe("a saved employer match below 0", () => {
  it("an entry of another type keeps the value it borrowed from the account", () => {
    // Its account's match is 50% on a cap below 0; read as dollars, the entry's is $50 a year.
    const tables = expectRestoreReplaySafe(HELD_MATCH_CONVERTER, {
      contribution_accounts: [
        {
          id: 1,
          employer_match_type: "percent_of_contribution",
          employer_match_value: "50.00",
          employer_match_rate: null,
          employer_max_match_pct: "-0.030000",
        },
      ],
      contribution_profiles: [
        {
          id: 2,
          contribution_active_fields: {
            contributionAccounts: { 1: { employerMatchType: "dollar_match" } },
          },
        },
      ],
    });
    expect(tables["contribution_accounts"]).toMatchObject([
      { employer_match_value: null, employer_match_rate: "0" },
    ]);
    expect(tables["contribution_profiles"]).toMatchObject([
      {
        contribution_active_fields: {
          contributionAccounts: {
            1: {
              employerMatchType: "dollar_match",
              employerMatchValue: "50.00",
            },
          },
        },
      },
    ]);
  });
});

describe("a null match field in a profile entry", () => {
  // The app's read leaves a null field out, so the account's applies there: each of these
  // pairs is a match below 0, worth $0 before and after.
  it.each([
    ["-0.030000", { employerMaxMatchPct: null }, {}],
    [
      "-0.030000",
      { employerMaxMatchPct: null, employerMatchRate: "0.25" },
      { employerMatchRate: "0", employerMaxMatchPct: "0" },
    ],
    [
      "0.040000",
      { employerMatchType: null, employerMatchRate: "-0.25" },
      { employerMatchRate: "0" },
    ],
  ])("account cap %s, entry %o: changed %o", (cap, entry, changed) => {
    const tables = expectRestoreReplaySafe(HELD_MATCH_CONVERTER, {
      contribution_accounts: [
        {
          id: 1,
          employer_match_type: "percent_of_contribution",
          employer_match_value: null,
          employer_match_rate: "0.500000",
          employer_max_match_pct: cap,
        },
      ],
      contribution_profiles: [
        {
          id: 2,
          contribution_active_fields: { contributionAccounts: { 1: entry } },
        },
      ],
    });
    expect(tables["contribution_profiles"]).toEqual([
      {
        id: 2,
        contribution_active_fields: {
          contributionAccounts: { 1: { ...entry, ...changed } },
        },
      },
    ]);
  });
});

describe("budget amounts", () => {
  it("text that is no amount stays, as does a list that isn't one", () => {
    const rows = [
      { id: 1, amounts: ["Example", "1e3", "7", null] },
      { id: 2, amounts: "Example" },
    ];
    const tables = expectRestoreReplaySafe(BUDGET_TEXT_CONVERTER, {
      budget_items: structuredClone(rows),
    });
    expect(tables["budget_items"]).toEqual([
      { id: 1, amounts: ["Example", "1e3", 7, null] },
      rows[1],
    ]);
  });
});

describe("the emergency fund mark", () => {
  it("stays on inactive funds when no active one holds it", () => {
    const funds = [1, 2].map((id) => ({
      id,
      priority: id,
      is_active: 0,
      is_emergency_fund: 1,
    }));
    expect(
      ONE_EMERGENCY_FUND_CONVERTER.convert({ savings_goals: funds }).updates,
    ).toEqual([]);
  });
});

describe("the automatic-version schedule", () => {
  /** The settings as each database gives them: the value, or its JSON text. */
  const settings = (schedule: unknown, cron: unknown, asJson: boolean) =>
    [
      { id: 1, key: "version_auto_schedule", value: schedule },
      { id: 2, key: "version_auto_cron", value: cron },
    ]
      .filter((r) => r.value !== undefined)
      .map((r) => ({
        ...r,
        value: asJson ? JSON.stringify(r.value) : r.value,
      }));

  it.each([
    ["off", undefined, false],
    ["daily", undefined, false],
    ["weekly", "Example", false],
    ["custom", undefined, false],
    ["custom", "0 3 * * 1", false],
    ["custom", "0 25 * * *", true],
    ["custom", "Example", true],
    ["Weekly", "0 3 * * 1", true],
    ["hourly", undefined, true],
    [5, undefined, true],
  ])("%s with the line %s: removed %s", (schedule, cron, removed) => {
    for (const asJson of [true, false]) {
      const tables = expectRestoreReplaySafe(VERSION_SCHEDULE_CONVERTER, {
        app_settings: settings(schedule, cron, asJson),
      });
      const kept = (tables["app_settings"] as Row[]).map((r) => r["key"]);
      expect(kept.includes("version_auto_schedule")).toBe(!removed);
      // What runs is what ran.
      expect(
        readAutoVersionSchedule(removed ? undefined : schedule, cron).runs,
      ).toEqual(readAutoVersionSchedule(schedule, cron).runs);
    }
  });
});
