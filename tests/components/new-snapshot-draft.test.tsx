/**
 * NewSnapshotForm — local (browser) draft: resume prompt, reconcile,
 * clear-on-save. Shipped v0.8.2.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { useToasts } from "@/lib/hooks/use-toast";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { addDays } from "@/lib/utils/date";

const mockLatest = {
  snapshot: { id: 7, snapshotDate: "2025-01-01" },
  accounts: [
    {
      institution: "Fidelity",
      accountType: "401k",
      subType: null,
      label: null,
      taxType: "preTax",
      ownerPersonId: 1,
      amount: "100000",
      performanceAccountId: 11,
    },
  ],
};
const mockPerf = [
  {
    id: 11,
    accountLabel: "Fidelity 401k",
    displayName: null,
    accountType: "401k",
    ownerPersonId: 1,
    isActive: true,
  },
];

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => ({ name: "Alex", role: "admin", permissions: [] }),
}));
import {
  holdMutation,
  mutationCalls,
  resetTrpcMock,
  setMutationResult,
  setQuery,
  setQueryState,
  type MockOutput,
} from "./trpc-mock";

const CREATE = "netWorth.portfolioSnapshots.create";

const { NewSnapshotForm } =
  await import("@/components/portfolio/new-snapshot-form");

// The form defaults its date to "today" and keys the draft on it via
// calendarDateOf (LOCAL date) — use the same function here, not
// toISOString() (UTC), or the key mismatches in any timezone behind UTC
// during the evening.
const TODAY = calendarDateOf(new Date());
const YESTERDAY = addDays(TODAY, -1);

beforeEach(() => {
  window.localStorage.clear();
  resetTrpcMock();
  setQuery("netWorth.listSnapshotTotals", []);
  // A test swaps in rows built with a plain-string taxType.
  setQuery(
    "netWorth.portfolioSnapshots.getLatest",
    mockLatest as MockOutput<"netWorth.portfolioSnapshots.getLatest">,
  );
  setQuery("performance.performanceAccounts.list", mockPerf);
  setQuery("people.list", [{ id: 1, name: "Alice" }]);
  setMutationResult(CREATE, {
    apiSyncResult: { pushed: false },
    apiPullResult: { pulled: 0 },
  });
});

describe("NewSnapshotForm fill from SimpleFIN", () => {
  it("fills linked balances and labels them", () => {
    setQuery("investments.listSnapshotSuggestions", {
      snapshotDate: "2025-01-01",
      amounts: [{ key: "11_preTax__1", amount: 104321.5 }],
      accounts: [
        {
          performanceAccountId: 11,
          total: 104321.5,
          balanceDate: "2026-10-10",
          split: false,
          newMoney: 0,
          newMoneyEstimated: false,
        },
      ],
      unplaced: [],
    });
    render(<NewSnapshotForm onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Fill from SimpleFIN" }),
    );
    expect(screen.getByDisplayValue("104321.50")).toBeInTheDocument();
    expect(screen.getByText(/^From SimpleFIN as of/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save Snapshot" }));
    const input = mutationCalls(CREATE)[0] as {
      accounts: { amount: string }[];
    };
    expect(input.accounts[0]!.amount).toBe("104321.50");
  });

  it("drops the fill while the date is before today", () => {
    setQuery("investments.listSnapshotSuggestions", {
      snapshotDate: "2025-01-01",
      amounts: [{ key: "11_preTax__1", amount: 104321.5 }],
      accounts: [],
      unplaced: [
        {
          feedId: 5,
          performanceAccountId: 11,
          name: "Example IRA",
          balance: 20,
          reason: "no_part",
        },
      ],
    });
    render(<NewSnapshotForm onClose={vi.fn()} onSaved={vi.fn()} />);
    const date = screen.getByDisplayValue(TODAY);
    fireEvent.click(
      screen.getByRole("button", { name: "Fill from SimpleFIN" }),
    );
    fireEvent.change(date, { target: { value: YESTERDAY } });
    expect(screen.getByDisplayValue("100000")).toBeInTheDocument();
    expect(screen.queryByText(/Filled from SimpleFIN/)).toBeNull();
    expect(screen.queryByText(/SimpleFIN shows money/)).toBeNull();
    expect(screen.getByText(/^This date is before today\./)).toBeVisible();

    // Back on today, the fill is there again.
    fireEvent.change(date, { target: { value: TODAY } });
    expect(screen.getByDisplayValue("104321.50")).toBeInTheDocument();
    expect(screen.getByText(/SimpleFIN shows money/)).toBeVisible();
    expect(screen.queryByText(/^This date is before today\./)).toBeNull();

    fireEvent.change(date, { target: { value: YESTERDAY } });
    fireEvent.click(screen.getByRole("button", { name: "Save Snapshot" }));
    const input = mutationCalls(CREATE)[0] as {
      snapshotDate: string;
      accounts: { amount: string }[];
    };
    expect(input.snapshotDate).toBe(YESTERDAY);
    expect(Number(input.accounts[0]!.amount)).toBe(100000);
  });
});

describe("NewSnapshotForm start rows", () => {
  const part = (performanceAccountId: number, amount: string) => ({
    ...mockLatest.accounts[0]!,
    performanceAccountId,
    taxType: "preTax" as const,
    amount,
  });
  const snapshots = [
    // 11 and 12 in January; 12 is gone and 13 opened by March.
    {
      snapshot: { id: 1, snapshotDate: "2025-01-31" },
      accounts: [part(11, "1000"), part(12, "500")],
    },
    {
      snapshot: { id: 2, snapshotDate: "2025-03-31" },
      accounts: [part(11, "3000"), part(13, "700")],
    },
  ];
  const setDate = (value: string) =>
    fireEvent.change(screen.getByLabelText(/Snapshot Date/), {
      target: { value },
    });
  const amounts = () =>
    screen
      .getAllByRole("spinbutton")
      .map((input) => (input as HTMLInputElement).value);
  const saved = () => {
    fireEvent.click(screen.getByRole("button", { name: "Save Snapshot" }));
    const calls = mutationCalls(CREATE) as {
      accounts: { performanceAccountId: number; amount: string }[];
    }[];
    return calls
      .at(-1)!
      .accounts.map((a) => [a.performanceAccountId, a.amount]);
  };

  beforeEach(() => {
    setQuery(
      "performance.performanceAccounts.list",
      [11, 12, 13].map((id) => ({
        ...mockPerf[0]!,
        id,
        accountLabel: `Account ${id}`,
      })),
    );
    setQuery(
      "netWorth.portfolioSnapshots.getLatest",
      (input: { onOrBefore?: string } | undefined) => {
        const day = input?.onOrBefore;
        return (
          snapshots.findLast(
            (s) => day === undefined || s.snapshot.snapshotDate <= day,
          ) ?? null
        );
      },
    );
    render(<NewSnapshotForm onClose={vi.fn()} onSaved={vi.fn()} />);
  });

  it("a past date starts from the last snapshot on or before it", () => {
    expect(amounts()).toEqual(["3000", "700"]);
    setDate("2025-02-15");
    // The account opened since is blank, and isn't saved while it is.
    expect(amounts()).toEqual(["1000", "500", ""]);
    expect(screen.getByText(/Starts from your Jan 31, 2025/)).toBeVisible();
    expect(saved()).toEqual([
      [11, "1000"],
      [12, "500"],
    ]);
  });

  it("a balance typed for an account opened since is saved", () => {
    setDate("2025-02-15");
    fireEvent.change(screen.getAllByRole("spinbutton")[2]!, {
      target: { value: "0" },
    });
    expect(saved()).toEqual([
      [11, "1000"],
      [12, "500"],
      [13, "0"],
    ]);
  });

  it("a typed amount stays through a date change; an untouched one follows the date", () => {
    fireEvent.change(screen.getByDisplayValue("3000"), {
      target: { value: "2222" },
    });
    setDate("2025-02-15");
    expect(amounts()).toEqual(["2222", "500", ""]);
    // Typed for an account the latest snapshot no longer holds.
    fireEvent.change(screen.getByDisplayValue("500"), {
      target: { value: "555" },
    });
    setDate("2025-04-15");
    expect(saved()).toEqual([
      [11, "2222"],
      [13, "700"],
      [12, "555"],
    ]);
  });

  const reopenWithDraft = (
    rows: (ReturnType<typeof part> & { edited?: boolean })[],
  ) => {
    cleanup();
    window.localStorage.setItem(
      `pf-snapshot-draft:${TODAY}`,
      JSON.stringify({
        version: 1,
        snapshotDate: TODAY,
        notes: "",
        sourceSnapshotId: 2,
        savedAt: Date.now() - 60_000,
        rows,
      }),
    );
    render(<NewSnapshotForm onClose={vi.fn()} onSaved={vi.fn()} />);
  };
  const resume = () =>
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));

  it.each([
    ["marked", { edited: false }, { edited: true }],
    ["from a version that marked no row", {}, {}],
  ])(
    "a draft (%s) resumed after a date change brings only its typed amounts",
    (_, untouched, typed) => {
      reopenWithDraft([
        { ...part(11, "3000"), ...untouched },
        { ...part(13, "777"), ...typed },
      ]);
      setDate("2025-02-15");
      resume();
      expect(amounts()).toEqual(["1000", "500", "777"]);
    },
  );

  it("a resumed draft keeps an amount typed for an account its date's start lacks", () => {
    reopenWithDraft([
      { ...part(11, "3000"), edited: false },
      { ...part(13, "700"), edited: false },
      { ...part(12, "555"), edited: true },
    ]);
    resume();
    expect(saved()).toEqual([
      [11, "3000"],
      [13, "700"],
      [12, "555"],
    ]);
  });

  it("offers no draft on another date when its own date's rows can't load", () => {
    setQuery(
      "netWorth.portfolioSnapshots.getLatest",
      (input: { onOrBefore?: string } | undefined) =>
        input?.onOrBefore === TODAY ? undefined : snapshots[0]!,
    );
    reopenWithDraft([part(11, "3000")]);
    setDate("2025-02-15");
    expect(amounts()).toEqual(["1000", "500"]);
    expect(screen.queryByRole("button", { name: "Resume" })).toBeNull();
  });

  it("a closed account is listed only where the date's snapshot holds it, at $0", () => {
    setQuery(
      "performance.performanceAccounts.list",
      [11, 12, 13].map((id) => ({ ...mockPerf[0]!, id, isActive: id === 11 })),
    );
    // Typed before account 12 closed.
    reopenWithDraft([{ ...part(12, "555"), edited: true }]);
    resume();
    expect(saved()).toEqual([
      [11, "3000"],
      [13, "0"],
    ]);
    setDate("2025-02-15");
    expect(saved()).toEqual([
      [11, "1000"],
      [12, "0"],
    ]);
  });

  it("with no snapshot on or before the date, every amount starts blank", () => {
    setDate("2024-06-30");
    expect(amounts()).toEqual(["", ""]);
    expect(screen.getByText(/no snapshot on or before/)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Save Snapshot" }),
    ).toBeDisabled();
    fireEvent.change(screen.getAllByRole("spinbutton")[0]!, {
      target: { value: "40" },
    });
    expect(saved()).toEqual([[11, "40"]]);
  });

  it("saves nothing while a new date's rows are loading, or with no date", () => {
    const save = () => screen.getByRole("button", { name: "Save Snapshot" });
    expect(save()).toBeEnabled();
    setQueryState("netWorth.portfolioSnapshots.getLatest", {
      isPlaceholderData: true,
    });
    setDate("2025-02-15");
    expect(save()).toBeDisabled();
    setQueryState("netWorth.portfolioSnapshots.getLatest", {});
    setDate("");
    expect(save()).toBeDisabled();
  });
});

describe("NewSnapshotForm after a save", () => {
  it("says what wasn't sent where it stays after the form closes", async () => {
    setMutationResult(CREATE, {
      apiSyncResult: {
        pushed: true,
        accountsPushed: 1,
        notSent: [{ label: "IRA (Sam)", amount: 20_000 }],
      },
      apiPullResult: { pulled: 0 },
    });
    const { result } = renderHook(() => useToasts());
    render(<NewSnapshotForm onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Save Snapshot" }),
    );
    await waitFor(() =>
      expect(result.current.toasts.map((t) => t.message)).toContain(
        "Snapshot saved. Pushed 1 account to your budget app. Not sent: IRA (Sam) ($20,000.00), which isn't linked.",
      ),
    );
  });
});

describe("NewSnapshotForm local draft", () => {
  it("remembers which amounts SimpleFIN filled, so a resumed draft drops them for a past date too", () => {
    window.localStorage.setItem(
      `pf-snapshot-draft:${TODAY}`,
      JSON.stringify({
        version: 1,
        snapshotDate: TODAY,
        notes: "",
        sourceSnapshotId: 7,
        savedAt: Date.now() - 60_000,
        rows: [
          {
            performanceAccountId: 11,
            institution: "Fidelity",
            accountType: "401k",
            taxType: "preTax",
            subType: null,
            label: null,
            ownerPersonId: 1,
            amount: "104321.50",
            filled: true,
            edited: true,
          },
        ],
      }),
    );
    render(<NewSnapshotForm onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(screen.getByDisplayValue("104321.50")).toBeInTheDocument();
    fireEvent.change(screen.getByDisplayValue(TODAY), {
      target: { value: YESTERDAY },
    });
    expect(screen.getByDisplayValue("100000")).toBeInTheDocument();
  });

  it("saves the SimpleFIN mark in the draft", async () => {
    setQuery("investments.listSnapshotSuggestions", {
      snapshotDate: "2025-01-01",
      amounts: [{ key: "11_preTax__1", amount: 104321.5 }],
      accounts: [],
      unplaced: [],
    });
    render(<NewSnapshotForm onClose={vi.fn()} onSaved={vi.fn()} />);
    fireEvent.click(
      screen.getByRole("button", { name: "Fill from SimpleFIN" }),
    );
    await waitFor(
      () => {
        const draft = JSON.parse(
          window.localStorage.getItem(`pf-snapshot-draft:${TODAY}`) ?? "{}",
        ) as { rows?: { amount: string; filled?: true }[] };
        expect(draft.rows?.[0]).toMatchObject({
          amount: "104321.50",
          filled: true,
        });
      },
      { timeout: 3000 },
    );
  });

  it("offers to resume a saved draft and applies its amounts on resume", async () => {
    window.localStorage.setItem(
      `pf-snapshot-draft:${TODAY}`,
      JSON.stringify({
        version: 1,
        snapshotDate: TODAY,
        notes: "half done",
        sourceSnapshotId: 7,
        savedAt: Date.now() - 60_000,
        rows: [
          {
            performanceAccountId: 11,
            institution: "Fidelity",
            accountType: "401k",
            taxType: "preTax",
            subType: null,
            label: null,
            ownerPersonId: 1,
            amount: "123456",
            edited: true,
          },
        ],
      }),
    );

    render(<NewSnapshotForm onClose={() => {}} onSaved={() => {}} />);

    const resume = await screen.findByRole("button", { name: "Resume" });
    fireEvent.click(resume);

    // The reconciled row now carries the draft amount, not the prefill 100000.
    await waitFor(() =>
      expect(screen.getByDisplayValue("123456")).toBeInTheDocument(),
    );
  });

  it("restores each row of a multi-row account — not the last-typed amount everywhere", async () => {
    const row = (taxType: string, ownerPersonId: number, amount: string) => ({
      institution: "Fidelity",
      accountType: "401k",
      subType: null,
      label: null,
      taxType,
      ownerPersonId,
      amount,
      performanceAccountId: 11,
    });
    const saved = mockLatest.accounts;
    mockLatest.accounts = [
      row("preTax", 1, "100"),
      row("taxFree", 1, "200"),
      row("preTax", 2, "300"),
    ];
    try {
      window.localStorage.setItem(
        `pf-snapshot-draft:${TODAY}`,
        JSON.stringify({
          version: 1,
          snapshotDate: TODAY,
          notes: "",
          sourceSnapshotId: 7,
          savedAt: Date.now() - 60_000,
          rows: [
            row("preTax", 1, "111"),
            row("taxFree", 1, "222"),
            row("preTax", 2, "333"),
          ],
        }),
      );
      render(<NewSnapshotForm onClose={() => {}} onSaved={() => {}} />);
      fireEvent.click(await screen.findByRole("button", { name: "Resume" }));
      await waitFor(() =>
        expect(screen.getByDisplayValue("111")).toBeInTheDocument(),
      );
      expect(screen.getByDisplayValue("222")).toBeInTheDocument();
      expect(screen.getByDisplayValue("333")).toBeInTheDocument();
    } finally {
      mockLatest.accounts = saved;
    }
  });

  it("drops a draft with no version stamp instead of reading it", async () => {
    window.localStorage.setItem(
      `pf-snapshot-draft:${TODAY}`,
      JSON.stringify({
        snapshotDate: TODAY,
        notes: "",
        sourceSnapshotId: 7,
        savedAt: Date.now(),
        rows: [
          {
            performanceAccountId: 11,
            institution: "Fidelity",
            accountType: "401k",
            taxType: "preTax",
            amount: "9",
          },
        ],
      }),
    );
    render(<NewSnapshotForm onClose={() => {}} onSaved={() => {}} />);

    await screen.findByText(/Snapshot Date/i);
    expect(
      screen.queryByRole("button", { name: "Resume" }),
    ).not.toBeInTheDocument();
    // Removed on read; an autosave after it holds the form's own rows.
    expect(
      window.localStorage.getItem(`pf-snapshot-draft:${TODAY}`) ?? "",
    ).not.toContain('"amount":"9"');
  });

  it("does not offer resume when the date already has a snapshot", async () => {
    window.localStorage.setItem(
      `pf-snapshot-draft:${TODAY}`,
      JSON.stringify({
        version: 1,
        snapshotDate: TODAY,
        notes: "",
        sourceSnapshotId: 7,
        savedAt: Date.now(),
        rows: [
          {
            performanceAccountId: 11,
            institution: "Fidelity",
            accountType: "401k",
            taxType: "preTax",
            subType: null,
            label: null,
            ownerPersonId: 1,
            amount: "9",
            edited: true,
          },
        ],
      }),
    );
    // The date already has a snapshot; saving never settles.
    setQuery("netWorth.listSnapshotTotals", [{ id: 1, date: TODAY, total: 1 }]);
    holdMutation(CREATE);
    const mod = await import("@/components/portfolio/new-snapshot-form");
    render(<mod.NewSnapshotForm onClose={() => {}} onSaved={() => {}} />);

    await screen.findByText(/Snapshot Date/i);
    expect(
      screen.queryByRole("button", { name: "Resume" }),
    ).not.toBeInTheDocument();
  });

  it("clears the draft on a successful save", async () => {
    window.localStorage.setItem(
      `pf-snapshot-draft:${TODAY}`,
      JSON.stringify({
        version: 1,
        snapshotDate: TODAY,
        notes: "",
        sourceSnapshotId: 7,
        savedAt: Date.now(),
        rows: [
          {
            performanceAccountId: 11,
            institution: "Fidelity",
            accountType: "401k",
            taxType: "preTax",
            subType: null,
            label: null,
            ownerPersonId: 1,
            amount: "5",
            edited: true,
          },
        ],
      }),
    );
    render(<NewSnapshotForm onClose={() => {}} onSaved={() => {}} />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Save Snapshot" }),
    );
    await waitFor(() => expect(mutationCalls(CREATE)).not.toHaveLength(0));
    expect(
      window.localStorage.getItem(`pf-snapshot-draft:${TODAY}`),
    ).toBeNull();
  });
});
