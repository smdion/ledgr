/**
 * Smoke test for the Contributions page: its cards show in order, the period toggle changes their
 * figures, and an admin's prior-year amount sends contribution.accounts.setPriorYearAmount.
 */
// The page mounted on a seeded baseline household, its queries answered by
// the router (tests/baseline/screen-mount.tsx); mutations are recorded by
// trpc-mock, not run.
import "../routers/setup-mocks";
import "../baseline/mocks";
import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import {
  MATCH_TRUE_UP_NOT_COVERED,
  ROTH_CATCHUP_NOT_COVERED,
  TOTAL_LIMIT_NOT_COVERED,
} from "@/lib/config/plan-exclusions";
import { ROOM_COUNTS_MONEY_IN } from "@/lib/config/display-labels/view-notes";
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
    (await import("@/app/(dashboard)/contributions/contributions-content"))
      .ContributionsContent,
);

const card = (title: string | RegExp) =>
  screen.getByRole("heading", { level: 3, name: title }).closest(".rounded-lg")!
    .textContent;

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
    expect(card("Employer Match")).toContain(MATCH_TRUE_UP_NOT_COVERED);
    expect(
      screen.getByText(
        `${ROOM_COUNTS_MONEY_IN} ${ROTH_CATCHUP_NOT_COVERED} ${TOTAL_LIMIT_NOT_COVERED}`,
      ),
    ).toBeTruthy();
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
    const owner = amount
      .closest(".rounded-lg")!
      .querySelector("h3")!
      .textContent!.split(" — ")[0]!;
    expect(amount.getAttribute("aria-label")).toMatch(
      new RegExp(`^${owner} \\S`),
    );
    fireEvent.change(amount, { target: { value: "250" } });
    fireEvent.blur(amount);
    expect(mutationCalls("contribution.accounts.setPriorYearAmount")).toEqual([
      { id: expect.any(Number), priorYearContribAmount: "250" },
    ]);
  });

  it("saves the after-tax money in at an employer: an amount, never $0 for a field left empty", async () => {
    await page.mount();
    const [amount] = screen.getAllByRole("spinbutton", {
      name: /^After-tax money in at /,
    });
    expect(amount!.getAttribute("placeholder")).toBe("Not entered");
    fireEvent.blur(amount!);
    expect(mutationCalls("jobs.setAfterTaxContribution")).toEqual([]);
    fireEvent.change(amount!, { target: { value: "0" } });
    fireEvent.blur(amount!);
    expect(mutationCalls("jobs.setAfterTaxContribution")).toEqual([
      { id: expect.any(Number), amount: "0" },
    ]);
  });

  it("names a prior-year field by owner and account, and by parent when the owner has the type twice", async () => {
    const { priorYearFieldName } =
      await import("@/app/(dashboard)/contributions/prior-year-row");
    const ira = (groupKey: string, parentCategory: string) => ({
      groupKey,
      accountType: "IRA",
      parentCategory,
    });
    const retirement = ira("r", "Retirement");
    const portfolio = ira("p", "Portfolio");
    const hsa = {
      groupKey: "h",
      accountType: "HSA",
      parentCategory: "Retirement",
    };
    expect(priorYearFieldName("Riley", retirement, [retirement, hsa])).toBe(
      "Riley IRA prior-year amount",
    );
    const both = [retirement, portfolio];
    expect(priorYearFieldName("Riley", retirement, both)).toBe(
      "Riley IRA (Retirement) prior-year amount",
    );
    expect(priorYearFieldName("Riley", portfolio, both)).toBe(
      "Riley IRA (Portfolio) prior-year amount",
    );
  });

  it("shows a prior-year amount without a field to anyone else", async () => {
    await page.mount({ role: "viewer" });
    expect(screen.getByText("Prior year (2025)")).toBeTruthy();
    expect(screen.getAllByText("Not entered").length).toBeGreaterThan(0);
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });
});
