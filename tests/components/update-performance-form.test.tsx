import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { UpdatePerformanceForm } from "@/components/performance/update-performance-form";
import type { AccountRow } from "@/components/performance/types";

// Smoke + behavior test for UpdatePerformanceForm.
//
// `getComputedGainLoss` (a closure inside this component wrapping the pure
// `computeGainLoss` helper) determines the value submitted to
// `batchUpdateAccounts` — it is exercised indirectly here through render +
// interaction rather than in isolation, since it isn't exported and closes
// over component state (endingBalanceSource, getEndingBalance).
//
// Expected gain/loss math (computeGainLoss = ending - beginning - totalContrib
// + distributions - rollovers + fees):
//   Account 1 (Fidelity, snapshot match @ 115000):
//     115000 - 100000 - 12000 + 0 - 0 + 50 = 3050
//   Account 2 (Vanguard, no snapshot match, manual endingBalance 50000):
//     50000 - 45000 - 6000 + 500 - 0 + 0 = -500

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => null,
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
import {
  mutationCalls,
  queryCalls,
  resetTrpcMock,
  setQuery,
  setQueryState,
} from "./trpc-mock";

const BATCH = "performance.batchUpdateAccounts";

const accountRows: AccountRow[] = [
  {
    id: 1,
    institution: "Fidelity",
    accountLabel: "401(k)",
    label: null,
    ownerName: null,
    ownerPersonId: 1,
    partsOwner: null,
    beginningBalance: 100000,
    totalContributions: 12000,
    yearlyGainLoss: 2900,
    endingBalance: 105000,
    annualReturnPct: 0.03,
    employerContributions: 2000,
    fees: 50,
    distributions: 0,
    rollovers: 0,
    parentCategory: "Retirement",
    accountType: "401k",
    subType: null,
    isActive: true,
    contributionBasis: null,
    conversionBasis: null,
    performanceAccountId: 101,
    displayOrder: 0,
    year: 2026,
  },
  {
    id: 2,
    institution: "Vanguard",
    accountLabel: "Taxable Brokerage",
    label: null,
    ownerName: null,
    ownerPersonId: 1,
    partsOwner: null,
    beginningBalance: 45000,
    totalContributions: 6000,
    yearlyGainLoss: -400,
    endingBalance: 50000,
    annualReturnPct: -0.01,
    employerContributions: 1000,
    fees: 0,
    distributions: 500,
    rollovers: 0,
    parentCategory: "Portfolio",
    accountType: "brokerage",
    subType: null,
    isActive: true,
    contributionBasis: null,
    conversionBasis: null,
    performanceAccountId: 102,
    displayOrder: 0,
    year: 2026,
  },
];

describe("UpdatePerformanceForm", () => {
  beforeEach(() => {
    resetTrpcMock();
    setQuery("netWorth.portfolioSnapshots.getLatest", {
      snapshot: { snapshotDate: "2026-01-01" },
      accounts: [{ performanceAccountId: 101, amount: "115000" }],
    });
  });

  /** What a fill suggests for each row: $1,000 more from account 1's feed since Mar 31. */
  const suggestionsAre = () =>
    setQuery("investments.listPerformanceSuggestions", {
      year: 2026,
      accounts: [
        {
          accountPerformanceId: 1,
          feed: "linked",
          since: "2026-03-31",
          filledThrough: "2026-03-31",
          missingBefore: null,
          counted: { 41: "contribution", 42: "fee" },
          added: {
            contributions: 1000,
            distributions: 0,
            rollovers: 0,
            fees: 10,
            unmatchedTransfers: 0,
            estimated: true,
          },
          uncertainCount: 0,
          suggested: {
            employeeContrib: 10800,
            employerContributions: 2200,
            distributions: 0,
            rollovers: 0,
            fees: 60,
            endingBalance: null,
          },
        },
        {
          accountPerformanceId: 2,
          feed: "none",
          missingBefore: null,
          counted: {},
          added: {},
          uncertainCount: 0,
          suggested: {},
        },
      ],
    });

  it("sends no day for a filled row typed over since: its figures run through today", () => {
    suggestionsAre();
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Fill from SimpleFIN" }),
    );
    // Fidelity's row comes first; after Beginning comes You added.
    fireEvent.change(screen.getAllByRole("spinbutton")[1]!, {
      target: { value: "11000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));
    const input = mutationCalls(BATCH)[0] as { simplefinFill?: unknown };
    expect(input.simplefinFill).toEqual({
      year: 2026,
      counted: { 41: "contribution", 42: "fee" },
      filled: {},
    });
  });

  it("fills from SimpleFIN and saves what the fill counted", () => {
    suggestionsAre();
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Fill from SimpleFIN" }),
    );
    expect(
      screen.getByText(/split estimated from your paycheck setup/),
    ).toBeInTheDocument();
    expect(screen.getByText(/No SimpleFIN feed/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));
    const input = mutationCalls(BATCH)[0] as {
      accounts: {
        id: number;
        totalContributions: string;
        fees: string;
        endingBalance: string;
        yearlyGainLoss: string;
      }[];
      simplefinFill?: unknown;
    };
    expect(input.simplefinFill).toEqual({
      year: 2026,
      counted: { 41: "contribution", 42: "fee" },
      filled: { 1: "2026-03-31" },
    });
    const acct1 = input.accounts.find((a) => a.id === 1)!;
    expect(acct1).toMatchObject({
      totalContributions: "13000.00",
      fees: "60.00",
      // No full SimpleFIN balance: the snapshot's stays.
      endingBalance: "115000.00",
    });
    // 115000 - 100000 - 13000 + 0 - 0 + 60
    expect(acct1.yearlyGainLoss).toBe("2060.00");
    // The split was estimated from the paycheck setup: marked to confirm.
    expect(acct1).toMatchObject({
      estimatedFields: ["employeeContrib", "employerContributions"],
    });
    expect(input.accounts.find((a) => a.id === 2)).toMatchObject({
      estimatedFields: [],
    });
    // An account without a feed keeps its figures.
    expect(input.accounts.find((a) => a.id === 2)!.endingBalance).toBe(
      "50000.00",
    );
  });

  it("keeps a figure already edited in the form when filling", () => {
    setQuery("investments.listPerformanceSuggestions", {
      year: 2026,
      accounts: [
        {
          accountPerformanceId: 1,
          feed: "linked",
          since: "2026-03-31",
          filledThrough: "2026-03-31",
          missingBefore: null,
          counted: {},
          added: {
            contributions: 1000,
            distributions: 0,
            rollovers: 0,
            fees: 0,
            unmatchedTransfers: 0,
            estimated: false,
          },
          uncertainCount: 0,
          suggested: {
            employeeContrib: 11000,
            employerContributions: 2000,
            distributions: 0,
            rollovers: 0,
            fees: 50,
            endingBalance: null,
          },
        },
      ],
    });
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    // Fidelity's row comes first; after Beginning comes You added.
    fireEvent.change(screen.getAllByRole("spinbutton")[1]!, {
      target: { value: "10500" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Fill from SimpleFIN" }),
    );
    expect(
      screen.getByText(/Kept the figures you'd already edited/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));
    const { accounts } = mutationCalls(BATCH)[0] as {
      accounts: { id: number; totalContributions: string }[];
    };
    expect(accounts.find((a) => a.id === 1)!.totalContributions).toBe(
      "12500.00",
    );
  });

  const endingSaved = () => {
    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));
    const { accounts } = mutationCalls(BATCH)[0] as {
      accounts: { id: number; endingBalance: string }[];
    };
    return accounts.find((a) => a.id === 1)!.endingBalance;
  };

  /** Mounts the form on the cached snapshot while it is fetched again. Call
   *  the result with account 1's fresh answer to end the fetch. */
  const refetching = () => {
    const latest = "netWorth.portfolioSnapshots.getLatest";
    const form = () => (
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />
    );
    setQueryState(latest, { isFetching: true });
    const { rerender } = render(form());
    return (snapshotDate: string, amount: string) => {
      setQuery(latest, {
        snapshot: { snapshotDate },
        accounts: [{ performanceAccountId: 101, amount }],
      });
      setQueryState(latest, { isFetching: false });
      rerender(form());
    };
  };

  it("takes ending balances from the year's own last snapshot", () => {
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(queryCalls("netWorth.portfolioSnapshots.getLatest")).toContainEqual({
      onOrBefore: "2026-12-31",
    });
    expect(screen.getByLabelText(/From 2026's last snapshot/)).toBeChecked();
    expect(endingSaved()).toBe("115000.00");
  });

  it("waits for a refetch, so a snapshot just saved elsewhere is the one it fills in", () => {
    const refetched = refetching();
    expect(screen.queryByRole("button", { name: "Save Update" })).toBeNull();
    refetched("2026-12-31", "118000");
    expect(endingSaved()).toBe("118000.00");
  });

  it("drops a deleted snapshot's balances once the refetch finds none from this year", () => {
    refetching()("2025-12-31", "99000");
    expect(endingSaved()).toBe("105000.00");
  });

  it("doesn't take an earlier year's snapshot as this year's ending", () => {
    setQuery("netWorth.portfolioSnapshots.getLatest", {
      snapshot: { snapshotDate: "2025-12-31" },
      accounts: [{ performanceAccountId: 101, amount: "99000" }],
    });
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.getAllByText("(no snapshot)")).toHaveLength(2);
    expect(screen.queryByText("(2025-12-31)")).toBeNull();
    expect(endingSaved()).toBe("105000.00");
  });

  it("once the year is over, a SimpleFIN fill keeps the ending balance and says why", () => {
    setQuery("investments.listPerformanceSuggestions", {
      year: 2026,
      accounts: [
        {
          accountPerformanceId: 1,
          feed: "linked",
          since: "2026-03-31",
          filledThrough: "2026-03-31",
          missingBefore: null,
          counted: {},
          added: { contributions: 0, estimated: false },
          uncertainCount: 0,
          balanceTooLate: true,
          suggested: {
            employeeContrib: 10000,
            employerContributions: 2000,
            distributions: 0,
            rollovers: 0,
            fees: 50,
            endingBalance: null,
          },
        },
      ],
    });
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Fill from SimpleFIN" }),
    );
    expect(
      screen.getByText(
        /Ending balance: SimpleFIN's latest balance is from after December 31, so this one was kept\./,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/not every part of this account/)).toBeNull();
    expect(endingSaved()).toBe("115000.00");
  });

  it("asks for the employer's part only while a plan with a match has $0 of it", () => {
    setQuery("investments.listPerformanceSuggestions", {
      year: 2026,
      accounts: [
        { accountPerformanceId: 1, planHasMatch: true },
        { accountPerformanceId: 2, planHasMatch: false },
      ],
    });
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows.map((r) => ({
          ...r,
          employerContributions: 0,
        }))}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    const line =
      "Your plan has a match for this account. If part of the total came from your employer, type it here and take it off You added.";
    // Fidelity's plan has one; Vanguard's has none.
    expect(screen.getAllByText(line)).toHaveLength(1);
    // Each account's fields: Beginning, You added, Employer added.
    const employer = screen.getAllByRole("spinbutton")[2]!;
    expect(employer).toHaveAccessibleDescription(line);
    fireEvent.change(employer, { target: { value: "2000" } });
    expect(screen.queryByText(line)).toBeNull();
    fireEvent.change(employer, { target: { value: "" } });
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save Update" })).toBeEnabled();
  });

  it("renders without crashing and shows both account rows", () => {
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.getByText("401(k)")).toBeInTheDocument();
    expect(screen.getByText("Taxable Brokerage")).toBeInTheDocument();
    expect(screen.getByText("Fidelity")).toBeInTheDocument();
    expect(screen.getByText("Vanguard")).toBeInTheDocument();
  });

  it("each row's Beginning label reaches its own field", () => {
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    const labels = screen
      .getAllByText("Beginning")
      .map((el) => el.closest("label"))
      .filter((label) => label !== null);
    expect(labels).toHaveLength(2);
    expect(labels[0]!.control).not.toBe(labels[1]!.control);
    for (const label of labels) {
      const onClick = vi.fn();
      label.control!.addEventListener("click", onClick);
      fireEvent.click(label);
      expect(onClick).toHaveBeenCalledTimes(1);
    }
  });

  it("computes gain/loss from snapshot ending balance when a snapshot match exists", () => {
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    // Account 1 has a snapshot match (115000) -> gain/loss = 3050.
    expect(screen.getByText("$3,050.00")).toBeInTheDocument();
  });

  it("falls back to the row's manual ending balance when there is no snapshot match", () => {
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    // Account 2 has no snapshot match -> falls back to endingBalance (50000)
    // -> gain/loss = -500. Also flagged "(no snapshot)".
    expect(screen.getByText("-$500.00")).toBeInTheDocument();
    expect(screen.getByText("(no snapshot)")).toBeInTheDocument();
  });

  it("recomputes gain/loss for the snapshot-backed account when switching to Manual Entry", () => {
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    // Baseline: snapshot-sourced gain/loss for account 1.
    expect(screen.getByText("$3,050.00")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText("Manual Entry"));

    // Manual mode uses row.endingBalance (105000) for account 1 instead of
    // the snapshot (115000): 105000 - 100000 - 12000 + 0 - 0 + 50 = -6950.
    expect(screen.getByText("-$6,950.00")).toBeInTheDocument();
    expect(screen.queryByText("$3,050.00")).toBeNull();
  });

  it("submits computed (non-override) gain/loss values through batchUpdateAccounts on save", () => {
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));

    expect(mutationCalls(BATCH)).toHaveLength(1);
    const { accounts } = mutationCalls(BATCH)[0] as {
      accounts: { id: number; yearlyGainLoss: string; endingBalance: string }[];
    };
    expect(accounts).toHaveLength(2);

    const acct1 = accounts.find((a) => a.id === 1)!;
    expect(acct1.endingBalance).toBe("115000.00");
    expect(acct1.yearlyGainLoss).toBe("3050.00");

    const acct2 = accounts.find((a) => a.id === 2)!;
    expect(acct2.endingBalance).toBe("50000.00");
    expect(acct2.yearlyGainLoss).toBe("-500.00");
  });

  it("keeps a gain whose difference was accepted, though the ending moved since, and says what another was", () => {
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows.map((r) => ({
          ...r,
          yearlyGainLoss: 1234.56,
          checks: [
            {
              kind: "unbalanced",
              amount: 10,
              gain: 1234.56,
              endingOn: null,
              accepted: false,
            },
          ],
          acceptedChecks:
            r.id === 1
              ? {
                  unbalanced: {
                    amount: 25,
                    note: "The provider's gain",
                    on: "2026-01-31",
                  },
                }
              : {},
        }))}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.getAllByText("was $1,234.56")).toHaveLength(
      accountRows.length - 1,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));
    const { accounts } = mutationCalls(BATCH)[0] as {
      accounts: { id: number; yearlyGainLoss: string }[];
    };
    const gainOf = (id: number) =>
      accounts.find((a) => a.id === id)!.yearlyGainLoss;
    expect(gainOf(1)).toBe("1234.56");
    expect(gainOf(2)).not.toBe("1234.56");
  });

  it("a year that doesn't start where the last ended: one click starts it there, and the gain follows", () => {
    const rows: AccountRow[] = accountRows.map((r) =>
      r.id === 1
        ? {
            ...r,
            checks: [
              {
                kind: "chain",
                amount: 75,
                previousYear: 2025,
                previousEnding: 99925,
                accepted: false,
              },
            ],
          }
        : r,
    );
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={rows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.getByText(/Last year ended at \$99,925\.00/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Use that" }));
    expect(screen.queryByText(/Last year ended at/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));
    const { accounts } = mutationCalls(BATCH)[0] as {
      accounts: {
        id: number;
        beginningBalance: string;
        yearlyGainLoss: string;
      }[];
    };
    const acct1 = accounts.find((a) => a.id === 1)!;
    expect(acct1.beginningBalance).toBe("99925.00");
    expect(acct1.yearlyGainLoss).toBe("3125.00"); // 3,050 + the 75
  });

  it("an account added this year: one click starts it at $0, another back at its first balance", () => {
    const firstBalance = { balance: 100000, on: "2026-03-01" };
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows.map((r) =>
          r.id === 1 ? { ...r, firstBalance } : r,
        )}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        /starts at the account's first balance, on Mar 1, 2026\. Money added before that day is already in it\./,
      ),
    ).toBeTruthy();
    const opened = { name: "Opened it in 2026? Start at $0" };
    fireEvent.click(screen.getByRole("button", opened));
    expect(screen.queryByRole("button", opened)).toBeNull();
    expect(
      screen.getByText(
        /The year starts at \$0, as for an account opened in 2026\./,
      ),
    ).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Had it before 2026? Start at its first balance, $100,000.00",
      }),
    );
    fireEvent.click(screen.getByRole("button", opened));
    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));
    const { accounts } = mutationCalls(BATCH)[0] as {
      accounts: {
        id: number;
        beginningBalance: string;
        yearlyGainLoss: string;
      }[];
    };
    expect(accounts.find((a) => a.id === 1)).toMatchObject({
      beginningBalance: "0.00",
      yearlyGainLoss: "103050.00", // 3,050 + the 100,000
    });
  });

  it("overrides the computed gain/loss with a manual value and submits that instead", () => {
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    // Click the override ("edit") button next to account 1's computed
    // gain/loss — it seeds the manual field with the current computed value.
    // Both rows render this button; account 1 (Fidelity) is first.
    fireEvent.click(screen.getAllByTitle("Enter the value yourself")[0]!);
    expect(screen.getByText("manual")).toBeInTheDocument();

    // Change the manual override input to a different value.
    const manualInput = screen
      .getAllByRole("spinbutton")
      .find((el) => (el as HTMLInputElement).value === "3050.00")!;
    fireEvent.change(manualInput, { target: { value: "9999.99" } });

    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));

    const { accounts } = mutationCalls(BATCH)[0] as {
      accounts: { id: number; yearlyGainLoss: string }[];
    };
    const acct1 = accounts.find((a) => a.id === 1)!;
    expect(acct1.yearlyGainLoss).toBe("9999.99");
  });

  it("calls onSaved after a successful save", () => {
    const onSaved = vi.fn();
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={vi.fn()}
        onSaved={onSaved}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save Update" }));
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("calls onClose when Cancel is clicked", () => {
    const onClose = vi.fn();
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={accountRows}
        onClose={onClose}
        onSaved={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("filters out accounts from other years or inactive accounts", () => {
    const rows: AccountRow[] = [
      ...accountRows,
      { ...accountRows[0]!, id: 3, year: 2025, accountLabel: "Old Year" },
      {
        ...accountRows[0]!,
        id: 4,
        isActive: false,
        accountLabel: "Inactive Acct",
      },
    ];
    render(
      <UpdatePerformanceForm
        currentYear={2026}
        accountRows={rows}
        onClose={vi.fn()}
        onSaved={vi.fn()}
      />,
    );
    expect(screen.queryByText("Old Year")).toBeNull();
    expect(screen.queryByText("Inactive Acct")).toBeNull();
  });
});
