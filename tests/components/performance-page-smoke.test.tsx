/**
 * The Performance page on a seeded baseline household: closing a year
 * refreshes every page that reads the year-end history, not only this one.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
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
      "taxBuckets.computeBreakdown.invalidate",
    ]);
  });
});
