/**
 * The What-If tab's sandbox reads write nothing (RULES § The Holistic Rule,
 * rule 3): the three queries it sends its hand edits to are called with an
 * edit of every kind, and every table of the database is compared before
 * and after. Each edit must also move a figure, so the calls reach the
 * sandbox paths.
 */
import "./setup-mocks";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/budget-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/budget-api")>()),
  getActiveBudgetApi: vi.fn().mockResolvedValue("none"),
  cacheGet: vi.fn().mockResolvedValue(null),
}));

import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { budgetRouter } from "@/server/routers/budget";
import { contributionRouter } from "@/server/routers/contribution";
import { paycheckRouter } from "@/server/routers/paycheck";
import { ROUTERS_ON_POSTGRES } from "./postgres-router-db";
import {
  adminSession,
  createTestCallerFor,
  seedActiveContributions,
  seedBudgetItem,
  seedBudgetProfile,
  seedContributionAccount,
  seedJob,
  seedPerson,
} from "./setup";

const createTestCaller = createTestCallerFor({
  budget: budgetRouter,
  contribution: contributionRouter,
  paycheck: paycheckRouter,
});

type Harness = Awaited<ReturnType<typeof createTestCaller>>;

/** Every row of every table, by table name. */
function dump(sqlite: Harness["sqlite"]): Record<string, unknown[]> {
  const tables = sqlite
    .prepare(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    .all() as { name: string }[];
  return Object.fromEntries(
    tables.map(({ name }) => [
      name,
      sqlite.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all(),
    ]),
  );
}

// The dump reads the SQLite catalog (sqlite_master, rowid): SQLite only.
describe.skipIf(ROUTERS_ON_POSTGRES)("What-If sandbox reads", () => {
  it("leave every table as it was, while each edit moves a figure", async () => {
    const { caller, db, sqlite, cleanup } =
      await createTestCaller(adminSession);
    try {
      const personId = await seedPerson(db, "Rowan");
      const jobId = seedJob(db, personId, { annualSalary: "90000" });
      const accountId = seedContributionAccount(db, { jobId, personId });
      seedActiveContributions(db, "6");
      const deductionId = db
        .insert(sqliteSchema.paycheckDeductions)
        .values({
          jobId,
          deductionName: "Dental",
          isPretax: true,
          ficaExempt: false,
        })
        .returning({ id: sqliteSchema.paycheckDeductions.id })
        .get().id;
      const budgetId = await seedBudgetProfile(db);
      const itemId = seedBudgetItem(db, budgetId, { amounts: [500] });

      const sandbox = {
        sandboxSalaryEntries: { [String(jobId)]: { salary: 120000 } },
        sandboxDeductionEdits: [{ id: deductionId, amountPerPeriod: 75 }],
        sandboxDeductionAdditions: [
          { personId, name: "Vision", amountPerPeriod: 10, isPretax: true },
        ],
        sandboxContribActiveFields: {
          [String(accountId)]: { contributionValue: "10" },
        },
        sandboxContribAdditions: [
          {
            personId,
            accountType: "ira" as const,
            contributionMethod: "fixed_annual" as const,
            contributionValue: "3000",
          },
        ],
      };
      const reads = async (withSandbox: boolean) => ({
        paycheck: await caller.paycheck.computeSummary(
          withSandbox ? sandbox : undefined,
        ),
        contribution: await caller.contribution.computeSummary(
          withSandbox ? sandbox : {},
        ),
        budget: await caller.budget.computeActiveSummary(
          withSandbox
            ? {
                ...sandbox,
                itemAmountActiveFields: [{ itemId, colIndex: 0, amount: 650 }],
              }
            : undefined,
        ),
      });

      const plain = await reads(false);
      const before = dump(sqlite);
      const edited = await reads(true);
      expect(dump(sqlite)).toEqual(before);

      const net = (r: typeof plain) =>
        r.paycheck.people.find((p) => p.person.id === personId)!.paycheck!
          .netPay;
      expect(net(edited)).not.toBe(net(plain));
      expect(JSON.stringify(edited.contribution)).not.toBe(
        JSON.stringify(plain.contribution),
      );
      expect(edited.budget.allColumnResults![0]!.totalMonthly).not.toBe(
        plain.budget.allColumnResults![0]!.totalMonthly,
      );

      // The dump sees a write: one more budget line differs.
      seedBudgetItem(db, budgetId, { subcategory: "Dining", amounts: [1] });
      expect(dump(sqlite)).not.toEqual(before);
    } finally {
      cleanup();
    }
  });
});
