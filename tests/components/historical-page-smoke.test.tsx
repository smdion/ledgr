/**
 * Smoke test for the Historical page (v0.10.4 commit 5a, before 16 moves
 * it): the year-end table renders with the current year and a past one,
 * and editing a past year's cell sends historical.update.
 */
// The page mounted on a seeded baseline household, its queries answered by
// the router (tests/baseline/screen-mount.tsx); mutations are recorded by
// trpc-mock, not run.
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema-sqlite";
import { clearSharedBuilds } from "@/server/services/shared-builds";
import { seededPage } from "../baseline/screen-mount";
import { press } from "./pointer";
import { mutationCalls } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin" },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));
beforeEach(() => {
  user.current = { name: "Alex", role: "admin" };
});

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/historical/historical-content"))
      .HistoricalContent,
);

/** A finalized 2025 (the seeder writes only today's snapshot). */
function finalize2025() {
  page
    .household()
    .db.insert(schema.netWorthAnnual)
    .values({
      yearEndDate: "2025-12-31",
      grossIncome: "250000",
      combinedAgi: "0",
      cash: "0",
      houseValue: "0",
      retirementTotal: "0",
      hsa: "0",
      ltBrokerage: "0",
      espp: "0",
      rBrokerage: "0",
      otherAssets: "0",
      mortgageBalance: "0",
      otherLiabilities: "0",
      portfolioTotal: "0",
      portfolioByTaxLocation: { retirement: {}, portfolio: {} },
    })
    .onConflictDoNothing()
    .run();
  clearSharedBuilds();
  page.fresh();
}

describe("Historical page", () => {
  it("shows the year-end table with the current year", async () => {
    await page.mount();
    expect(screen.getByRole("heading", { name: "Historical" })).toBeTruthy();
    expect(screen.getByText("2026")).toBeTruthy();
    expect(screen.getAllByText("$881,603.86").length).toBeGreaterThan(0);
  });

  describe("End Bal's ?, when the snapshot is newer than the last Performance update", () => {
    const STAMP = "performance_last_updated";
    /** This year's first record with this gain, Performance last updated at `at`. */
    const given = async (gain: string, at: string) => {
      const { db } = page.household();
      const record = db
        .select()
        .from(schema.accountPerformance)
        .where(eq(schema.accountPerformance.year, 2026))
        .get()!;
      db.update(schema.accountPerformance)
        .set({ yearlyGainLoss: gain })
        .where(eq(schema.accountPerformance.id, record.id))
        .run();
      db.delete(schema.appSettings)
        .where(eq(schema.appSettings.key, STAMP))
        .run();
      db.insert(schema.appSettings).values({ key: STAMP, value: at }).run();
      db.update(schema.portfolioSnapshots)
        .set({ snapshotDate: "2026-03-05" })
        .run();
      clearSharedBuilds();
      page.fresh();
      await page.mount();
      return within(screen.getByText("2026").closest("tr")!);
    };
    const before = () => {
      const { db } = page.household();
      return {
        records: db.select().from(schema.accountPerformance).all(),
        stamps: db
          .select()
          .from(schema.appSettings)
          .where(eq(schema.appSettings.key, STAMP))
          .all(),
        snapshot: db.select().from(schema.portfolioSnapshots).get()!,
      };
    };
    let kept: ReturnType<typeof before>;
    beforeEach(() => {
      kept = before();
    });
    afterEach(() => {
      const { db } = page.household();
      for (const { id, yearlyGainLoss } of kept.records)
        db.update(schema.accountPerformance)
          .set({ yearlyGainLoss })
          .where(eq(schema.accountPerformance.id, id))
          .run();
      db.delete(schema.appSettings)
        .where(eq(schema.appSettings.key, STAMP))
        .run();
      if (kept.stamps.length > 0)
        db.insert(schema.appSettings).values(kept.stamps).run();
      db.update(schema.portfolioSnapshots)
        .set({ snapshotDate: kept.snapshot.snapshotDate })
        .run();
      clearSharedBuilds();
      page.fresh();
    });

    it("opens on a tap with both dates", async () => {
      const row = await given("100", "2026-03-04T18:00:00.000Z");
      press(row.getByText("?"), "touch");
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "This balance is from the Mar 5, 2026 snapshot. Money in and gain were last updated Mar 4, 2026, so the row may not add up until you update Performance.",
      );
    });

    it.each([
      ["the same day", "100", "2026-03-05T18:00:00.000Z"],
      ["an older snapshot", "100", "2026-03-06T18:00:00.000Z"],
      ["nothing typed this year", "0", "2026-03-04T18:00:00.000Z"],
    ])("isn't there for %s", async (_case, gain, at) => {
      const row = await given(gain, at);
      expect(row.queryByText("?")).toBeNull();
    });
  });

  it("marks the year that just ended as not closed yet, and lets nobody edit it", async () => {
    const { db } = page.household();
    const account = db.select().from(schema.performanceAccounts).get()!;
    db.insert(schema.accountPerformance)
      .values({
        year: 2025,
        performanceAccountId: account.id,
        institution: "Example Funds",
        accountLabel: "Example",
        beginningBalance: "1000",
        totalContributions: "500",
        yearlyGainLoss: "100",
        endingBalance: "1600",
        employerContributions: "0",
        fees: "0",
        distributions: "0",
        isActive: true,
        parentCategory: "Retirement",
      })
      .run();
    clearSharedBuilds();
    page.fresh();
    await page.mount();
    const row = within(screen.getByText("2025").closest("tr")!);
    expect(row.getByText("Not closed yet")).toBeTruthy();
    expect(row.getAllByText("$1,600.00").length).toBeGreaterThan(0);
    expect(row.queryAllByTitle(/Double-click to edit/)).toEqual([]);
    expect(screen.getAllByText("Not closed yet")).toHaveLength(1);
  });

  it("a year's property tax is edited here only while House has none for it", async () => {
    finalize2025();
    const { caller, db } = page.household();
    db.update(schema.netWorthAnnual).set({ propertyTaxes: "3210" }).run();
    clearSharedBuilds();
    page.fresh();
    const taxCell = (text: string) => screen.getByText(text).closest("td")!;
    await page.mount();
    expect(taxCell("$3,210.00").title).toBe("Double-click to edit");
    cleanup();
    await caller.assets.upsertPropertyTax({
      year: 2025,
      replace: true,
      taxAmount: 4321,
    });
    clearSharedBuilds();
    page.fresh();
    await page.mount();
    expect(taxCell("$4,321.00").title).toBe("");
    db.delete(schema.propertyTaxes).run();
    db.update(schema.netWorthAnnual).set({ propertyTaxes: null }).run();
    clearSharedBuilds();
    page.fresh();
  });

  it("saves a past year's edited cell", async () => {
    finalize2025();
    await page.mount();
    const row = screen.getByText("2025").closest("tr")!;
    const cell = within(row).getAllByTitle("Double-click to edit")[0]!;
    fireEvent.doubleClick(cell);
    const input = within(row).getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "1234" } });
    fireEvent.blur(input);
    expect(mutationCalls("historical.update")).toEqual([
      { year: 2025, fields: { otherLiabilities: 1234 } },
    ]);
  });

  it("offers a viewer no edit on a past year's cell", async () => {
    user.current = { name: "Alex", role: "viewer" };
    finalize2025();
    await page.mount();
    const row = within(screen.getByText("2025").closest("tr")!);
    expect(row.queryByText("Not closed yet")).toBeNull();
    expect(row.queryAllByTitle("Double-click to edit")).toEqual([]);
  });

  // Last: it empties the household the tests above share.
  it("with no history, links to Portfolio and keeps Job History in reach", async () => {
    const { db } = page.household();
    db.delete(schema.portfolioSnapshots).run();
    db.delete(schema.netWorthAnnual).run();
    db.delete(schema.performanceHistory).run();
    db.delete(schema.accountPerformance).run();
    clearSharedBuilds();
    page.fresh();
    await page.mount();
    expect(
      screen.getByRole("link", { name: /Add a portfolio snapshot/ }),
    ).toHaveAttribute("href", "/portfolio");
    // Paycheck sends a household with no job here to add one.
    expect(
      screen.getByRole("button", { name: /Job History/ }),
    ).toBeInTheDocument();
  });
});
