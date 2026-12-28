/**
 * A stored active Contribution or Salary Profile id that isn't a whole
 * number reads as no profile chosen on every path that reads it (the one
 * reader, activeProfileId), and the stored value stays as it is.
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_ACTIVE_SALARY_PROFILE_ID,
} from "@/lib/constants/settings-keys";
import { BLANK_SALARY_ENTRY } from "@/lib/db/shapes/salary-entry-defaults";
import {
  createTestCallerFor,
  seedAppSetting,
  seedContributionAccount,
  seedContributionProfile,
  seedSalaryProfile,
  seedStandardDataset,
} from "./setup";
import { budgetRouter } from "@/server/routers/budget";
import { milestonesRouter } from "@/server/routers/milestones";
import { fetchRetirementData } from "@/server/services/projection/engine-payload/load";
import { activeProfileRunNotes } from "@/server/services/profiles/active-profile-notes";

const createTestCaller = createTestCallerFor({
  budget: budgetRouter,
  milestones: milestonesRouter,
});

type Harness = Awaited<ReturnType<typeof createTestCaller>>;
type Stored = Parameters<typeof seedAppSetting>[2];

/** Write a setting over whatever the standard dataset stored. */
function store(h: Harness, key: string, value: Stored): void {
  h.db
    .delete(sqliteSchema.appSettings)
    .where(eq(sqliteSchema.appSettings.key, key))
    .run();
  seedAppSetting(h.db, key, value);
}

const BAD: Array<[string, string, Stored]> = [
  ["2.5", SK_ACTIVE_CONTRIB_PROFILE_ID, 2.5],
  ['"1e400"', SK_ACTIVE_CONTRIB_PROFILE_ID, "1e400"],
  ['"abc"', SK_ACTIVE_CONTRIB_PROFILE_ID, "abc"],
  ["2.5 (salary)", SK_ACTIVE_SALARY_PROFILE_ID, 2.5],
];

/**
 * Profiles 2 and 3 of each kind, each giving another take-home pay: a
 * 2.5 that rounds or truncates to an id would read one of them.
 */
function seedRivalProfiles(h: Harness, jobId: number, personId: number) {
  const account = seedContributionAccount(h.db, { personId, jobId });
  const contribution = [5, 10].map((percent) =>
    seedContributionProfile(h.db, {
      name: `Saves ${percent}%`,
      contributionActiveFields: {
        contributionAccounts: {
          [String(account)]: {
            contributionMethod: "percent_of_salary",
            contributionValue: String(percent),
          },
        },
      },
    }),
  );
  const salary = [60_000, 90_000].map((pay) =>
    seedSalaryProfile(h.db, {
      name: `Earns ${pay}`,
      salaries: { [String(jobId)]: { ...BLANK_SALARY_ENTRY, salary: pay } },
    }),
  );
  expect({ contribution, salary }).toEqual({
    contribution: [2, 3],
    salary: [2, 3],
  });
}

/** A read without its row stamps (`createdAt`, `updatedAt`), which differ
 *  between two databases seeded a second apart. */
const withoutStamps = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (k, v: unknown) =>
      k === "createdAt" || k === "updatedAt" ? undefined : v,
    ),
  );

/** What the Budget page shows, and the projection's notes on the active profiles. */
async function budgetAndNotes(h: Harness) {
  return {
    totals: withoutStamps(await h.caller.budget.computeProfileTotals()),
    summary: withoutStamps(await h.caller.budget.computeActiveSummary()),
    notes: activeProfileRunNotes(await fetchRetirementData(h.rawDb)),
  };
}

/** Stores `value` under `key` (null: removes it) and reads the pages. */
async function readWith(key: string, value: Stored | null) {
  const h = await createTestCaller();
  try {
    const { jobId, personId } = seedStandardDataset(h.db);
    seedRivalProfiles(h, jobId, personId);
    if (value === null)
      h.db
        .delete(sqliteSchema.appSettings)
        .where(eq(sqliteSchema.appSettings.key, key))
        .run();
    else store(h, key, value);
    const read = await budgetAndNotes(h);
    await expect(h.caller.milestones.recordReached()).resolves.toBeDefined();
    const stored = h.db
      .select()
      .from(sqliteSchema.appSettings)
      .where(eq(sqliteSchema.appSettings.key, key))
      .get();
    return { ...read, stored: stored?.value };
  } finally {
    h.cleanup();
  }
}

const NOTE: Record<string, string> = {
  [SK_ACTIVE_CONTRIB_PROFILE_ID]:
    "The saved active Contribution Profile is gone or can't be read, so none is active and no contributions are counted. Make one active in Profiles and Plans.",
  [SK_ACTIVE_SALARY_PROFILE_ID]:
    "The saved active Salary Profile is gone or can't be read, so none is active and no salaries are counted. Make one active in Profiles and Plans.",
};

// RULES § How Ledgr calculates 7: a corrupt stored active-profile id reads as
// no profile chosen; Ledgr shows a note and writes nothing.
describe.each(BAD)(
  "a stored active id of %s reads as none chosen",
  (_label, key, value) => {
    it("the Budget page shows no profile's figures, the projection notes it, and the value stays stored", async () => {
      const none = await readWith(key, null);
      const picked = await readWith(key, 2);
      const bad = await readWith(key, value);
      expect(picked.totals).not.toEqual(none.totals);
      expect({ totals: bad.totals, summary: bad.summary }).toEqual({
        totals: none.totals,
        summary: none.summary,
      });
      expect(none.notes).toEqual([]);
      expect(bad.notes).toEqual([NOTE[key]]);
      expect(bad.stored).toEqual(value);
    });
  },
);

describe("stored active ids that the paths accept", () => {
  it("a whole-number id computes on every path", async () => {
    const h = await createTestCaller();
    try {
      seedStandardDataset(h.db);
      const id = seedContributionProfile(h.db, { name: "Picked" });
      store(h, SK_ACTIVE_CONTRIB_PROFILE_ID, id);
      const summary = await h.caller.budget.computeActiveSummary();
      expect(summary?.netMonthlyIncome).toEqual(expect.any(Number));
      await expect(
        h.caller.budget.computeProfileTotals(),
      ).resolves.toBeTruthy();
      await expect(h.caller.milestones.recordReached()).resolves.toBeDefined();
    } finally {
      h.cleanup();
    }
  });
});
