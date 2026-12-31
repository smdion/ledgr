/**
 * The Savings/Budget toggle on Paycheck and Salary Profiles is enabled only
 * for an admin, whatever the page's own read-only state says (RULES §
 * Security 1).
 *
 * Invented household: Alex routes the extra paychecks to one savings goal.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp, type AppUser } from "../helpers/render-with-app";
import type { ExtraPaycheckRoutingData } from "@/lib/db/schema-pg";
import { mutationCalls, resetTrpcMock } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { ExtraPaycheckDestinationToggle } from "@/components/savings/extra-paycheck-rules-editor";

const admin: AppUser = { role: "admin" };
const viewer: AppUser = { role: "viewer" };

const routing: ExtraPaycheckRoutingData = {
  rules: [{ from: "2026-01", to: null, splits: [{ goalId: 31, pct: 100 }] }],
};

beforeEach(() => {
  resetTrpcMock();
});

const renderAs = (user: AppUser, disabled = false) =>
  renderWithApp(
    <ExtraPaycheckDestinationToggle
      jobId={10}
      routing={routing}
      disabled={disabled}
    />,
    user,
  );

const people = [
  ["an admin", admin, true],
  ["a viewer", viewer, false],
] as const;

describe("extra-paycheck Savings/Budget toggle by role", () => {
  for (const [who, user, canEdit] of people) {
    it(`${who} ${canEdit ? "can" : "cannot"} switch it`, () => {
      renderAs(user);
      for (const name of ["Savings", "Budget"]) {
        const control = screen.getByRole("radio", { name });
        if (canEdit) expect(control, name).toBeEnabled();
        else expect(control, name).toBeDisabled();
      }
    });
  }

  it("an admin is still locked out when the page is read-only", () => {
    renderAs(admin, true);
    expect(screen.getByRole("radio", { name: "Budget" })).toBeDisabled();
  });

  it("a viewer's click writes nothing", () => {
    renderAs(viewer);
    screen.getByRole("radio", { name: "Budget" }).click();
    expect(mutationCalls("savings.extraPaycheckRouting.setEnabled")).toEqual(
      [],
    );
  });
});
