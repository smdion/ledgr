/**
 * A saved percent, account, deduction or plan setting refreshes every query. Most queries read the
 * active profiles without naming them, so a list of queries to refresh left some out: the
 * Dashboard's "Saved so far this year" kept the old plan after a changed percent.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act } from "@testing-library/react";
import { useContributionAccountsMutations } from "@/components/contributions/use-contribution-accounts-mutations";
import {
  inlineEditorCommits,
  useInlineEditorState,
} from "@/components/profiles/contribution/use-inline-editor";
import { useProfileManagerState } from "@/components/profiles/contribution/use-profile-manager-state";
import { useRetirementBudget } from "@/components/profiles/retirement/use-retirement-budget";
import { renderHookWithApp } from "../helpers/render-with-app";
import {
  mutationCalledPaths,
  resetTrpcMock,
  setMutationResult,
  setQuery,
  utilsCalledPaths,
} from "../components/trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetTrpcMock();
  setQuery("contributionProfile.list", [{ id: 1, isActive: true }]);
  setMutationResult("contributionProfile.setAccountActiveFields", {
    limitWarning: null,
  });
  setMutationResult("contributionProfile.update", { limitWarning: null });
});

const ADMIN = { role: "admin" } as const;

/** Runs one save, and checks that it is the save named and that it refreshes everything. */
function refreshesEverything(path: string, save: () => void) {
  act(save);
  expect(mutationCalledPaths()).toEqual([path]);
  expect(utilsCalledPaths()).toEqual(["invalidate"]);
}

describe("Profiles → Contributions", () => {
  const editor = () =>
    renderHookWithApp(() => useInlineEditorState(1), ADMIN).result;
  const commits = () => {
    const { current } = editor();
    return inlineEditorCommits({
      ...current,
      profile: { contributionActiveFields: {} } as never,
      profileId: 1,
    });
  };

  it("a changed percent", () => {
    const { patchAccount } = commits();
    refreshesEverything("contributionProfile.setAccountActiveFields", () =>
      patchAccount(5, { contributionValue: "12" }),
    );
  });

  it("a changed deduction amount", () => {
    const { patchDeduction } = commits();
    refreshesEverything("contributionProfile.setDeductionActiveFields", () =>
      patchDeduction(5, { amountPerPeriod: "250.00" }),
    );
  });

  it("a deduction that turns post-tax", () => {
    const { current } = editor();
    refreshesEverything("paycheck.deductions.update", () =>
      current.patchDeductionRecord(
        { id: 5, jobId: 2, deductionName: "Dental" } as never,
        { isPretax: false },
      ),
    );
  });

  it("a new deduction", () => {
    const { current } = editor();
    refreshesEverything("paycheck.deductions.create", () =>
      current.createDeduction.mutate({} as never),
    );
  });

  it("an account restored as a funding target", () => {
    const { current } = editor();
    refreshesEverything("contribution.accounts.setActive", () =>
      current.setAccountActive!.mutate({ id: 5, isActive: true }),
    );
  });

  it("a new account", () => {
    const { result } = renderHookWithApp(() => useProfileManagerState(), ADMIN);
    refreshesEverything("contribution.accounts.create", () =>
      result.current.createContributionAccount.mutate({} as never),
    );
  });
});

describe("Contributions", () => {
  const page = () =>
    renderHookWithApp(
      () =>
        useContributionAccountsMutations({
          allContribs: [],
          activeContributionProfileId: 1,
        }),
      ADMIN,
    ).result.current;

  it("a match changed in the active profile", () => {
    const { handleContribUpdate } = page();
    refreshesEverything("contributionProfile.setAccountActiveFields", () =>
      handleContribUpdate({ id: 5 } as never, { employerMatchValue: "50" }),
    );
  });

  it("an account's own field", () => {
    const { handleContribUpdate } = page();
    refreshesEverything("contribution.accounts.update", () =>
      handleContribUpdate({ id: 5 } as never, { isActive: false }),
    );
  });

  it("a tracked account's field", () => {
    const { handlePerfUpdate } = page();
    refreshesEverything("performance.performanceAccounts.update", () =>
      handlePerfUpdate({ id: 5 } as never, { parentCategory: "Portfolio" }),
    );
  });

  it.each([
    ["createContributionMut", "contribution.accounts.create"],
    ["createPerfMut", "performance.performanceAccounts.create"],
    ["deletePerfMut", "performance.performanceAccounts.delete"],
    ["updatePortfolioAccountMut", "netWorth.portfolioSnapshots.updateAccount"],
    ["createPortfolioAccountMut", "netWorth.portfolioSnapshots.createAccount"],
  ] as const)("%s", (name, path) => {
    const mutation = page()[name];
    refreshesEverything(path, () => mutation.mutate({} as never));
  });
});

it("Profiles → Retirement: a changed FI rate", () => {
  const { result } = renderHookWithApp(
    () => useRetirementBudget({ settings: { profileId: 1 } } as never, vi.fn()),
    ADMIN,
  );
  refreshesEverything("retirement.retirementProfiles.update", () =>
    result.current.setFiRate("0.035"),
  );
});
