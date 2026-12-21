/**
 * The extra-paycheck rules editor writes only when someone asks it to, and
 * only for someone `savings` lets through (every routing write is a
 * savingsProcedure). Opening it never writes, even when the routing has no
 * stored base pay: "Apply growth rates" or a rule's save stores that.
 *
 * Invented household: Alex is paid biweekly and routes the extra paychecks
 * to one savings goal.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { UserProvider } from "@/lib/context/user-context";
import type { Permission } from "@/lib/config/permissions";
import type { ExtraPaycheckRoutingData } from "@/lib/db/schema-pg";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { ExtraPaycheckRulesEditor } from "@/components/savings/extra-paycheck-rules-editor";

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

const goals = [{ id: 31, name: "Emergency Fund" }];

/** Rules saved with no base pay: what an older Ledgr stored. */
const noBaseRouting: ExtraPaycheckRoutingData = {
  rules: [{ from: "2026-01", to: null, splits: [{ goalId: 31, pct: 100 }] }],
};

const monthDates = Array.from({ length: 24 }, (_, i) => new Date(2026, i, 1));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 10, 7));
  resetTrpcMock();
  setQuery("savings.extraPaycheckRouting.list", [
    {
      id: 10,
      personId: 1,
      personName: "Alex",
      employerName: "Northwind Clinic",
      payPeriod: "biweekly",
      anchorPayDate: "2026-01-09",
      extraPaycheckRouting: noBaseRouting,
      netPay: { perCheck: 2500, missing: null },
    },
  ]);
});

afterEach(() => {
  vi.useRealTimers();
});

const renderAs = (user: Person) =>
  render(
    <UserProvider user={user}>
      <ExtraPaycheckRulesEditor goals={goals} monthDates={monthDates} />
    </UserProvider>,
  );

const ACTIONS = ["+ Add rule", "Apply growth rates", "Savings", "Budget"];
const ROUTING_WRITES = [
  "savings.extraPaycheckRouting.save",
  "savings.extraPaycheckRouting.saveGrowth",
  "savings.extraPaycheckRouting.saveOverride",
  "savings.extraPaycheckRouting.setEnabled",
] as const;

const people = [
  ["an admin", admin, true],
  ["a `savings` holder", savingsHolder, true],
  ["a viewer without `savings`", viewer, false],
  ["a demo", demo, false],
] as const;

describe("extra-paycheck rules editor by permission", () => {
  for (const [who, user, canEdit] of people) {
    it(`opening it writes nothing for ${who}`, () => {
      renderAs(user);
      for (const path of ROUTING_WRITES)
        expect(mutationCalls(path)).toEqual([]);
    });

    it(`${who} ${canEdit ? "can" : "cannot"} use its actions`, () => {
      renderAs(user);
      expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
      for (const name of ACTIONS) {
        const control = screen.getByRole("button", { name });
        if (canEdit) expect(control, name).toBeEnabled();
        else expect(control, name).toBeDisabled();
      }
    });
  }
});
