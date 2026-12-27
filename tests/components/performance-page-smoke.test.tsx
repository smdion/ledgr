/**
 * The Performance page on a seeded baseline household: closing a year
 * refreshes every page that reads the year-end history, not only this one.
 * A missing cost basis is named, and the custom filter opens and closes.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { EDIT_LOCK_KEYS } from "@/components/ui/edit-lock-toggle";
import * as schema from "@/lib/db/schema-sqlite";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { seededPage } from "../baseline/screen-mount";
import {
  mutationCalls,
  setQuery,
  utilsCalledPaths,
  utilsCalls,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/performance/performance-content"))
      .PerformanceContent,
);

describe("Performance page", () => {
  it("refreshes every page that reads the year-end history once a year is closed", async () => {
    // An open 2026 (the seeder writes no Performance rows).
    const { db } = page.household();
    const account = db.select().from(schema.performanceAccounts).limit(1).get();
    const figures = {
      year: 2026,
      beginningBalance: "1000",
      totalContributions: "0",
      yearlyGainLoss: "100",
      endingBalance: "1100",
    };
    db.insert(schema.accountPerformance)
      .values({
        ...figures,
        performanceAccountId: account!.id,
        institution: "Example Bank",
        accountLabel: "Brokerage",
        parentCategory: "Portfolio",
      })
      .run();
    db.insert(schema.annualPerformance)
      .values({
        ...figures,
        category: "Brokerage",
        lifetimeGains: "100",
        lifetimeContributions: "0",
        lifetimeMatch: "0",
        isCurrentYear: true,
      })
      .run();
    clearSharedBuilds();
    page.fresh();
    await page.mount();
    // Asked for once the window opens, after the mount has settled.
    setQuery(
      "performance.getYearCloseFigures",
      await page.household().caller.performance.getYearCloseFigures({
        year: 2026,
      }),
    );
    setQuery("netWorth.portfolioSnapshots.getLatest", null);
    fireEvent.click(screen.getByRole("button", { name: "Close 2026" }));
    const step = within(await screen.findByRole("dialog"));
    // With no snapshot, step 1 only goes on.
    fireEvent.click(await step.findByRole("button", { name: "Continue" }));
    fireEvent.click(
      await step.findByRole("button", { name: "Save and continue" }),
    );
    fireEvent.click(await step.findByRole("button", { name: "Continue" }));
    const refreshed = utilsCalls("historical.invalidate").length;
    fireEvent.click(await step.findByRole("button", { name: "Close 2026" }));
    expect(mutationCalls("performance.finalizeYear")).toHaveLength(1);
    expect(utilsCalls("historical.invalidate")).toHaveLength(refreshed + 1);
    expect(utilsCalledPaths()).toEqual([
      "assets.computeSummary.invalidate",
      "historical.invalidate",
      "milestones.invalidate",
      "netWorth.invalidate",
      "performance.computeSummary.invalidate",
      "projection.readings.invalidate",
    ]);
  });

  it("names a brokerage that holds money with no cost basis", async () => {
    const { db } = page.household();
    const brokerage = db
      .select()
      .from(schema.performanceAccounts)
      .all()
      .find((a) => a.accountType === "brokerage")!;
    db.update(schema.performanceAccounts).set({ costBasis: "0" }).run();
    db.insert(schema.accountPerformance)
      .values({
        year: 2025,
        beginningBalance: "1000",
        totalContributions: "0",
        yearlyGainLoss: "234",
        endingBalance: "1234",
        performanceAccountId: brokerage.id,
        institution: brokerage.institution,
        accountLabel: "Brokerage",
        parentCategory: brokerage.parentCategory,
      })
      .onConflictDoNothing()
      .run();
    clearSharedBuilds();
    page.fresh();
    await page.mount();
    expect(
      screen.getByText(/ holds \$[\d,.]+ with no cost basis entered/),
    ).toBeTruthy();
  });

  it("remembers that the year table was unlocked", async () => {
    await page.mount();
    fireEvent.click(screen.getByRole("button", { name: "Unlock to edit" }));
    expect(screen.getByText("Editing")).toBeTruthy();
    expect(
      localStorage.getItem(EDIT_LOCK_KEYS.performanceTableEditLocked),
    ).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "Lock editing" }));
    expect(screen.getByText("View only — unlock to edit")).toBeTruthy();
  });

  // The page shows the saved setting, and the mock saves nothing: each
  // button's save is read, and the filter is opened by its stored setting.
  it("opens and closes the custom filter by its saved setting", async () => {
    const saved = () => mutationCalls("settings.appSettings.upsert").at(-1);
    const key = "performance_use_custom_filter";
    await page.mount();
    expect(screen.queryByTitle("Choose the years to include")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Filter by Account & Year →" }),
    );
    expect(saved()).toEqual({ key, value: true });

    await page
      .household()
      .caller.settings.appSettings.upsert({ key, value: true });
    // A year of totals with no dates: the filter's row says so.
    const { db } = page.household();
    const account = db.select().from(schema.performanceAccounts).limit(1).get();
    db.insert(schema.accountPerformance)
      .values({
        year: 2021,
        beginningBalance: "40000",
        totalContributions: "40000",
        yearlyGainLoss: "6000",
        endingBalance: "86000",
        performanceAccountId: account!.id,
        institution: "Example Bank",
        accountLabel: "Undated",
        parentCategory: account!.parentCategory,
      })
      .run();
    page.fresh();
    cleanup();
    await page.mount();
    expect(screen.getByTitle("Choose the years to include")).toBeTruthy();
    expect(
      within(screen.getByRole("row", { name: /^2021/ })).getByText(
        "Timing not known",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Brokerage" }));
    expect(saved()).toEqual({
      key: "performance_selected_account_ids",
      value: expect.stringMatching(/^[\d,]+$/),
    });
    fireEvent.click(
      screen.getByRole("button", { name: "← Back to Category View" }),
    );
    expect(saved()).toEqual({ key, value: false });
  });
});
