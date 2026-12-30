/**
 * The extra-paycheck rules editor writes only when someone asks it to, and
 * only for an admin. Opening it never writes, even when the routing has no
 * stored base pay: "Apply growth rates" or a rule's save stores that.
 *
 * Invented household: Alex is paid biweekly and routes the extra paychecks
 * to one savings goal.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp, type AppUser } from "../helpers/render-with-app";
import type { ExtraPaycheckRoutingData } from "@/lib/db/schema-pg";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { ExtraPaycheckRulesEditor } from "@/components/savings/extra-paycheck-rules-editor";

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

const renderAs = (user: AppUser) =>
  renderWithApp(
    <ExtraPaycheckRulesEditor goals={goals} monthDates={monthDates} />,
    user,
  );

const ACTIONS = ["+ Add rule", "Apply growth rates", "Savings", "Budget"];
const ROUTING_WRITES = [
  "savings.extraPaycheckRouting.save",
  "savings.extraPaycheckRouting.saveGrowth",
  "savings.extraPaycheckRouting.saveOverride",
  "savings.extraPaycheckRouting.setEnabled",
] as const;

const people = [
  ["an admin", { role: "admin" }, true],
  ["a viewer", { role: "viewer" }, false],
] as const;

describe("extra-paycheck rules editor by role", () => {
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
