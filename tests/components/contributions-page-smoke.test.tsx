/**
 * Smoke test for the Contributions page: its cards show in order, the period toggle changes their
 * figures, and an admin's prior-year amount sends contribution.accounts.setPriorYearAmount.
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

const state = vi.hoisted(() => ({
  user: { name: "Alex", role: "admin", permissions: [] as string[] },
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => state.user,
}));

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/contributions/contributions-content"))
      .ContributionsContent,
);

const card = (title: string | RegExp) =>
  screen.getByRole("heading", { level: 3, name: title }).closest(".rounded-lg")!
    .textContent;

beforeEach(() => {
  state.user = { name: "Alex", role: "admin", permissions: [] };
});

describe("Contributions page", () => {
  it("shows the match, each person, the joint accounts and the comparison, in order", async () => {
    await page.mount();
    expect(screen.getByRole("heading", { name: "Contributions" })).toBeTruthy();
    expect(
      screen
        .getAllByRole("heading", { level: 3 })
        .map((h) => h.textContent)
        .slice(-5),
    ).toEqual([
      "Employer Match",
      "Jordan — $200,000.00/yr",
      "Riley — $70,000.00/yr",
      "Joint — $12,000.00/yr",
      "Profile Comparison",
    ]);
    expect(card("Employer Match")).toContain("$10,100.00");
    expect(card(/^Joint/)).toContain("Joint Brokerage");
    expect(card("Profile Comparison")).toContain("$40,000.00");
  });

  it("shows every card in the chosen period", async () => {
    await page.mount();
    fireEvent.click(screen.getByText("Monthly"));
    expect(card(/^Joint/)).toContain("$1,000.00");
    expect(card("Employer Match")).toContain("$841.67/mo");
    expect(card("Profile Comparison")).toContain("$3,333.33");
  });

  it("saves a prior-year amount when an admin leaves the field", async () => {
    await page.mount();
    const amount = screen.getByRole("spinbutton", {
      name: /prior-year amount$/,
    });
    fireEvent.change(amount, { target: { value: "250" } });
    fireEvent.blur(amount);
    expect(mutationCalls("contribution.accounts.setPriorYearAmount")).toEqual([
      { id: expect.any(Number), priorYearContribAmount: "250" },
    ]);
  });

  it("shows a prior-year amount without a field to anyone else", async () => {
    state.user = { name: "Alex", role: "viewer", permissions: [] };
    await page.mount();
    expect(screen.getByText("Prior year (2025)")).toBeTruthy();
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });
});
