/* eslint-disable no-restricted-syntax -- as unknown as casts build partial paycheck views (the tab reads person, job, salary, bonus terms and the contribution figures) */
/**
 * Tab-level smoke test before the split of profiles/what-if/what-if-tab.tsx
 * (smoke tests before any split; target-architecture
 * § 8.7: tab smoke, reset behavior). A dated temporary net: the split that replaces the
 * file replaces this test. The editors themselves are covered by
 * what-if-editors.test.tsx.
 *
 * Seam: `usePaycheckPersonViews` (a whole paycheck.computeSummary and
 * contribution.computeSummary per person) is stood in by two invented
 * people's views.
 * budget.computeActiveSummary answers with one column, and the budget table
 * (own file) is a stub that reads and writes one item's draft through the
 * row handlers. The tab's pickers, sandbox state, reset and save actions run
 * for real on mocked tRPC.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor, within } from "@testing-library/react";
import type { PaycheckPersonView } from "@/lib/hooks/use-paycheck-person-views";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import {
  SK_ACTIVE_CONTRIB_PROFILE_ID,
  SK_ACTIVE_RETIREMENT_PROFILE_ID,
  SK_ACTIVE_SALARY_PROFILE_ID,
  SK_BUDGET_ACTIVE_COLUMN,
} from "@/lib/constants/settings-keys";
import { formatCurrency } from "@/lib/utils/format";
import {
  mutationCalledPaths,
  mutationCalls,
  resetTrpcMock,
  setMutationError,
  setMutationResult,
  setQuery,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

let viewMode: ViewMode = "projected";
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode }),
}));

const view = (
  id: number,
  name: string,
  salary: number,
  [projected, blended, ytd]: [number, number, number],
) =>
  ({
    person: { id, name },
    job: { id: id * 10 },
    salary,
    years: {
      projected: { net: projected, checks: [{ salary, count: 24 }] },
      blended: {
        net: blended,
        checks: [
          { salary, count: 12 },
          { salary, count: 11 },
        ],
      },
      ytd: { net: ytd, checks: [{ salary, count: 1 }] },
    },
    resolvedBonusTerms: { bonusPercent: 0.05, bonusMultiplier: 1 },
    perContribData: [],
    rawDeductions: [],
    rawContribs: [],
  }) as unknown as PaycheckPersonView;

/** Take-home in each view: the What-If's, and the real pay with no edits. */
const views = [
  view(1, "Priya", 118000, [80_000, 84_000, 1]),
  view(2, "Tomas", 76000, [55_000, 55_000, 1]),
];
const realViews = [
  view(1, "Priya", 118000, [2, 2, 70_000]),
  view(2, "Tomas", 76000, [2, 2, 46_000]),
];
/** The What-If asks with its edits, even when there are none; the real pay without the field. */
const isWhatIf = (opts: unknown) =>
  "sandboxSalaryEntries" in (opts as Record<string, unknown>);

/** A person's own money and match in each view, all of it Retirement. */
const savedBy = (byView: Record<ViewMode, { own: number; match: number }>) => ({
  result: {},
  accountTypes: [],
  totals: {
    views: Object.fromEntries(
      Object.entries(byView).map(([mode, { own, match }]) => [
        mode,
        {
          compensation: 0,
          retirementWithoutMatch: own,
          retirementWithMatch: own + match,
          portfolioWithoutMatch: 0,
          portfolioWithMatch: 0,
        },
      ]),
    ),
  },
});
/** What Contributions reads: Priya raised her rate late in the year; Tomas kept his. A joint
 *  brokerage account brings $1,200 a year. */
const joint = (own: number) => ({ employeeContrib: own, totalContrib: own });
const contributions = {
  people: [
    savedBy({
      projected: { own: 14_160, match: 3540 },
      blended: { own: 8000, match: 3000 },
      ytd: { own: 6000, match: 2500 },
    }),
    savedBy({
      projected: { own: 4560, match: 2280 },
      blended: { own: 4560, match: 2280 },
      ytd: { own: 3800, match: 1900 },
    }),
  ],
  jointAccountTypes: [
    {
      parentCategory: "Portfolio",
      taxSides: { projected: {}, blended: {}, ytd: {} },
      soFar: { isEstimated: false, notRecorded: "none" },
      views: { projected: joint(1200), blended: joint(1200), ytd: joint(1000) },
    },
  ],
};
const paycheckViews = vi.fn((opts: unknown) => ({
  views: isWhatIf(opts) ? views : realViews,
  isLoading: false,
}));
/** The paycheck inputs of renders React committed (a render it threw away,
 *  as when state is adjusted while rendering, never reaches an effect). */
const committedPaycheckInputs: unknown[] = [];
vi.mock("@/lib/hooks/use-paycheck-person-views", async () => {
  const { useEffect } = await import("react");
  return {
    usePaycheckPersonViews: (opts: unknown) => {
      useEffect(() => {
        committedPaycheckInputs.push(opts);
      });
      return { contributions, ...paycheckViews(opts) };
    },
  };
});
type StubRowHandlers = {
  getDraft: (id: number, colIndex: number, original: number) => number;
  setDraft: (id: number, colIndex: number, amount: number) => void;
};
vi.mock("@/components/budget", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/components/budget")>()),
  BudgetTable: ({ rowHandlers }: { rowHandlers: StubRowHandlers }) => (
    <div>
      <span data-testid="groceries-draft">
        {rowHandlers.getDraft(11, 0, 500)}
      </span>
      <button type="button" onClick={() => rowHandlers.setDraft(11, 0, 640)}>
        Draft groceries
      </button>
    </div>
  ),
}));

import { toast } from "@/lib/hooks/use-toast";
import { TooltipProvider } from "@/components/ui/tooltip";
import { renderWithApp, type AppUser } from "../helpers/render-with-app";
import { WhatIfTab } from "@/components/profiles/what-if/what-if-tab";

beforeEach(() => {
  viewMode = "projected";
  resetTrpcMock();
  localStorage.clear();
  paycheckViews.mockClear();
  committedPaycheckInputs.length = 0;
  setQuery("settings.appSettings.list", [
    { key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: 4 },
    { key: SK_ACTIVE_SALARY_PROFILE_ID, value: 7 },
    { key: SK_ACTIVE_RETIREMENT_PROFILE_ID, value: 9 },
  ]);
  setQuery("budget.listProfileChoices", [
    { id: 2, name: "Lean Year", isActive: false },
    { id: 3, name: "Household 2026", isActive: true },
  ]);
  setQuery("contributionProfile.list", [
    { id: 4, name: "Current Jobs" },
    { id: 5, name: "Max Everything" },
  ]);
  setQuery("salaryProfile.list", [
    { id: 7, name: "This Year" },
    { id: 8, name: "Priya Promotion" },
  ]);
  setQuery("retirement.retirementProfiles.list", [
    { id: 9, name: "Retire at 60" },
  ]);
  setQuery("budget.computeActiveSummary", {
    columnLabels: ["Standard"],
    allColumnResults: [{ totalMonthly: 4000 }],
    rawItems: [],
  });
});

const renderTab = (user: AppUser = { role: "admin" }) =>
  renderWithApp(
    <TooltipProvider>
      <WhatIfTab />
    </TooltipProvider>,
    user,
  );

/** The salary input on a person's row in step 1. */
const salaryInput = (name: string) =>
  within(screen.getByText(name).closest("tr")!).getAllByRole("spinbutton")[0]!;

describe("WhatIfTab smoke", () => {
  it("starts from the active profiles and shows the three steps", () => {
    renderTab();
    expect(screen.getAllByText(/This Year/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Current Jobs/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Household 2026/).length).toBeGreaterThan(0);
    // Step 1: each person's live salary.
    expect(salaryInput("Priya")).toHaveValue(118000);
    expect(salaryInput("Tomas")).toHaveValue(76000);
    // Nothing edited yet: no reset offered.
    expect(screen.queryByRole("button", { name: /reset sandbox/i })).toBeNull();
  });

  it.each([
    [
      "projected",
      "Priya net: $80,000.00 on 24 checksTomas net: $55,000.00 on 24 checksHousehold net: $135,000.00",
    ],
    [
      "blended",
      "Priya net: $84,000.00 on 23 checksTomas net: $55,000.00 on 23 checksHousehold net: $139,000.00",
    ],
    [
      "ytd",
      "So far this year:Priya net: $70,000.00 on 1 checkTomas net: $46,000.00 on 1 checkHousehold net: $116,000.00A What-If can't change what is already paid.",
    ],
  ] as const)(
    "step 1's take-home follows the %s view, and year to date is the real pay",
    (mode, line) => {
      viewMode = mode;
      renderTab();
      expect(document.body).toHaveTextContent(line);
    },
  );

  // Own: 14,160 + 4,560 + 1,200 joint; 8,000 + 4,560 + 1,200; 6,000 + 3,800 + 1,000.
  // Match: 3,540 + 2,280; 3,000 + 2,280; 2,500 + 1,900.
  it.each([
    ["projected", "$19,920.00/yr you · $5,820.00/yr employer match"],
    ["blended", "$13,760.00/yr you · $5,280.00/yr employer match"],
    ["ytd", "So far this year: $10,800.00 you · $4,400.00 employer match"],
  ] as const)(
    "step 2 totals the household's contributions in the %s view",
    (mode, line) => {
      viewMode = mode;
      renderTab();
      expect(document.body).toHaveTextContent(line);
    },
  );

  describe("a budget with two columns", () => {
    // Take-home $5,000: $1,000 is left on Standard, $2,200 on Tight.
    const twoColumns = (savedColumn?: number) => {
      setQuery("settings.appSettings.list", [
        { key: SK_ACTIVE_CONTRIB_PROFILE_ID, value: 4 },
        { key: SK_ACTIVE_SALARY_PROFILE_ID, value: 7 },
        { key: SK_ACTIVE_RETIREMENT_PROFILE_ID, value: 9 },
        ...(savedColumn === undefined
          ? []
          : [{ key: SK_BUDGET_ACTIVE_COLUMN, value: savedColumn }]),
      ]);
      setQuery("budget.computeActiveSummary", {
        columnLabels: ["Standard", "Tight"],
        allColumnResults: [{ totalMonthly: 4000 }, { totalMonthly: 2800 }],
        rawItems: [],
        netMonthlyIncome: 5000,
      });
    };

    it("opens on the column picked on Budget", () => {
      twoColumns(1);
      renderTab();
      expect(document.body).toHaveTextContent(
        `Budget ${formatCurrency(2800)}/mo`,
      );
      expect(document.body).toHaveTextContent(
        `${formatCurrency(2200)}/mo left over`,
      );
    });

    it("names an extra paycheck the budget keeps this month, outside Net and left over", () => {
      // Paid every 14 days from Jan 2, 2026: July holds a third check.
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 6, 10, 12) });
      try {
        twoColumns(1);
        setQuery("savings.extraPaycheckRouting.list", [
          {
            id: 10,
            startDate: "2020-01-01",
            endDate: null,
            firstCheckEarlyYear: null,
            payPeriod: "biweekly",
            anchorPayDate: "2026-01-02",
            extraPaycheckRouting: {
              rules: [{ from: "2026-01", to: null, splits: [] }],
              enabled: false,
            },
            netPay: { perCheck: 3100, missing: null },
          },
        ]);
        renderTab();
        expect(document.body).toHaveTextContent(
          `+${formatCurrency(3100)} extra paycheck already included in this month’s income`,
        );
        expect(document.body).toHaveTextContent(
          `${formatCurrency(2200)}/mo left over`,
        );
      } finally {
        vi.useRealTimers();
      }
    });

    it("opens on the last column when the saved one is past it", () => {
      twoColumns(5);
      renderTab();
      expect(document.body).toHaveTextContent(
        `Budget ${formatCurrency(2800)}/mo`,
      );
    });

    it("opens on the first with none saved, and a pick here saves nothing", () => {
      twoColumns();
      renderTab();
      expect(document.body).toHaveTextContent(
        `Budget ${formatCurrency(4000)}/mo`,
      );
      fireEvent.click(screen.getByText("Tight"));
      expect(document.body).toHaveTextContent(
        `Budget ${formatCurrency(2800)}/mo`,
      );
      expect(mutationCalledPaths()).toEqual([]);
    });
  });

  it("names each salary and bonus cell by its column and person", () => {
    renderTab();
    for (const name of ["Priya", "Tomas"])
      for (const column of ["Salary", "Bonus %", "Bonus ×"])
        expect(
          screen.getByRole("spinbutton", { name: `${column}, ${name}` }),
        ).toBeInTheDocument();
  });

  it("an edit reaches the paycheck recompute; Reset sandbox puts it back", () => {
    renderTab();
    fireEvent.change(salaryInput("Priya"), { target: { value: "130000" } });
    expect(salaryInput("Priya")).toHaveValue(130000);
    expect(paycheckViews.mock.lastCall![0]).toMatchObject({
      sandboxSalaryEntries: { "1": { salary: 130000 } },
    });

    fireEvent.click(screen.getByRole("button", { name: /reset sandbox/i }));
    expect(salaryInput("Priya")).toHaveValue(118000);
    expect(paycheckViews.mock.lastCall![0]).toMatchObject({
      sandboxSalaryEntries: {},
    });
    expect(screen.queryByRole("button", { name: /reset sandbox/i })).toBeNull();
  });

  it("Save as Plan saves the picked profiles with the active retirement profile", () => {
    renderTab();
    fireEvent.change(screen.getByRole("textbox", { name: "New Plan name" }), {
      target: { value: "Promotion test" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^save as plan$/i }));
    expect(mutationCalls("settings.scenarios.create")).toEqual([
      {
        name: "Promotion test",
        salaryProfileId: 7,
        contributionProfileId: 4,
        budgetProfileId: 3,
        retirementProfileId: 9,
      },
    ]);
  });

  /** Priya's added row under `add`, by its first control's name. */
  const addRow = (add: string, control: string) => {
    fireEvent.click(screen.getAllByRole("button", { name: add })[0]!);
    return within(screen.getByLabelText(control).closest("tr")!);
  };
  const addDeduction = () => addRow("+ Add deduction", "New deduction name");
  const addAccount = () =>
    addRow("+ Add account", "New contribution account type");

  describe("Make real, when the row is added but its amount isn't saved", () => {
    const success = vi.spyOn(toast, "success");
    const error = vi.spyOn(toast, "error");
    beforeEach(() => {
      success.mockClear();
      error.mockClear();
      setMutationResult("paycheck.deductions.create", {
        id: 31,
        deductionName: "Parking",
      });
      setMutationResult("contribution.accounts.create", {
        id: 41,
        displayName: "Priya's new 401(k)",
      });
    });
    const amountOf = {
      deduction: "contributionProfile.setDeductionActiveFields",
      account: "contributionProfile.setAccountActiveFields",
    } as const;
    const rows = [
      {
        kind: "deduction",
        name: "Parking",
        create: "paycheck.deductions.create",
        control: "New deduction name",
        add: addDeduction,
        confirm: () => {},
      },
      {
        kind: "account",
        name: "Priya's new 401(k)",
        create: "contribution.accounts.create",
        control: "New contribution account type",
        add: addAccount,
        confirm: () =>
          fireEvent.click(
            screen.getByRole("button", { name: "Create Account" }),
          ),
      },
    ] as const;

    it.each(rows)(
      "a $kind: says so, keeps the draft, and a retry saves only the amount",
      async ({ kind, name, create, control, add, confirm }) => {
        setMutationError(amountOf[kind], new Error("refused"));
        renderTab({ role: "admin" });
        const row = add();
        fireEvent.change(row.getByRole("spinbutton"), {
          target: { value: "25" },
        });
        fireEvent.click(row.getByText("Make real"));
        confirm();
        await waitFor(() => expect(error).toHaveBeenCalledOnce());
        expect(success).not.toHaveBeenCalled();
        expect(error.mock.calls[0]![0]).toContain(
          `"${name}" was added, but its amount wasn't saved`,
        );
        // What the stored row owns can't change in the draft; its amount can.
        expect(screen.getByLabelText(control)).toBeDisabled();
        const again = await screen.findByText("Save amount");
        const draft = within(screen.getByLabelText(control).closest("tr")!);
        fireEvent.change(draft.getByRole("spinbutton"), {
          target: { value: "30" },
        });

        setMutationError(amountOf[kind], undefined);
        fireEvent.click(again);
        await waitFor(() => expect(success).toHaveBeenCalledOnce());
        expect(mutationCalls(create)).toHaveLength(1);
        const [first, second] = mutationCalls(amountOf[kind]);
        expect(JSON.stringify(first)).toMatch(/"25(\.00)?"/);
        expect(JSON.stringify(second)).toMatch(/"30(\.00)?"/);
        expect(screen.queryByLabelText(control)).toBeNull();
      },
    );

    it.each(rows)(
      "a $kind with no Contribution Profile to hold its amount: names that",
      async ({ kind, create, control, add, confirm }) => {
        setQuery("settings.appSettings.list", []);
        setQuery("contributionProfile.list", []);
        renderTab({ role: "admin" });
        fireEvent.click(add().getByText("Make real"));
        confirm();
        await waitFor(() => expect(error).toHaveBeenCalledOnce());
        expect(error.mock.calls[0]![0]).toContain(
          "no Contribution Profile is picked to save its amount in",
        );
        expect(mutationCalls(create)).toHaveLength(1);
        expect(mutationCalls(amountOf[kind])).toEqual([]);
        expect(success).not.toHaveBeenCalled();
        expect(screen.getByLabelText(control)).toBeInTheDocument();
      },
    );

    it.each(rows)(
      "a $kind that isn't added: no word of an added row, and a retry adds it",
      async ({ create, control, add, confirm }) => {
        setMutationError(create, new Error("refused"));
        renderTab({ role: "admin" });
        fireEvent.click(add().getByText("Make real"));
        confirm();
        // Each control reads "Saving…" until the refusal is in.
        await waitFor(() => expect(screen.queryByText("Saving…")).toBeNull());
        expect(success).not.toHaveBeenCalled();
        expect(error).not.toHaveBeenCalled();
        expect(screen.getByLabelText(control)).toBeInTheDocument();
        setMutationError(create, undefined);
        const again = screen.queryByRole("button", { name: "Create Account" });
        fireEvent.click(again ?? screen.getByText("Make real"));
        await waitFor(() => expect(success).toHaveBeenCalledOnce());
        expect(mutationCalls(create)).toHaveLength(2);
      },
    );

    it("a deduction's save leaves an account's open form alone", async () => {
      renderTab({ role: "admin" });
      const deduction = addDeduction();
      fireEvent.click(addAccount().getByText("Make real"));
      fireEvent.click(deduction.getByText("Make real"));
      await waitFor(() => expect(success).toHaveBeenCalledOnce());
      expect(
        screen.getByRole("button", { name: "Create Account" }),
      ).toBeInTheDocument();
    });
  });

  describe("Make real shows to the access that can save the row", () => {
    it("a viewer: on neither row", () => {
      renderTab({ role: "viewer" });
      expect(addDeduction().queryByText("Make real")).toBeNull();
      expect(addAccount().queryByText("Make real")).toBeNull();
    });

    it("an admin: a deduction and its amount are saved", async () => {
      setMutationResult("paycheck.deductions.create", {
        id: 31,
        deductionName: "New deduction",
      });
      renderTab({ role: "admin" });
      const row = addDeduction();
      fireEvent.change(row.getByRole("spinbutton"), {
        target: { value: "25" },
      });
      fireEvent.click(row.getByText("Make real"));
      expect(mutationCalls("paycheck.deductions.create")).toMatchObject([
        { jobId: 10, deductionName: "New deduction" },
      ]);
      await waitFor(() =>
        expect(screen.queryByLabelText("New deduction name")).toBeNull(),
      );
      expect(
        mutationCalls("contributionProfile.setDeductionActiveFields"),
      ).toEqual([
        { profileId: 4, deductionId: 31, fields: { amountPerPeriod: "25.00" } },
      ]);
      expect(mutationCalledPaths()).toEqual([
        "contributionProfile.setDeductionActiveFields",
        "paycheck.deductions.create",
      ]);
    });

    it("an admin: a contribution account too", () => {
      renderTab({ role: "admin" });
      expect(addAccount().getByText("Make real")).toBeInTheDocument();
    });
  });

  /** One draft of each kind: Priya's salary, the groceries amount and a
   *  hand-added deduction for Priya. */
  const draftEverything = () => {
    fireEvent.change(salaryInput("Priya"), { target: { value: "130000" } });
    fireEvent.click(screen.getByRole("button", { name: "Draft groceries" }));
    fireEvent.click(
      screen.getAllByRole("button", { name: "+ Add deduction" })[0]!,
    );
    expect(screen.getByTestId("groceries-draft")).toHaveTextContent("640");
    expect(screen.getByDisplayValue("New deduction")).toBeInTheDocument();
  };
  const pick = (label: string, id: number) =>
    fireEvent.change(
      screen.getByRole("combobox", { name: `${label} profile` }),
      {
        target: { value: String(id) },
      },
    );

  it("switching the salary profile clears the salary edits and keeps every other draft", () => {
    renderTab();
    draftEverything();
    pick("Salary", 8);

    expect(salaryInput("Priya")).toHaveValue(118000);
    expect(paycheckViews.mock.lastCall![0]).toMatchObject({
      salaryProfileId: 8,
    });
    expect(
      (paycheckViews.mock.lastCall![0] as { sandboxSalaryEntries: unknown })
        .sandboxSalaryEntries,
    ).toEqual({});
    expect(screen.getByTestId("groceries-draft")).toHaveTextContent("640");
    expect(
      screen.getByRole("button", { name: /\(1 edited amount\)/ }),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue("New deduction")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /reset sandbox/i }),
    ).toBeInTheDocument();
  });

  it("switching the budget profile clears the budget amounts and keeps every other draft", () => {
    renderTab();
    draftEverything();
    pick("Budget", 2);

    expect(screen.getByTestId("groceries-draft")).toHaveTextContent("500");
    expect(
      screen.getByRole("button", { name: "Duplicate Profile" }),
    ).toBeInTheDocument();
    expect(salaryInput("Priya")).toHaveValue(130000);
    expect(paycheckViews.mock.lastCall![0]).toMatchObject({
      sandboxSalaryEntries: { "1": { salary: 130000 } },
    });
    expect(screen.getByDisplayValue("New deduction")).toBeInTheDocument();
  });

  it("switching the contribution profile clears no draft", () => {
    renderTab();
    draftEverything();
    pick("Contribution", 5);

    expect(salaryInput("Priya")).toHaveValue(130000);
    expect(paycheckViews.mock.lastCall![0]).toMatchObject({
      contributionProfileId: 5,
      sandboxSalaryEntries: { "1": { salary: 130000 } },
    });
    expect(screen.getByTestId("groceries-draft")).toHaveTextContent("640");
    expect(screen.getByDisplayValue("New deduction")).toBeInTheDocument();
  });

  it("no render pairs a newly picked profile with the old profile's drafts", () => {
    renderTab();
    draftEverything();
    committedPaycheckInputs.length = 0;
    pick("Salary", 8);

    const calls = committedPaycheckInputs.filter(isWhatIf) as {
      salaryProfileId: number;
      sandboxSalaryEntries: unknown;
    }[];
    expect(calls.length).toBeGreaterThan(0);
    for (const opts of calls) {
      expect(opts.salaryProfileId).toBe(8);
      expect(opts.sandboxSalaryEntries).toEqual({});
    }
  });

  it("picks no tax year until one is clicked, and marks the year the paycheck priced on", () => {
    // The chips are the years the paycheck says it can price.
    paycheckViews.mockImplementation((opts: unknown) => ({
      views,
      isLoading: false,
      rawData: {
        taxYear: (opts as { taxYearOverride?: number }).taxYearOverride ?? 2026,
        defaultTaxYear: 2026,
        taxYears: [2027, 2026],
      },
    }));
    const chip = (year: string) => screen.getByRole("radio", { name: year });
    try {
      renderTab();
      const first = committedPaycheckInputs[0] as { taxYearOverride?: number };
      expect(first.taxYearOverride).toBeUndefined();
      expect(chip("2026")).toHaveAttribute("aria-checked", "true");
      expect(screen.queryByText(/Showing 20/)).toBeNull();

      fireEvent.click(chip("2027"));
      expect(paycheckViews.mock.lastCall![0]).toMatchObject({
        taxYearOverride: 2027,
      });
      expect(chip("2027")).toHaveAttribute("aria-checked", "true");
      expect(chip("2026")).toHaveAttribute("aria-checked", "false");
      expect(
        screen.getByText(
          "Showing 2027: its own paychecks, limits and tax tables",
        ),
      ).toBeTruthy();
      // Year to date's real pay is the picked year's too, and says so.
      viewMode = "ytd";
      fireEvent.click(chip("2026"));
      expect(document.body).toHaveTextContent("So far this year:Priya");
      fireEvent.click(chip("2027"));
      expect(document.body).toHaveTextContent("So far in 2027:Priya");
      expect(
        paycheckViews.mock.calls.slice(-2).map(([opts]) => opts),
      ).toMatchObject([{ taxYearOverride: 2027 }, { taxYearOverride: 2027 }]);

      // Picking the default year picks none.
      fireEvent.click(chip("2026"));
      const last = paycheckViews.mock.lastCall![0] as {
        taxYearOverride?: number;
      };
      expect(last.taxYearOverride).toBeUndefined();
    } finally {
      paycheckViews.mockImplementation(() => ({ views, isLoading: false }));
    }
  });

  it("drafts, profile picks, a tax year and Reset sandbox call no save", () => {
    paycheckViews.mockImplementation(() => ({
      views,
      isLoading: false,
      rawData: { taxYear: 2026, defaultTaxYear: 2026, taxYears: [2027, 2026] },
    }));
    try {
      renderTab();
      draftEverything();
      pick("Salary", 8);
      pick("Contribution", 5);
      pick("Budget", 2);
      fireEvent.click(screen.getByRole("radio", { name: "2027" }));
      fireEvent.click(screen.getByRole("button", { name: /reset sandbox/i }));

      expect(salaryInput("Priya")).toHaveValue(118000);
      expect(mutationCalledPaths()).toEqual([]);
    } finally {
      paycheckViews.mockImplementation(() => ({ views, isLoading: false }));
    }
  });
});
