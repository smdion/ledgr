/** The database seeds the build-engine-payload parts share. */
import "../../../../routers/setup-mocks";
import { createTestCallerFor } from "../../../../routers/setup";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import type * as sqliteSchema from "@/lib/db/schema-sqlite";

// Its tests read the database handles only, so they need no routers.
export const createTestCaller = createTestCallerFor({});

export async function getSchema() {
  return await import("@/lib/db/schema");
}

export async function markPrimary(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  personId: number,
) {
  const schema = await getSchema();
  const { eq } = await import("drizzle-orm");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
  (db as any)
    .update(schema.people)
    .set({ isPrimaryUser: true })
    .where(eq(schema.people.id, personId))
    .run();
}

export async function insertBudgetProfile(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  name: string,
) {
  const schema = await getSchema();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
  return (db as any)
    .insert(schema.budgetProfiles)
    .values({ name, isActive: true, columnLabels: ["Standard"] })
    .returning({ id: schema.budgetProfiles.id })
    .get().id as number;
}

export async function insertBudgetItem(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  profileId: number,
  category: string,
  subcategory: string,
  amounts: number[],
) {
  const schema = await getSchema();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
  (db as any)
    .insert(schema.budgetItems)
    .values({ profileId, category, subcategory, amounts })
    .run();
}

/** A person's own values, on their per-person row (seedFirstProfileWithRaise). */
export const PERSON_VALUES = {
  retirementAge: 65,
  endAge: 95,
  socialSecurityMonthly: "2500",
  ssStartAge: 67,
};

export async function seedRetirementSettings(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  personId: number,
  overrides: Record<string, unknown> = {},
) {
  const schema = await getSchema();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
  (db as any)
    .insert(schema.retirementSettings)
    .values({
      personId,
      returnAfterRetirement: "0.04",
      annualInflation: "0.03",
      filingStatus: "MFJ",
      ...overrides,
    })
    .run();
}

/** Seeds a raw contribution account (no value of its own) and returns its
 * id — pair with seedContributionProfileFor to give it a value. */
export async function seedContributionAccount(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  personId: number,
  jobId: number | null,
  perfAccountId: number,
  overrides: Record<string, unknown> = {},
): Promise<number> {
  const schema = await getSchema();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
  const acct = (db as any)
    .insert(schema.contributionAccounts)
    .values({
      personId,
      jobId,
      accountType: "401k",
      parentCategory: "Retirement",
      taxTreatment: "pre_tax",
      employerMatchType: "percent_of_contrib",
      employerMatchValue: "0.50",
      employerMaxMatchPct: "0.06",
      isActive: true,
      performanceAccountId: perfAccountId,
      ...overrides,
    })
    .returning({ id: schema.contributionAccounts.id })
    .get();
  return acct.id;
}

/** Seeds a Contribution Profile giving each of the given account ids a
 * percent_of_salary value of 0.10 — accounts carry no value of their own. */
export async function seedContributionProfileForAccounts(
  db: BetterSQLite3Database<typeof sqliteSchema>,
  accountIds: number[],
): Promise<number> {
  const schema = await getSchema();
  const contributionAccounts: Record<string, unknown> = {};
  for (const id of accountIds) {
    contributionAccounts[String(id)] = {
      contributionValue: "0.10",
      contributionMethod: "percent_of_salary",
    };
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- dynamic schema import requires runtime cast
  const profile = (db as any)
    .insert(schema.contributionProfiles)
    .values({
      name: "Test Contrib Profile",
      contributionActiveFields: { contributionAccounts },
    })
    .returning({ id: schema.contributionProfiles.id })
    .get();
  return profile.id;
}
