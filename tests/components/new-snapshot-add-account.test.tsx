/** New Snapshot's "+ Add account": the first snapshot of a new install, an account Ledgr already
 *  tracks, and what a browser draft keeps. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { calendarDateOf } from "@/lib/utils/calendar-date";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin", permissions: [] as string[] },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));
import {
  mutationCalls,
  resetTrpcMock,
  setMutationResult,
  setQuery,
  type MockOutput,
} from "./trpc-mock";

const { NewSnapshotForm } =
  await import("@/components/portfolio/new-snapshot-form");

const CREATE = "netWorth.portfolioSnapshots.create";
const LATEST = "netWorth.portfolioSnapshots.getLatest";
const ACCOUNTS = "performance.performanceAccounts.list";
const DRAFT = `pf-snapshot-draft:${calendarDateOf(new Date())}`;

const tracked = {
  id: 11,
  institution: "Example Funds",
  accountType: "ira",
  subType: null,
  label: null,
  displayName: null,
  accountLabel: "Robin IRA (Example Funds)",
  ownerPersonId: 1,
  parentCategory: "Retirement",
  isActive: true,
};

const renderForm = (closing?: { year: number; date: string }) =>
  render(
    <NewSnapshotForm closing={closing} onClose={vi.fn()} onSaved={vi.fn()} />,
  );
const button = (name: string) => screen.getByRole("button", { name });
const fill = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** Types an account into the open fields and adds it to the list. */
function add(kind: string, institution: string, balance: string) {
  fireEvent.click(button("+ Add account"));
  fill(/^Balance on this date/, balance);
  fill(/^Kind of account/, kind);
  fill(/^Held at/, institution);
  fireEvent.click(button("Add to snapshot"));
}
const saved = () => {
  fireEvent.click(button("Save Snapshot"));
  return (mutationCalls(CREATE).at(-1) as { accounts: unknown[] }).accounts;
};

beforeEach(() => {
  cleanup();
  window.localStorage.clear();
  resetTrpcMock();
  user.current = { name: "Alex", role: "admin", permissions: [] };
  setQuery("netWorth.listSnapshotTotals", []);
  setQuery(LATEST, null);
  setQuery(ACCOUNTS, []);
  setQuery("people.list", [{ id: 1, name: "Robin" }]);
  setMutationResult(CREATE, {
    apiSyncResult: { pushed: false },
    apiPullResult: { pulled: 0 },
  });
});

describe("New Snapshot's + Add account", () => {
  it("saves a new install's first balances", () => {
    renderForm();
    expect(
      screen.getByText(
        "No accounts yet. Add each one with its balance on this date.",
      ),
    ).toBeVisible();
    expect(button("Save Snapshot")).toBeDisabled();
    add("401k:preTax", "Example Funds", "200000");
    add("401k:taxFree", "Example Funds", "50000");
    const part = {
      institution: "Example Funds",
      accountType: "401k",
      ownerPersonId: 1,
      performanceAccountId: null,
      newAccount: true,
    };
    expect(saved()).toMatchObject([
      { ...part, taxType: "preTax", amount: "200000" },
      { ...part, taxType: "taxFree", amount: "50000" },
    ]);
  });

  it("asks a brokerage account for its category, and can't save while the fields are open", () => {
    renderForm();
    add("ira:preTax", "Example Funds", "100");
    add("brokerage:afterTax", "Example Brokers", "40000");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choose a category, Retirement or Portfolio, to continue",
    );
    expect(button("Save Snapshot")).toBeDisabled();
    fill(/^Category/, "Portfolio");
    fireEvent.click(button("Add to snapshot"));
    expect(saved()).toMatchObject([
      { accountType: "ira" },
      { accountType: "brokerage", parentCategory: "Portfolio" },
    ]);
  });

  it("links an account Ledgr already tracks, once", () => {
    setQuery(ACCOUNTS, [tracked]);
    renderForm();
    add("ira:preTax", "example funds", "7000");
    add("ira:preTax", "Example Funds", "1");
    expect(screen.getByRole("alert")).toHaveTextContent(
      /already in the list\. Type its balance there/,
    );
    fireEvent.click(button("Cancel"));
    const accounts = saved();
    expect(accounts).toHaveLength(1);
    expect(accounts[0]).toMatchObject({ performanceAccountId: 11 });
    expect(accounts[0]).not.toHaveProperty("newAccount");
  });

  it("takes a new account once, in any letters", () => {
    renderForm();
    add("ira:preTax", "Example Funds", "7000");
    add("ira:preTax", "example funds", "7000");
    expect(screen.getByRole("alert")).toHaveTextContent(/already in the list/);
  });

  it("an account added by mistake can be removed", () => {
    renderForm();
    add("ira:preTax", "Example Funds", "7000");
    fireEvent.click(button("Remove"));
    expect(button("Save Snapshot")).toBeDisabled();
  });

  it("a draft keeps the account, and links it once Ledgr tracks it", async () => {
    renderForm();
    add("ira:preTax", "Example Funds", "7000");
    await waitFor(
      () =>
        expect(window.localStorage.getItem(DRAFT)).toContain("Example Funds"),
      { timeout: 3000 },
    );
    cleanup();
    // Saved meanwhile under another day: the draft's row is now that account's.
    setQuery(ACCOUNTS, [tracked]);
    setQuery(LATEST, {
      snapshot: { id: 7, snapshotDate: "2025-01-01" },
      accounts: [
        {
          institution: "Example Funds",
          accountType: "ira",
          subType: null,
          label: null,
          taxType: "preTax",
          ownerPersonId: 1,
          amount: "6000",
          performanceAccountId: 11,
        },
      ],
    } as MockOutput<typeof LATEST>);
    renderForm();
    fireEvent.click(await screen.findByRole("button", { name: "Resume" }));
    expect(saved()).toMatchObject([
      { performanceAccountId: 11, amount: "7000" },
    ]);
  });

  it("isn't offered while closing a year, nor without the Performance permission", () => {
    renderForm({ year: 2024, date: "2024-12-31" });
    expect(screen.queryByRole("button", { name: "+ Add account" })).toBeNull();
    cleanup();
    user.current = {
      name: "Alex",
      role: "viewer",
      permissions: ["portfolio"],
    };
    renderForm();
    expect(screen.queryByRole("button", { name: "+ Add account" })).toBeNull();
  });
});
