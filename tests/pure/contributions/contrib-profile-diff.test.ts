import { describe, it, expect } from "vitest";
import {
  diffContributionProfileSwap,
  type DiffAccount,
} from "@/lib/pure/contributions/contrib-profile-diff";

/** An account's own row holds its match, never a value or method. */
const account = (overrides: Partial<DiffAccount> = {}): DiffAccount => ({
  id: 1,
  accountName: "Alex 401k",
  live: { employerMatchType: "none", autoMaximize: false, isActive: true },
  ...overrides,
});

const percent = (contributionValue: string) => ({
  contributionValue,
  contributionMethod: "percent_of_salary",
});

const DIFFERENT_TERMS =
  "with a different method, match or auto-maximize setting";

describe("diffContributionProfileSwap", () => {
  it("produces no lines when neither profile touches the account", () => {
    expect(diffContributionProfileSwap({}, {}, [account()])).toEqual([]);
  });

  it.each([
    ["the same value", { contributionValue: "14" }],
    ["the same value written differently", percent("14.00")],
    [
      "only another custom display name (cosmetic)",
      { contributionValue: "14", displayNameCustom: "My 401k" },
    ],
  ])("produces no lines when both profiles set %s", (_what, outgoing) => {
    expect(
      diffContributionProfileSwap(
        { "1": outgoing },
        { "1": { contributionValue: "14" } },
        [account()],
      ),
    ).toEqual([]);
  });

  it("shows a direct value change when both profiles touch the account", () => {
    expect(
      diffContributionProfileSwap(
        { "1": percent("14") },
        { "1": percent("20") },
        [account()],
      ),
    ).toEqual(["Alex 401k: 14% → 20%"]);
  });

  it("a value the incoming profile doesn't set reads as not set, account by account", () => {
    expect(
      diffContributionProfileSwap(
        {
          "1": percent("14"),
          "2": { contributionValue: "500", contributionMethod: "fixed_annual" },
        },
        {},
        [account(), account({ id: 2, accountName: "Alex IRA" })],
      ),
    ).toEqual(["Alex 401k: 14% → not set", "Alex IRA: $500.00 → not set"]);
  });

  it("does not fire for an account neither profile's map even mentions", () => {
    expect(
      diffContributionProfileSwap({ "2": { contributionValue: "500" } }, {}, [
        account({ id: 1 }),
      ]),
    ).toEqual([]);
  });
});

describe("diffContributionProfileSwap — an account that contributes nothing", () => {
  const disabled = { ...percent("10"), isActive: false };

  it("excluded in the active profile, and set in the incoming one", () => {
    expect(
      diffContributionProfileSwap({ "1": disabled }, { "1": percent("10") }, [
        account(),
      ]),
    ).toEqual(["Alex 401k: excluded → 10%"]);
  });

  it("excluded by the incoming profile", () => {
    expect(
      diffContributionProfileSwap({ "1": percent("10") }, { "1": disabled }, [
        account(),
      ]),
    ).toEqual(["Alex 401k: 10% → excluded"]);
  });

  it.each([
    ["excluded, then not set", disabled, undefined],
    ["excluded in both", disabled, { ...disabled, contributionValue: "4" }],
    [
      "a match with no value, then no entry",
      { employerMatchValue: "75" },
      undefined,
    ],
  ])("no line for nothing on both sides: %s", (_what, outgoing, incoming) => {
    expect(
      diffContributionProfileSwap(
        { "1": outgoing },
        incoming ? { "1": incoming } : {},
        [account()],
      ),
    ).toEqual([]);
  });

  it("no line for an account that is itself inactive", () => {
    expect(
      diffContributionProfileSwap(
        { "1": percent("14") },
        { "1": percent("20") },
        [account({ live: { isActive: false } })],
      ),
    ).toEqual([]);
  });
});

describe("diffContributionProfileSwap — the employer match", () => {
  const matched = account({
    live: {
      employerMatchType: "percent_of_contribution",
      employerMatchValue: "50.00",
      employerMatchRate: "0.500000",
      autoMaximize: false,
      isActive: true,
    },
  });

  it.each([
    ["its value alone", { employerMatchValue: "50" }],
    ["its rate alone", { employerMatchRate: "0.5" }],
    [
      "every setting",
      {
        employerMatchType: "percent_of_contribution" as const,
        employerMatchValue: "50",
        employerMaxMatchPct: "0",
        autoMaximize: false,
      },
    ],
  ])("an entry that repeats the account's own is no change: %s", (_, own) => {
    expect(
      diffContributionProfileSwap(
        { "1": { ...percent("8"), ...own } },
        { "1": percent("8") },
        [matched],
      ),
    ).toEqual([]);
  });

  it("the same value, written differently, with another match says what differs", () => {
    expect(
      diffContributionProfileSwap(
        { "1": percent("8") },
        { "1": { ...percent("8.00"), employerMatchValue: "100" } },
        [matched],
      ),
    ).toEqual([`Alex 401k: 8% → 8%, ${DIFFERENT_TERMS}`]);
  });

  it("the same dollars by another method says what differs", () => {
    const dollars = (contributionMethod: string) => ({
      "1": { contributionValue: "100", contributionMethod },
    });
    expect(
      diffContributionProfileSwap(
        dollars("fixed_monthly"),
        dollars("fixed_annual"),
        [matched],
      ),
    ).toEqual([`Alex 401k: $100.00 → $100.00, ${DIFFERENT_TERMS}`]);
  });
});

describe("diffContributionProfileSwap — taken from bonus checks", () => {
  it("a fromBonus difference is a line; absent and false are the same", () => {
    expect(
      diffContributionProfileSwap(
        { "1": { ...percent("8"), fromBonus: true } },
        { "1": percent("8") },
        [account()],
      ),
    ).toEqual(["Alex 401k: 8% + bonus checks → 8%"]);
    expect(
      diffContributionProfileSwap(
        { "1": { ...percent("8"), fromBonus: false } },
        { "1": percent("8") },
        [account()],
      ),
    ).toEqual([]);
  });
});

describe("diffContributionProfileSwap — Roth IRA route", () => {
  it("a route difference is a line; absent and direct are the same", () => {
    const value = {
      contributionValue: "625",
      contributionMethod: "fixed_monthly",
    };
    expect(
      diffContributionProfileSwap(
        { "1": { ...value, rothRoute: "backdoor" } },
        { "1": value },
        [account({ accountName: "Alex Roth IRA" })],
      ),
    ).toEqual(["Alex Roth IRA: $625.00 via backdoor → $625.00"]);
    expect(
      diffContributionProfileSwap(
        { "1": { ...value, rothRoute: "direct" } },
        { "1": value },
        [account()],
      ),
    ).toEqual([]);
  });
});
