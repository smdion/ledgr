/**
 * Smoke test for the Savings page (v0.10.4 commit 5a): the summary and the
 * household's funds render, and the Manage tab's new-fund form sends
 * savings.savingsGoals.create.
 */
// The page mounted on a seeded baseline household, its queries answered by
// the router (tests/baseline/screen-mount.tsx); mutations are recorded by
// trpc-mock, not run.
import "../routers/setup-mocks";
import "../baseline/mocks";
import { describe, it, expect, vi } from "vitest";
import { act, fireEvent, screen } from "@testing-library/react";
import { seededPage } from "../baseline/screen-mount";
import { mutationCalls } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const confirmWithDiff = vi.hoisted(() =>
  vi.fn<
    (question: string, changes: string[], label?: string) => Promise<boolean>
  >(),
);
vi.mock("@/components/ui/confirm-dialog", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/ui/confirm-dialog")>()),
  confirmWithDiff,
}));

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/savings/savings-content")).SavingsContent,
);

describe("Savings page", () => {
  it("shows the summary and the household's funds", async () => {
    await page.mount();
    expect(screen.getByRole("heading", { name: "Savings" })).toBeTruthy();
    expect(screen.getAllByText("Emergency fund").length).toBeGreaterThan(0);
    expect(screen.getAllByText("New roof").length).toBeGreaterThan(0);
  });

  it("switches the Goals tab between its table and chart, and between its edit tabs", async () => {
    await page.mount();
    const view = (name: string) => screen.getByRole("button", { name });
    expect(view("Table").className).toContain("bg-surface-elevated");
    fireEvent.click(view("Chart"));
    expect(view("Chart").className).toContain("bg-surface-elevated");

    fireEvent.click(screen.getByRole("tab", { name: "Paychecks & Growth" }));
    expect(screen.getByRole("heading", { name: "Pool Growth" })).toBeTruthy();

    // The chosen view and edit tab are kept while Manage is open.
    fireEvent.click(screen.getByRole("tab", { name: "Manage" }));
    expect(screen.queryByRole("heading", { name: "Pool Growth" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Goals" }));
    expect(screen.getByRole("heading", { name: "Pool Growth" })).toBeTruthy();
    expect(view("Chart").className).toContain("bg-surface-elevated");
  });

  it("pulls in new pay for the percentage-based funds", async () => {
    const { db } = page.household();
    const { savingsGoalProfileAllocations } =
      await import("@/lib/db/schema-sqlite");
    const setPercent = (allocationPercent: string | null) => {
      db.update(savingsGoalProfileAllocations).set({ allocationPercent }).run();
      page.fresh();
    };
    setPercent("10");
    await page.mount();
    expect(
      screen.getByRole("button", { name: "Update % (dollar unchanged)" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Pull In New Pay →" }));
    expect(await screen.findByText("Pull in new pay")).toBeTruthy();
    setPercent(null);
  });

  it("creates a fund from the form", async () => {
    await page.mount();
    fireEvent.click(screen.getByRole("tab", { name: "Manage" }));
    fireEvent.click(screen.getByRole("button", { name: "+ New Fund" }));
    fireEvent.change(screen.getByPlaceholderText("e.g. Vacation, New Car"), {
      target: { value: "Vacation" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(mutationCalls("savings.savingsGoals.create")).toEqual([
      expect.objectContaining({
        name: "Vacation",
        parentGoalId: null,
        targetMode: "fixed",
        isActive: true,
      }),
    ]);
  });

  it("sets another fund as the emergency fund, once what changes is agreed to", async () => {
    await page.mount();
    fireEvent.click(screen.getByRole("tab", { name: "Manage" }));
    const open = () => fireEvent.click(screen.getByTitle("Actions"));
    const set = () =>
      act(async () => {
        fireEvent.click(
          screen.getByRole("button", { name: "Set as Emergency Fund" }),
        );
      });

    confirmWithDiff.mockResolvedValueOnce(false);
    open();
    await set();
    expect(mutationCalls("savings.savingsGoals.setEmergencyFund")).toEqual([]);

    confirmWithDiff.mockResolvedValueOnce(true);
    open();
    await set();
    const [question, changes] = confirmWithDiff.mock.calls[1]!;
    expect(question).toBe('Set "New roof" as your emergency fund?');
    expect(changes).toContain(
      '"Emergency fund" is your emergency fund now. It becomes an ordinary fund, with its own target of $40,000.00.',
    );
    expect(mutationCalls("savings.savingsGoals.setEmergencyFund")).toEqual([
      { id: expect.any(Number) },
    ]);
  });

  it("makes the emergency fund an ordinary fund, once what changes is agreed to", async () => {
    await page.mount();
    fireEvent.click(screen.getByRole("tab", { name: "Manage" }));
    const press = () =>
      act(async () => {
        fireEvent.click(
          screen.getByRole("button", { name: "Make this an ordinary fund" }),
        );
      });
    const cleared = () =>
      mutationCalls("savings.savingsGoals.clearEmergencyFund");

    confirmWithDiff.mockResolvedValueOnce(false);
    await press();
    expect(confirmWithDiff).toHaveBeenLastCalledWith(
      'Make "Emergency fund" an ordinary fund?',
      expect.arrayContaining([
        '"Emergency fund" goes back to Fund Details, with its own target of $40,000.00.',
      ]),
      "Make this an ordinary fund",
    );
    expect(cleared()).toEqual([]);

    confirmWithDiff.mockResolvedValueOnce(true);
    await press();
    expect(cleared()).toEqual([{ id: expect.any(Number) }]);
  });

  it("an inline edit sends no emergency fund mark", async () => {
    await page.mount();
    fireEvent.click(screen.getByRole("tab", { name: "Manage" }));
    fireEvent.change(screen.getByLabelText("Target months"), {
      target: { value: "9" },
    });
    const [sent] = mutationCalls("savings.savingsGoals.update");
    expect(sent).toMatchObject({ targetMonths: 9 });
    expect(sent).not.toHaveProperty("isEmergencyFund");
  });
});
