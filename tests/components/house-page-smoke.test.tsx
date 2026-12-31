/**
 * Smoke test for the House page (v0.10.4 commit 5a): home value, mortgage
 * summary and improvements render, and adding an improvement sends
 * assets.addHomeImprovement.
 */
// The page mounted on a seeded baseline household, its queries answered by
// the router (tests/baseline/screen-mount.tsx); mutations are recorded by
// trpc-mock, not run.
import "../routers/setup-mocks";
import "../baseline/mocks";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { seededPage } from "../baseline/screen-mount";
import { mutationCalls } from "./trpc-mock";
import { formatCurrency } from "@/lib/utils/format";
import { EDIT_LOCK_KEYS } from "@/components/ui/edit-lock-toggle";
import { eq } from "drizzle-orm";

const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin" },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

vi.mock("@/components/ui/confirm-dialog", () => ({
  confirm: vi.fn(async () => true),
}));

// The Property Taxes padlock is remembered: each test starts locked.
beforeEach(() => {
  localStorage.clear();
  user.current = { name: "Alex", role: "admin" };
});

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/house/house-content")).HouseContent,
);

describe("House page", () => {
  it("shows the home value, the mortgage summary and improvements", async () => {
    await page.mount();
    expect(screen.getByRole("heading", { name: "House" })).toBeTruthy();
    // In the Home Value card and in Your Home.
    expect(screen.getAllByText("$680,000.00")).toHaveLength(2);
    expect(screen.getByText("Mortgage Summary")).toBeTruthy();
    expect(screen.getByText("No home improvements recorded.")).toBeTruthy();
  });

  it("edits and removes the home", async () => {
    await page.mount();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const price = screen.getByLabelText<HTMLInputElement>(
      "Home Purchase Price",
    ).value;
    fireEvent.change(screen.getByLabelText("Home Value Today"), {
      target: { value: "700000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("assets.saveHome")).toEqual([
      { purchasePrice: price, estimatedValue: "700000" },
    ]);
    // Saving closed the form, so the card's buttons are back.
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(mutationCalls("assets.removeHome")).toHaveLength(1),
    );
  });

  it("adds a home improvement", async () => {
    await page.mount();
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));
    fireEvent.change(screen.getByPlaceholderText("Description"), {
      target: { value: "New windows" },
    });
    fireEvent.change(screen.getByPlaceholderText("Cost"), {
      target: { value: "12000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("assets.addHomeImprovement")).toEqual([
      { year: 2026, description: "New windows", cost: 12000 },
    ]);
  });

  it("saves an edited property tax year as a replacement", async () => {
    const { caller } = page.household();
    await caller.assets.upsertPropertyTax({
      year: 2018,
      taxAmount: 3000,
    });
    page.fresh();
    await page.mount();
    fireEvent.click(screen.getByTitle("Unlock to edit"));
    fireEvent.click(screen.getByText("$3,000.00"));
    fireEvent.change(screen.getByLabelText("Tax Amount"), {
      target: { value: "3100" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("assets.upsertPropertyTax")).toEqual([
      {
        year: 2018,
        replace: true,
        assessedValue: null,
        taxAmount: 3100,
        note: null,
      },
    ]);
    expect(screen.getByRole("cell", { name: "2018" })).toBeTruthy();
  });

  it("remembers the Property Taxes padlock, and names each year's delete", async () => {
    await page
      .household()
      .caller.assets.upsertPropertyTax({ year: 2016, taxAmount: 2500 });
    page.fresh();
    await page.mount();
    fireEvent.click(screen.getByRole("button", { name: "Unlock to edit" }));
    expect(
      screen.getByRole("button", { name: "Delete 2016 property tax" }),
    ).toBeTruthy();
    expect(localStorage.getItem(EDIT_LOCK_KEYS.propertyTaxesEditLocked)).toBe(
      "false",
    );
  });

  it("edits and deletes a home improvement", async () => {
    const { caller, db } = page.household();
    const schema = await import("@/lib/db/schema-sqlite");
    await caller.assets.addHomeImprovement({
      year: 2021,
      description: "Deck",
      cost: 8000,
    });
    const { id } = db.select().from(schema.homeImprovementItems).get()!;
    page.fresh();
    await page.mount();
    expect(screen.getByText("($8,000.00 total)")).toBeTruthy();
    fireEvent.keyDown(screen.getByRole("button", { name: /^Deck/ }), {
      key: "Enter",
    });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Cost" }), {
      target: { value: "8500" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("assets.updateHomeImprovement")).toEqual([
      { id, description: "Deck", cost: 8500 },
    ]);
    // Saving closed the row, so its delete button is back.
    fireEvent.click(screen.getByRole("button", { name: "Delete Deck" }));
    expect(mutationCalls("assets.deleteHomeImprovement")).toEqual([{ id }]);
    // The recorded delete, done for real: the later tests start without one.
    await caller.assets.deleteHomeImprovement({ id });
    page.fresh();
  });

  it("shows a property tax note whole", async () => {
    const note = "2017 had 2 entries, now added together: $4,000.00, $200.00.";
    await page
      .household()
      .caller.assets.upsertPropertyTax({ year: 2017, taxAmount: 4200, note });
    page.fresh();
    await page.mount();
    expect(screen.getByText(note).className).not.toContain("truncate");
  });

  it("shows Net Worth's mortgage balance and equity when two loans are owed", async () => {
    const { caller } = page.household();
    await caller.mortgage.mortgageLoans.create({
      name: "Second Loan",
      isActive: true,
      interestRate: "0.05",
      termYears: 30,
      originalLoanAmount: "200000",
      firstPaymentDate: "2020-01-01",
      principalAndInterest: "1073.64",
    } as never);
    const { current } = await caller.assets.computeSummary({});
    page.fresh();
    await page.mount();
    const card = (title: string) =>
      screen.getByRole("heading", { name: title }).closest(".rounded-lg")!
        .textContent;
    expect(card("Mortgage Balance")).toContain(
      formatCurrency(current.mortgageBalance),
    );
    expect(card("Equity")).toContain(formatCurrency(current.houseEquity!));
  });

  it("leaves the active loan's calculated balance to the Mortgage Summary, off the total's card", async () => {
    const { caller, db } = page.household();
    const schema = await import("@/lib/db/schema-sqlite");
    const { activeLoanId } = await caller.mortgage.computeActiveSummary();
    const loan = db
      .select()
      .from(schema.mortgageLoans)
      .all()
      .find((l) => l.id === activeLoanId)!;
    db.update(schema.mortgageLoans)
      .set({ apiBalance: "123456.78", apiBalanceDate: "2026-01-01" })
      .where(eq(schema.mortgageLoans.id, loan.id))
      .run();
    const { activeLoanResult } = await caller.mortgage.computeActiveSummary();
    page.fresh();
    await page.mount();
    const card = (title: string | RegExp) =>
      screen.getByRole("heading", { name: title }).closest(".rounded-lg")!
        .textContent;
    expect(card("Mortgage Balance")).not.toContain("Calculated");
    expect(card(/^Mortgage Summary/)).toContain(
      `Calculated: ${formatCurrency(activeLoanResult!.calculatedBalance!)}`,
    );
  });

  it("offers a viewer no add, padlock or delete", async () => {
    const { caller, db } = page.household();
    const schema = await import("@/lib/db/schema-sqlite");
    await caller.assets.addHomeImprovement({
      year: 2022,
      description: "Shed",
      cost: 1500,
    });
    const { id } = db
      .select()
      .from(schema.homeImprovementItems)
      .where(eq(schema.homeImprovementItems.description, "Shed"))
      .get()!;
    // A padlock this browser left open doesn't unlock the card for a viewer.
    localStorage.setItem(EDIT_LOCK_KEYS.propertyTaxesEditLocked, "false");
    user.current = { name: "Alex", role: "viewer" };
    page.fresh();
    await page.mount();
    expect(screen.getByText("Shed")).toBeTruthy();
    expect(screen.getByText("Property Taxes")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "+ Add" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Unlock to edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lock editing" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Delete/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Shed/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    await caller.assets.deleteHomeImprovement({ id });
    page.fresh();
  });
});

describe("House page with no loan and no home", () => {
  /** The household without its loan and home; it has no improvement either. */
  async function withoutHome() {
    const { db } = page.household();
    const schema = await import("@/lib/db/schema-sqlite");
    db.delete(schema.mortgageLoans).run();
    db.delete(schema.homes).run();
    return { db, schema };
  }

  it("offers an admin the home's form, and a viewer none", async () => {
    await withoutHome();
    page.fresh();
    await page.mount();
    expect(screen.getByText(/^No home entered\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add your home" }));
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Home Purchase Price"), {
      target: { value: "400000" },
    });
    fireEvent.click(save);
    expect(mutationCalls("assets.saveHome")).toEqual([
      { purchasePrice: "400000", estimatedValue: null },
    ]);
    cleanup();
    user.current = { name: "Alex", role: "viewer" };
    page.fresh();
    await page.mount();
    expect(screen.getByText(/^No home entered\./)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Add your home" })).toBeNull();
  });

  it("saves an edit to a year from year-end history", async () => {
    const { db, schema } = await withoutHome();
    db.insert(schema.netWorthAnnual)
      .values({
        yearEndDate: "2015-12-31",
        portfolioTotal: "1000",
        cash: "0",
        houseValue: "0",
        otherAssets: "0",
        mortgageBalance: "0",
        otherLiabilities: "0",
        propertyTaxes: "2750",
        portfolioByTaxLocation: { retirement: {}, portfolio: {} },
      })
      .onConflictDoNothing()
      .run();
    page.fresh();
    await page.mount();
    fireEvent.click(screen.getByTitle("Unlock to edit"));
    // No house value is known, so none shows as $0.
    expect(screen.queryByRole("heading", { name: "Equity" })).toBeNull();
    fireEvent.click(screen.getByText("$2,750.00"));
    fireEvent.change(screen.getByLabelText("Tax Amount"), {
      target: { value: "2800" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("assets.upsertPropertyTax")).toEqual([
      expect.objectContaining({ year: 2015, replace: true, taxAmount: 2800 }),
    ]);
  });

  it("adds a first property tax year, and never sends an add as a replacement", async () => {
    const { db, schema } = await withoutHome();
    db.delete(schema.propertyTaxes).run();
    db.update(schema.netWorthAnnual).set({ propertyTaxes: null }).run();
    page.fresh();
    await page.mount();
    expect(screen.getByText("No property tax records yet.")).toBeTruthy();
    fireEvent.click(screen.getByTitle("Unlock to edit"));
    fireEvent.click(screen.getAllByRole("button", { name: "+ Add" })[0]!);
    fireEvent.change(screen.getByLabelText("Tax Amount"), {
      target: { value: "2900" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("assets.upsertPropertyTax")).toEqual([
      { year: 2026, assessedValue: null, taxAmount: 2900, note: null },
    ]);
  });
});
