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
  vi.fn<(question: string, changes: string[]) => Promise<boolean>>(),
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
