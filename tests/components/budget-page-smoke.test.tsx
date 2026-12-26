/**
 * Smoke test for the Budget page: the header, Profiles link and budget name show with no tabs, the
 * padlock opens editing, and a new category's first item sends budget.createItem.
 */
// The page mounted on a seeded baseline household, its queries answered by
// the router (tests/baseline/screen-mount.tsx); mutations are recorded by
// trpc-mock, not run.
import "../routers/setup-mocks";
import "../baseline/mocks";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { seededPage } from "../baseline/screen-mount";
import { mutationCalls } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/budget/budget-content")).BudgetContent,
);

const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin", permissions: [] as string[] },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

beforeEach(() => {
  localStorage.clear();
  user.current = { name: "Alex", role: "admin", permissions: [] };
});

const unlock = () =>
  fireEvent.click(
    screen.getByRole("button", {
      name: "Unlock profile editing on every page",
    }),
  );

describe("Budget page", () => {
  it("shows the header, the profile link and the budget, with no tabs", async () => {
    await page.mount();
    expect(screen.getByRole("heading", { name: "Budget" })).toBeTruthy();
    expect(
      screen
        .getByRole("link", {
          name: "Salary, Contribution, Savings and Retirement profiles",
        })
        .getAttribute("href"),
    ).toBe("/profiles");
    expect(screen.getAllByText("Household budget").length).toBeGreaterThan(0);
    expect(screen.queryByRole("tab", { name: "Salary" })).toBeNull();
  });

  it("opens editing with the padlock, and adds a category", async () => {
    await page.mount();
    expect(screen.queryByRole("button", { name: "+ New Category" })).toBeNull();
    unlock();
    expect(localStorage.getItem("ledgr:budget:locked")).toBe("false");
    fireEvent.click(screen.getByRole("button", { name: "+ New Category" }));
    fireEvent.change(screen.getByLabelText("New category name"), {
      target: { value: "Pets" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    fireEvent.change(screen.getByLabelText("New item name"), {
      target: { value: "Vet" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(mutationCalls("budget.createItem")).toEqual([
      expect.objectContaining({
        category: "Pets",
        subcategory: "Vet",
        isEssential: true,
      }),
    ]);
  });

  it.each([
    [["budget"], false],
    [["budget", "savings"], true],
  ])(
    "offers the sinking-fund conversion only with Savings (%j)",
    async (permissions, shown) => {
      user.current = { name: "Sam", role: "viewer", permissions };
      await page.mount();
      unlock();
      const offers = screen.queryAllByTitle("Convert to sinking fund");
      expect(offers.length > 0).toBe(shown);
    },
  );
});
