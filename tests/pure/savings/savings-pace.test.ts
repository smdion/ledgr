/** Saved this year at today's setup. Invented figures only. */
import { describe, it, expect } from "vitest";
import {
  type PaceAccountInput,
  savingsPace,
} from "@/lib/pure/savings/savings-pace";

// A $26,000-a-year setup, $6,000 of it still to come this year.
const plan = { yearly: 26_000, remaining: 6_000 };

const latest = (verdict: "matches" | "differs" | "none") => ({
  verdict,
  deposit: verdict === "none" ? null : { day: "2026-03-13", amount: 1_000 },
  expected: 1_000,
});

const account = (over: Partial<PaceAccountInput>): PaceAccountInput => ({
  performanceAccountId: 1,
  label: "Alex 401k (Example)",
  recorded: 0,
  estimated: 0,
  latest: latest("matches"),
  plan,
  paidThisYear: true,
  ...over,
});
/** The pace of accounts alone, with every contribution linked to one. */
const pace = (...accounts: PaceAccountInput[]) => savingsPace(accounts, 0);

describe("savingsPace", () => {
  it("is on pace when the latest contribution matches today's setup, whatever was saved earlier", () => {
    // Saved less earlier in the year under an old setup Ledgr has no record of.
    const [r] = pace(account({ recorded: 15_000 })).accounts;
    expect(r).toMatchObject({
      saved: 15_000,
      estimated: 0,
      planYear: 26_000,
      yearEnd: 21_000,
      status: "on_pace",
    });
  });

  it("counts the plan since the last record as saved, and says how much it is", () => {
    const [r] = pace(account({ recorded: 15_000, estimated: 1_000 })).accounts;
    expect(r).toMatchObject({
      saved: 16_000,
      estimated: 1_000,
      yearEnd: 22_000,
    });
  });

  it("flags a latest contribution that differs, or none arriving", () => {
    const statusOf = (verdict: "differs" | "none") =>
      pace(account({ recorded: 9_000, latest: latest(verdict) })).accounts[0]!
        .status;
    expect(statusOf("differs")).toBe("differs");
    expect(statusOf("none")).toBe("no_recent");
  });

  it("is estimated with no transactions to check, and met on recorded money alone", () => {
    const statusOf = (over: Partial<PaceAccountInput>) =>
      pace(account({ latest: null, ...over })).accounts[0]!.status;
    expect(statusOf({ estimated: 500 })).toBe("estimated");
    expect(statusOf({ recorded: 26_000 })).toBe("met");
    expect(statusOf({ recorded: 25_500, estimated: 500 })).toBe("estimated");
  });

  it("totals the accounts a contribution pays into, with or without a plan left", () => {
    const r = pace(
      account({ recorded: 20_000 }),
      // An ended job's account: money in, no plan.
      account({ performanceAccountId: 2, plan: null, recorded: 7_000 }),
      // No contribution pays into this one.
      account({
        performanceAccountId: 3,
        plan: null,
        paidThisYear: false,
        recorded: 900,
      }),
    );
    expect(r.total).toMatchObject({
      saved: 27_000,
      planYear: 26_000,
      yearEnd: 33_000,
      status: "on_pace",
    });
    expect(r.accounts).toHaveLength(3);
  });

  it("adds contributions linked to no account to the saved total, as an estimate", () => {
    const r = savingsPace([account({ recorded: 20_000 })], 1_800);
    expect(r.total).toMatchObject({ saved: 21_800, estimated: 1_800 });
    expect(r.accounts.map((a) => a.saved)).toEqual([20_000]);
  });

  it("keeps accounts with savings but no plan, and drops empty ones", () => {
    const r = pace(
      account({ performanceAccountId: 2, plan: null, recorded: 7_000 }),
      account({ performanceAccountId: 3, plan: null }),
    );
    expect(r.accounts.map((a) => [a.performanceAccountId, a.status])).toEqual([
      [2, "no_plan"],
    ]);
  });

  it("totals the household; on pace only when every checked account is", () => {
    const r = pace(
      account({ recorded: 20_000 }),
      account({
        performanceAccountId: 2,
        plan: { yearly: 6_000, remaining: 1_000 },
        latest: null,
        estimated: 2_000,
      }),
    );
    expect(r.total).toMatchObject({
      saved: 22_000,
      estimated: 2_000,
      planYear: 32_000,
      yearEnd: 29_000,
      status: "on_pace",
    });
    expect(
      pace(
        account({}),
        account({ performanceAccountId: 2, latest: latest("differs") }),
      ).total.status,
    ).toBe("differs");
  });
});
