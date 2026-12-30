/** Saving what budget lines count as, on a real database. Invented lines. */
import "./setup-mocks";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as sqliteSchema from "@/lib/db/schema-sqlite";
import { budgetRouter } from "@/server/routers/budget";
import {
  createTestCallerFor,
  createViewerSessionWithPermissions,
  seedBudgetItem,
  seedBudgetProfile,
} from "./setup";

const createTestCaller = createTestCallerFor({ budget: budgetRouter });

async function household(
  permissions: Parameters<typeof createViewerSessionWithPermissions>[0],
) {
  const t = await createTestCaller(
    createViewerSessionWithPermissions(permissions),
  );
  const profileId = await seedBudgetProfile(t.db);
  const fuel = seedBudgetItem(t.db, profileId, { subcategory: "Fuel" });
  const rent = seedBudgetItem(t.db, profileId, { subcategory: "Rent" });
  const saved = (id: number) =>
    t.db
      .select({ countsAs: sqliteSchema.budgetItems.countsAs })
      .from(sqliteSchema.budgetItems)
      .where(eq(sqliteSchema.budgetItems.id, id))
      .get()?.countsAs;
  return { ...t, fuel, rent, saved };
}

describe("budget.updateItemsCountsAs", () => {
  it("saves each line's own choice, and the page reads it back", async () => {
    const t = await household(["budget"]);
    try {
      await t.caller.budget.updateItemsCountsAs({
        items: [
          { id: t.fuel, countsAs: "transportation" },
          { id: t.rent, countsAs: "housing" },
        ],
      });
      const summary = await t.caller.budget.computeActiveSummary();
      expect(summary.rawItems!.map((i) => [i.subcategory, i.countsAs])).toEqual(
        expect.arrayContaining([
          ["Fuel", "transportation"],
          ["Rent", "housing"],
        ]),
      );
    } finally {
      t.cleanup();
    }
  });

  it("saves nothing when one of the lines is gone", async () => {
    const t = await household(["budget"]);
    try {
      await expect(
        t.caller.budget.updateItemsCountsAs({
          items: [
            { id: t.rent, countsAs: "housing" },
            { id: 999_999, countsAs: "saving" },
          ],
        }),
      ).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(t.saved(t.rent)).toBeNull();
    } finally {
      t.cleanup();
    }
  });

  it("refuses someone without Budget access", async () => {
    const t = await household(["savings"]);
    try {
      await expect(
        t.caller.budget.updateItemsCountsAs({
          items: [{ id: t.fuel, countsAs: "food" }],
        }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(t.saved(t.fuel)).toBeNull();
    } finally {
      t.cleanup();
    }
  });
});
