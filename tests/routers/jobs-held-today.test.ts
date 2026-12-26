/**
 * A job with a last day already entered is still held until that day, and a job that hasn't
 * started isn't held yet: the pay schedule of a contribution edited from the budget.
 */
import "./setup-mocks";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import {
  createTestCallerFor,
  seedBudgetItem,
  seedContributionAccount,
  seedContributionProfile,
  seedJob,
  seedPerson,
} from "./setup";
import { SKIPPED_AMOUNT_REASONS } from "@/lib/config/display-labels/budget-saves";
import * as schema from "@/lib/db/schema-sqlite";
import { budgetRouter } from "@/server/routers/budget";

const createTestCaller = createTestCallerFor({ budget: budgetRouter });

let t: Awaited<ReturnType<typeof createTestCaller>>;
let personId: number;

beforeEach(async () => {
  t = await createTestCaller();
  personId = await seedPerson(t.db, "Alex");
});

afterEach(() => t.cleanup());

const HELD = { startDate: "2020-01-01", payPeriod: "biweekly" } as const;
const HELD_AND_ENDING = { ...HELD, endDate: "2099-06-30" } as const;
const NEXT = { startDate: "2099-07-01", payPeriod: "monthly" } as const;
const ENDED = { ...HELD, endDate: "2021-06-30" } as const;

const STORED = 100;
const MONTHLY = 1000;
/** $1,000 a month, as the amount per check of a job paid every two weeks. */
const PER_BIWEEKLY_CHECK = 461.54;

describe("a per-paycheck contribution edited from the budget", () => {
  /** Edits the linked line to $1,000 a month: what is saved, and what the budget then shows. */
  async function edit(ownership: "individual" | "joint" = "individual") {
    const accountId = seedContributionAccount(t.db, {
      personId: ownership === "joint" ? null : personId,
      ownership,
      jobId: null,
      accountType: "brokerage",
      parentCategory: "Portfolio",
      taxTreatment: "after_tax",
    });
    const contribution = seedContributionProfile(t.db, {
      name: "Edited",
      contributionActiveFields: {
        contributionAccounts: {
          [String(accountId)]: {
            contributionValue: String(STORED),
            contributionMethod: "fixed_per_period",
          },
        },
      },
    });
    const { id: budgetId } = t.db
      .insert(schema.budgetProfiles)
      .values({ name: "Plan", isActive: true, columnLabels: ["Usual"] })
      .returning({ id: schema.budgetProfiles.id })
      .get();
    const id = seedBudgetItem(t.db, budgetId, {
      amounts: [0],
      contributionAccountId: accountId,
    });
    const selection = { contribution };
    const refused = await t.caller.budget
      .updateItemAmount({ id, colIndex: 0, amount: MONTHLY, selection })
      .then(
        () => undefined,
        (error: Error) => error.message,
      );
    const row = t.db
      .select()
      .from(schema.contributionProfiles)
      .where(eq(schema.contributionProfiles.id, contribution))
      .get()!;
    const { contributionAccounts } = row.contributionActiveFields as {
      contributionAccounts: Record<string, { contributionValue: string }>;
    };
    const page = await t.caller.budget.computeActiveSummary({ selection });
    return {
      refused,
      saved: Number(contributionAccounts[String(accountId)]!.contributionValue),
      shown: page.rawItems!.find((i) => i.id === id)!.contribAmount,
    };
  }

  it("is saved when the job held now has a last day entered", async () => {
    seedJob(t.db, personId, HELD_AND_ENDING);
    const { saved, shown } = await edit();
    expect(saved).toBe(PER_BIWEEKLY_CHECK);
    expect(shown).toBeCloseTo(MONTHLY, 1);
  });

  it("uses the job held now, not the next one already entered", async () => {
    seedJob(t.db, personId, HELD_AND_ENDING);
    seedJob(t.db, personId, NEXT);
    const { saved, shown } = await edit();
    expect(saved).toBe(PER_BIWEEKLY_CHECK);
    expect(shown).toBeCloseTo(MONTHLY, 1);
  });

  it("a joint one is saved when only the next job has another schedule", async () => {
    seedJob(t.db, personId, HELD);
    seedJob(t.db, personId, NEXT);
    const { saved, shown } = await edit("joint");
    expect(saved).toBe(PER_BIWEEKLY_CHECK);
    expect(shown).toBeCloseTo(MONTHLY, 1);
  });

  const REFUSED = {
    refused: SKIPPED_AMOUNT_REASONS["no-pay-schedule"],
    saved: STORED,
    shown: 0,
  };

  it("keeps its amount, and says why, when the only job has ended", async () => {
    seedJob(t.db, personId, ENDED);
    expect(await edit()).toEqual(REFUSED);
  });

  it("keeps its amount, and says why, when the only job hasn't started", async () => {
    seedJob(t.db, personId, NEXT);
    expect(await edit()).toEqual(REFUSED);
  });
});
