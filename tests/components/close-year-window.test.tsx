/** The "Close <year>" window: its four steps before and after Dec 31, and what each saves. */
import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
import {
  mutationCalls,
  queryOptions,
  resetTrpcMock,
  setMutationResult,
  setMutationState,
  setQuery,
} from "./trpc-mock";
import { planVerdictReadingFor } from "../fixtures/plan-verdict-reading";
import { recordedVerdict } from "@/lib/pure/net-worth/year-close-record";
import { TooltipProvider } from "@/components/ui/tooltip";
import { CloseYearWindow } from "@/components/performance/close-year-window";
import type { AccountRow } from "@/components/performance/types";
import type { Permission } from "@/lib/config/permissions";

const found = {
  cash: 24000,
  cashFetchedOn: null,
  houseValue: 400000,
  mortgageBalance: 180000,
  otherAssets: 12000,
  otherLiabilities: 3500,
  missing: { cashAccounts: 0, creditCards: 0 },
  income: {
    estimate: 105000,
    known: [{ name: "Alex", amount: 105000 }],
    missing: [] as string[],
  },
  loanNotes: [],
};

const account: AccountRow = {
  id: 5,
  institution: "Example Funds",
  accountLabel: "Alex 401k (Example Funds)",
  label: null,
  ownerName: "Alex",
  ownerPersonId: 1,
  partsOwner: null,
  beginningBalance: 150000,
  totalContributions: 12000,
  yearlyGainLoss: 16000,
  endingBalance: 178000,
  annualReturnPct: 0.1,
  employerContributions: 3000,
  fees: 0,
  distributions: 0,
  rollovers: 0,
  parentCategory: "Retirement",
  accountType: "401k",
  subType: null,
  isActive: true,
  performanceAccountId: 3,
  displayOrder: 1,
  year: 2026,
  contributionBasis: null,
  conversionBasis: null,
  latestConversionYear: null,
  checks: [],
  estimatedFields: [],
};

/** The year's last snapshot, saved on `date`. */
const snapshotOn = (date: string) =>
  setQuery("netWorth.portfolioSnapshots.getLatest", {
    snapshot: { id: 1, snapshotDate: date },
    accounts: [
      {
        institution: "Example Funds",
        taxType: "preTax",
        accountType: "401k",
        subType: null,
        label: null,
        amount: "178000",
        ownerPersonId: 1,
        performanceAccountId: 3,
      },
    ],
  });

const show = ({
  year = 2026,
  accounts = [account],
  permissions = ["performance", "portfolio"],
}: {
  year?: number;
  accounts?: AccountRow[];
  permissions?: Permission[];
} = {}) => {
  const onClose = vi.fn();
  renderWithApp(
    <TooltipProvider>
      <CloseYearWindow
        year={year}
        annualRows={[]}
        accountRows={accounts}
        onClose={onClose}
      />
    </TooltipProvider>,
    { name: "Alex", role: "viewer", permissions },
  );
  return onClose;
};
const dialog = () => screen.getByRole("dialog");
const button = (name: string) => screen.getByRole("button", { name });
const click = (name: string) =>
  act(async () => void fireEvent.click(button(name)));
const stepNow = () =>
  document.querySelector('[aria-current="step"]')?.textContent;
const january = new Date(2027, 0, 8, 12);
const december = new Date(2026, 11, 20, 12);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: january });
  localStorage.clear();
  setQuery("performance.getYearCloseFigures", found);
  setQuery("performance.performanceAccounts.list", [
    { id: 3, isActive: true, accountLabel: "401k", accountType: "401k" },
  ]);
  setQuery("people.list", [{ id: 1, name: "Alex" }]);
  // A past day's snapshot is not sent to the budget app or read from it.
  setMutationResult("netWorth.portfolioSnapshots.create", {
    apiSyncResult: { pushed: false, accountsPushed: 0 },
    apiPullResult: { pulled: 0 },
  });
  snapshotOn("2026-11-30");
});
afterEach(() => {
  cleanup();
  resetTrpcMock();
  vi.useRealTimers();
});

describe("step 1, in January", () => {
  it("takes Dec 31's balances and saves them as that day's snapshot", async () => {
    show();
    expect(stepNow()).toBe("1 Balances");
    expect(dialog()).toHaveTextContent(
      "Enter what each account held on December 31, 2026. Your statements show it.",
    );
    expect(dialog()).not.toHaveTextContent("isn't over yet");
    expect(screen.queryByLabelText("Snapshot Date")).toBeNull();
    await click("Save and continue");
    expect(
      mutationCalls("netWorth.portfolioSnapshots.create")[0],
    ).toMatchObject({
      snapshotDate: "2026-12-31",
      accounts: [{ amount: "178000", performanceAccountId: 3 }],
    });
    expect(stepNow()).toBe("2 Money in and out");
  });

  it("is passed when Dec 31 is saved already, and Back shows what was saved", async () => {
    snapshotOn("2026-12-31");
    show();
    expect(stepNow()).toBe("2 Money in and out");
    await click("Back");
    expect(dialog()).toHaveTextContent(
      "You already saved balances for December 31, 2026: $178,000.00 in total.",
    );
    expect(screen.queryByRole("spinbutton")).toBeNull();
  });

  it("can be passed with no snapshot at all, or no permission to save one", async () => {
    setQuery("netWorth.portfolioSnapshots.getLatest", null);
    show();
    expect(dialog()).toHaveTextContent("no earlier snapshot to start from");
    await click("Continue");
    expect(stepNow()).toBe("2 Money in and out");
    cleanup();

    snapshotOn("2026-11-30");
    show({ permissions: ["performance"] });
    expect(dialog()).toHaveTextContent(
      "You don't have permission to save balances.",
    );
    expect(button("Continue")).toBeEnabled();
  });

  it("says a closed account counts as $0", () => {
    setQuery("performance.performanceAccounts.list", [
      { id: 3, isActive: false, accountLabel: "401k", accountType: "401k" },
    ]);
    show();
    expect(dialog()).toHaveTextContent(
      "An account marked closed counts as $0. If it held money on December 31, reopen it",
    );
  });
});

describe("step 1, before Dec 31", () => {
  beforeEach(() => void vi.setSystemTime(december));
  const WARNING =
    "2026 isn't over yet. If you close it now, today's balances become its ending balances, and 2027 starts from them.";

  it("says the year isn't over, and dates the balances today", async () => {
    show();
    expect(dialog()).toHaveTextContent(WARNING);
    expect(dialog()).toHaveTextContent(
      "Enter what each account holds today, December 20, 2026.",
    );
    await click("Save and continue");
    expect(
      mutationCalls("netWorth.portfolioSnapshots.create")[0],
    ).toMatchObject({ snapshotDate: "2026-12-20" });
  });

  it("opens first even when today's balances are saved", () => {
    snapshotOn("2026-12-20");
    show();
    expect(stepNow()).toBe("1 Balances");
    expect(dialog()).toHaveTextContent(WARNING);
    expect(dialog()).toHaveTextContent(
      "You already saved balances for December 20, 2026",
    );
  });

  it("a year that hasn't started can't be gone on with, only closed", () => {
    show({ year: 2027, accounts: [{ ...account, year: 2027 }] });
    expect(stepNow()).toBe("1 Balances");
    expect(dialog()).toHaveTextContent(
      "2027 hasn't started yet. Close it after December 31, 2027.",
    );
    expect(screen.queryByRole("spinbutton")).toBeNull();
    expect(dialog()).not.toHaveTextContent("already saved");
    expect(screen.getAllByRole("button")).toEqual([
      button("Close window"),
      button("Cancel"),
    ]);
  });
});

describe("step 2", () => {
  beforeEach(() => snapshotOn("2026-12-31"));

  it("saves the account rows and goes on", async () => {
    show();
    expect(dialog()).toHaveTextContent(
      "Check what went into and came out of each account in 2026.",
    );
    await click("Save and continue");
    expect(mutationCalls("performance.batchUpdateAccounts")).toHaveLength(1);
    expect(stepNow()).toBe("3 Cash, home and debts");
  });

  it("can be passed when the year has no open account", async () => {
    show({ accounts: [] });
    expect(dialog()).toHaveTextContent("No open accounts in 2026.");
    await click("Continue");
    expect(stepNow()).toBe("3 Cash, home and debts");
  });
});

describe("steps 3 and 4", () => {
  beforeEach(() => snapshotOn("2026-12-31"));
  const toStep3 = async () => {
    const onClose = show({ accounts: [] });
    await click("Continue");
    return onClose;
  };
  const box = (name: string | RegExp) => screen.getByRole("textbox", { name });
  const type = (name: string | RegExp, value: string) =>
    fireEvent.change(box(name), { target: { value } });

  it("closes with the figures shown, typed commas and all", async () => {
    const onClose = await toStep3();
    type("Cash", "1,200");
    await click("Continue");
    expect(stepNow()).toBe("4 Review and close");
    expect(dialog()).toHaveTextContent("$1,200.00");
    // 1,200 + 400,000 + 12,000 - 180,000 - 3,500
    expect(dialog()).toHaveTextContent("$229,700.00");
    await click("Close 2026");
    expect(mutationCalls("performance.finalizeYear")).toEqual([
      {
        year: 2026,
        figures: {
          cash: "1200",
          houseValue: "400000.00",
          otherLiabilities: "3500.00",
          grossIncome: "105000.00",
        },
      },
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("a blank income isn't known, and a typed 0 is $0", async () => {
    await toStep3();
    type(/gross income/, " ");
    await click("Continue");
    expect(dialog()).toHaveTextContent("Gross income: not recorded");
    await click("Back");
    type(/gross income/, "0");
    await click("Continue");
    expect(dialog()).toHaveTextContent("Gross income: $0.00");
  });

  it("names each box that isn't a number, and waits for it", async () => {
    await toStep3();
    type("Cash", "");
    type("Other debts", "12k");
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Not a number: Cash, Other debts",
    );
    expect(button("Continue")).toBeDisabled();
  });

  it("says whose pay is missing, and leaves the income blank", async () => {
    setQuery("performance.getYearCloseFigures", {
      ...found,
      income: {
        estimate: null,
        known: [{ name: "Alex", amount: 105000 }],
        missing: ["Sam"],
      },
    });
    await toStep3();
    expect(dialog()).toHaveTextContent(
      "Ledgr has $105,000 for Alex, but no 2026 pay for Sam. Enter the total if you know it.",
    );
    expect(box(/gross income/)).toHaveValue("");
    await click("Continue");
    expect(button("Close 2026")).toBeEnabled();
  });

  it("shows the mortgage, with nothing to edit", async () => {
    await toStep3();
    expect(dialog()).toHaveTextContent("$180,000.00");
    expect(screen.queryByRole("textbox", { name: "Mortgage" })).toBeNull();
    expect(screen.getAllByRole("textbox")).toHaveLength(4);
  });

  it("counts the linked accounts its figures leave out, and still closes", async () => {
    setQuery("performance.getYearCloseFigures", {
      ...found,
      cashFetchedOn: "2027-01-03",
      missing: { cashAccounts: 2, creditCards: 1 },
    });
    await toStep3();
    expect(dialog()).toHaveTextContent(
      "From your budget app, last updated January 3, 2027.",
    );
    expect(dialog()).toHaveTextContent(
      "2 linked cash accounts aren't in your budget app's list",
    );
    expect(dialog()).toHaveTextContent(
      "1 linked credit card isn't in your budget app's list",
    );
    await click("Continue");
    expect(button("Close 2026")).toBeEnabled();
  });

  it("stays open while the year is being closed", async () => {
    setMutationState("performance.finalizeYear", { isPending: true });
    const onClose = await toStep3();
    await click("Continue");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(button("Close window")).toBeDisabled();
    expect(button("Back")).toBeDisabled();
    expect(button("Closing...")).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("step 4, the Simulation's run in the year's record", () => {
  const PATH = "projection.readings.getPlanVerdict";
  const LINE = "The Simulation hasn't run on these balances";
  const answer = (successRate?: number) => ({
    ...planVerdictReadingFor(undefined, successRate),
    notes: [] as string[],
    run: { status: "notRun" as const },
    readAt: "2027-01-08T12:00:00Z",
  });
  const notRun = answer();
  beforeEach(() => snapshotOn("2026-12-31"));
  const toStep4 = async (year = 2026) => {
    const onClose = show({
      year,
      accounts: [],
      permissions: ["performance"],
    });
    // A year other than the snapshot's opens on step 1.
    if (year !== 2026) await click("Continue");
    await click("Continue");
    await click("Continue");
    expect(stepNow()).toBe("4 Review and close");
    return onClose;
  };

  it("says the record will say not run, and links to the run in a new tab", async () => {
    setQuery(PATH, notRun);
    // The line shows exactly when the record would say not run.
    expect(recordedVerdict(notRun, notRun.run)).toMatchObject({
      simulation: { absent: "notRun" },
    });
    await toStep4();
    expect(dialog()).toHaveTextContent(
      `${LINE} and settings, so 2026's record will say it wasn't run.`,
    );
    const link = screen.getByRole("link", {
      name: "Run it on the Retirement page (opens in a new tab)",
    });
    expect(link).toHaveAttribute("href", "/retirement");
    expect(link).toHaveAttribute("target", "_blank");
    expect(button("Close 2026")).toBeEnabled();
  });

  it("asks again on coming back to the tab", async () => {
    setQuery(PATH, notRun);
    await toStep4();
    expect(queryOptions(PATH).at(-1)).toMatchObject({
      enabled: true,
      staleTime: 0,
      refetchOnWindowFocus: "always",
    });
  });

  it("says it for the year in progress too", async () => {
    vi.setSystemTime(december);
    setQuery(PATH, notRun);
    show({ accounts: [] });
    await click("Continue");
    await click("Continue");
    await click("Continue");
    expect(dialog()).toHaveTextContent(LINE);
  });

  it.each([
    ["it has run", answer(0.93)],
    [
      "the Simulation isn't set up",
      {
        ...notRun,
        simulated: {
          absent: "notConfigured" as const,
          why: "no_glide_path" as const,
        },
      },
    ],
    [
      "the plan isn't set up",
      {
        ...notRun,
        baseline: { absent: "notConfigured" as const, why: null },
      },
    ],
    ["there is no answer", null],
  ])("says nothing when %s", async (_, reading) => {
    setQuery(PATH, reading && { ...notRun, ...reading });
    await toStep4();
    expect(dialog()).not.toHaveTextContent(LINE);
    expect(button("Close 2026")).toBeEnabled();
  });

  it("says nothing for a year that gets no record", async () => {
    setQuery(PATH, notRun);
    await toStep4(2025);
    expect(dialog()).not.toHaveTextContent(LINE);
    expect(queryOptions(PATH).at(-1)).toMatchObject({ enabled: false });
  });
});

it("Escape closes it, and a click outside doesn't lose what it holds", () => {
  const onClose = show();
  fireEvent.click(screen.getByRole("presentation"));
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.keyDown(document, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
});
