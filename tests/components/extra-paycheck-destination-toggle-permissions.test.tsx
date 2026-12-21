/**
 * The Savings/Budget toggle on Paycheck and Salary Profiles calls
 * `setEnabled`, a savingsProcedure. It is enabled only for someone `savings`
 * lets through, whatever the page's own read-only state says (RULES §
 * Permission & Security Gates rule 1).
 *
 * Invented household: Alex routes the extra paychecks to one savings goal.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { UserProvider } from "@/lib/context/user-context";
import type { Permission } from "@/lib/config/permissions";
import type { ExtraPaycheckRoutingData } from "@/lib/db/schema-pg";
import { mutationCalls, resetTrpcMock } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { ExtraPaycheckDestinationToggle } from "@/components/savings/extra-paycheck-rules-editor";

type Person = {
  name: string;
  role: "admin" | "viewer";
  permissions: Permission[];
};

const admin: Person = { name: "Alex", role: "admin", permissions: [] };
const savingsHolder: Person = {
  name: "Sam",
  role: "viewer",
  permissions: ["savings"],
};
const viewer: Person = { name: "Sam", role: "viewer", permissions: ["budget"] };
// The user a demo-only server signs everyone in as (dashboard layout).
const demo: Person = { name: "Demo User", role: "viewer", permissions: [] };

const routing: ExtraPaycheckRoutingData = {
  rules: [{ from: "2026-01", to: null, splits: [{ goalId: 31, pct: 100 }] }],
};

beforeEach(() => {
  resetTrpcMock();
});

const renderAs = (user: Person, disabled = false) =>
  render(
    <UserProvider user={user}>
      <ExtraPaycheckDestinationToggle
        jobId={10}
        routing={routing}
        disabled={disabled}
      />
    </UserProvider>,
  );

const people = [
  ["an admin", admin, true],
  ["a `savings` holder", savingsHolder, true],
  ["a viewer without `savings`", viewer, false],
  ["a demo", demo, false],
] as const;

describe("extra-paycheck Savings/Budget toggle by permission", () => {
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

  it("a `savings` holder is still locked out when the page is read-only", () => {
    renderAs(savingsHolder, true);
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
