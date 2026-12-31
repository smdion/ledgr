import { describe, it, expect } from "vitest";
import {
  evaluateMilestones,
  type MilestoneInput,
} from "@/lib/pure/advice/milestones/milestones";
import { owesMortgage } from "@/lib/pure/advice/milestones/housing";
import { makeInput, makeYear } from "../../../fixtures/milestones";
import { byId, run } from "./milestones-helpers";

describe("saving, safety and home", () => {
  it("savings rate says what closes the gap to 25%", () => {
    const r = byId(run(), "savingsRate");
    expect(r.status).toBe("behind");
    // 25% of 150k = 37.5k; saved 33k → 375/mo
    expect(r.nextStep).toBe(
      "Save $375.00 more a month to reach a 25% savings rate — Pat 401k has $8,500.00 of IRS room this year",
    );
  });

  it("emergency fund: reached at 3 months, alert under 1", () => {
    expect(byId(run({ efundMonths: 3 }), "emergencyFund").status).toBe(
      "reached",
    );
    expect(byId(run({ efundMonths: 4 }), "emergencyFund").note).toBe(
      "6 months is fully stocked",
    );
    expect(byId(run({ efundMonths: 0.5 }), "emergencyFund")).toMatchObject({
      status: "behind",
      alert: true,
    });
    expect(byId(run({ efundMonths: null }), "emergencyFund").status).toBe(
      "unknown",
    );
  });

  it("emergency fund with $0 essentials prompts for essentials, not a goal (H6)", () => {
    const noGoal = byId(run({ efundMonths: null }), "emergencyFund");
    expect(noGoal.headline).toBe("Set up an emergency fund goal");
    const r = byId(
      run({ efundMonths: null, efundEssentialMonthly: 0 }),
      "emergencyFund",
    );
    expect(r.status).toBe("unknown");
    expect(r.headline).toBe(
      "Set your essential expenses to measure the emergency fund",
    );
  });

  it("protection checklist is due in your 40s", () => {
    expect(byId(run(), "protection").status).toBe("onTrack");
    const input = makeInput();
    input.years[2] = { ...input.years[2]!, age: 42 };
    expect(byId(evaluateMilestones(input), "protection").status).toBe("behind");
    expect(
      byId(
        run({
          checklist: { will: true, termLife: true, healthDirective: true },
        }),
        "protection",
      ).status,
    ).toBe("reached");
  });

  it("a household at its FI target is self-insured: term life leaves the list", () => {
    const at = (fiProgress: number) => {
      const input = makeInput({
        checklist: { will: true, healthDirective: true },
      });
      input.years[2] = { ...input.years[2]!, age: 45, fiProgress };
      return byId(evaluateMilestones(input), "protection");
    };
    expect(at(1.1)).toMatchObject({
      status: "reached",
      headline: "2 of 2 done: wills, health-care directives",
      note: "Term life insurance isn't needed: investments have reached the FI target, so the household is self-insured",
      nextStep: null,
    });
    expect(at(0.9)).toMatchObject({
      status: "behind",
      headline:
        "2 of 3 done: wills, term life insurance, health-care directives",
      note: null,
    });
  });

  it("term life is asked unless the household ticks that no one depends on its income", () => {
    const protectionWith = (noDependants: boolean | undefined) => {
      const input = makeInput({
        checklist: { will: true, healthDirective: true, noDependants },
      });
      input.years[2] = { ...input.years[2]!, age: 45, fiProgress: 0.5 };
      return byId(evaluateMilestones(input), "protection");
    };
    expect(protectionWith(true)).toMatchObject({
      status: "reached",
      headline: "2 of 2 done: wills, health-care directives",
      note: "Term life insurance isn't needed: no one depends on your income",
      nextStep: null,
    });
    for (const unticked of [false, undefined])
      expect(protectionWith(unticked)).toMatchObject({
        status: "behind",
        headline:
          "2 of 3 done: wills, term life insurance, health-care directives",
        note: null,
      });
  });

  it("3/5/25 housing bands", () => {
    const at = (cost: number) =>
      byId(
        run({
          mortgage: {
            active: true,
            monthlyHousingCost: cost,
            payoffYear: 2045,
          },
        }),
        "housing",
      ).status;
    expect(at(2_500)).toBe("reached"); // 20%
    expect(at(3_500)).toBe("onTrack"); // 28%
    expect(at(4_000)).toBe("behind"); // 32%
    expect(byId(run({ mortgage: null }), "housing").status).toBe("unknown");
  });

  it("a mortgage is owed while the loan is active or the year carries a balance", () => {
    const now = makeYear({ mortgageBalance: 0 });
    expect(owesMortgage(makeInput(), now)).toBe(true);
    expect(owesMortgage(makeInput({ mortgage: null }), now)).toBe(false);
    const owed = makeYear({ mortgageBalance: 1 });
    expect(owesMortgage(makeInput({ mortgage: null }), owed)).toBe(true);
  });

  it("a balance still owed is never read as paid off", () => {
    // Loan details missing, but the year's figures still carry a balance.
    const results = run({ mortgage: null });
    expect(byId(results, "paidOffHome").status).not.toBe("reached");
    expect(byId(results, "foo9").status).toBe("onTrack");
  });

  it("housing and paid-off home agree when a balance has no active loan", () => {
    const results = run({ mortgage: null });
    // Not "No mortgage on file" while the paid-off row says one is owed.
    expect(byId(results, "housing").headline).toBe(
      "Set up the mortgage to judge this",
    );
    expect(byId(results, "paidOffHome").status).not.toBe("reached");
  });

  it("paid-off home by 60", () => {
    expect(byId(run(), "paidOffHome")).toMatchObject({
      status: "onTrack",
      expectedAge: 54,
    });
    expect(
      byId(
        run({
          mortgage: {
            active: true,
            monthlyHousingCost: 2_500,
            payoffYear: 2056,
          },
        }),
        "paidOffHome",
      ).status,
    ).toBe("behind");
    const input = makeInput({
      mortgage: { active: false, monthlyHousingCost: 0, payoffYear: null },
    });
    input.years[2] = { ...input.years[2]!, mortgageBalance: 0 };
    expect(byId(evaluateMilestones(input), "paidOffHome")).toMatchObject({
      status: "reached",
      reachedYear: 2026,
    });
    expect(byId(evaluateMilestones(input), "housing").headline).toBe(
      "Mortgage paid off",
    );
  });

  it("a household that never had a mortgage has none on file", () => {
    const input = makeInput({ mortgage: null });
    input.years = input.years.map((y) => ({ ...y, mortgageBalance: 0 }));
    const results = evaluateMilestones(input);
    expect(byId(results, "housing").headline).toBe("No mortgage on file");
    expect(byId(results, "paidOffHome").headline).toBe("No mortgage on file");
  });
});

describe("save your raises (60/40)", () => {
  const raise = (year: number, share: number, estimated = false) => ({
    year,
    raise: 10_000,
    savingChange: share * 10_000,
    share,
    estimated,
  });

  it("judged on the latest raise, with every raise counted in the note", () => {
    const r = byId(
      run({ raises: [raise(2023, 0.8), raise(2024, 0.6)] }),
      "saveRaises",
    );
    expect(r.status).toBe("reached");
    expect(r.reachedYear).toBe(2024);
    expect(r.headline).toBe("Saved 60% of the 2024 raise");
    expect(r.note).toBe("2 of 2 raises at 60% or more");
    expect(r.impact).toBeNull();
  });

  it("behind: the yearly amount that closes the gap", () => {
    const r = byId(run({ raises: [raise(2024, 0.2, true)] }), "saveRaises");
    expect(r.status).toBe("behind");
    expect(r.nextStep).toBe(
      "Contribute $4,000 more a year to save 60% of the 2024 raise",
    );
    expect(r.impact).toEqual({ kind: "perYear", amount: 4_000 });
    expect(r.note).toContain("contributions still estimated");
  });

  it("saving less after a raise says how much less", () => {
    const r = byId(run({ raises: [raise(2024, -0.5)] }), "saveRaises");
    expect(r.headline).toBe("Saved $5,000 less after the 2024 raise");
    expect(r.progress).toBe(0);
  });

  it("not judged without history or without a raise", () => {
    expect(byId(run({ raises: null }), "saveRaises").status).toBe("unknown");
    expect(byId(run({ raises: [] }), "saveRaises").headline).toBe(
      "No raise to judge yet",
    );
  });
});

describe("Always Be Buying", () => {
  const months = (states: ("invested" | "notInvested" | "unknown")[]) =>
    states.map((state, i) => ({
      month: `2026-${String(i + 1).padStart(2, "0")}`,
      state,
    }));
  const down = (year: number, heldUp: boolean) => ({
    year,
    gain: -10_000,
    contributed: heldUp ? 20_000 : 10_000,
    prior: 20_000,
    heldUp,
  });

  it("reached: every covered month bought and the latest losing year held up", () => {
    const r = byId(
      run({
        buying: {
          months: months(["invested", "unknown", "invested"]),
          downYears: [down(2022, true)],
        },
      }),
      "alwaysBuying",
    );
    expect(r.status).toBe("reached");
    expect(r.headline).toBe(
      "Bought every month of the last 2 · kept buying through 2022's loss",
    );
    expect(r.note).toBe("1 of 1 losing year held up");
  });

  it("a covered month without a deposit is behind", () => {
    const r = byId(
      run({
        buying: { months: months(["invested", "notInvested"]), downYears: [] },
      }),
      "alwaysBuying",
    );
    expect(r.status).toBe("behind");
    expect(r.headline).toBe("1 of the last 2 months without a deposit");
    expect(r.nextStep).toContain("automatic investment every month");
  });

  it("contributions that dropped in the latest losing year are behind", () => {
    const r = byId(
      run({
        buying: {
          months: null,
          downYears: [down(2020, true), down(2022, false)],
        },
      }),
      "alwaysBuying",
    );
    expect(r.status).toBe("behind");
    expect(r.headline).toBe(
      "Contributed 50% of the year before in 2022, a losing year",
    );
    expect(r.note).toBe("1 of 2 losing years held up");
  });

  it("not judged with nothing to go on", () => {
    expect(
      byId(run({ buying: { months: [], downYears: [] } }), "alwaysBuying")
        .status,
    ).toBe("unknown");
  });
});

describe("borrowing: 20/3/8 and student loans", () => {
  const borrowing = (
    over: Partial<NonNullable<MilestoneInput["borrowing"]>> = {},
  ) => ({ carLoans: [], studentLoans: [], jointStudentLoans: 0, ...over });
  const car = {
    name: "Car",
    purchasePrice: 30_000,
    originalAmount: 24_000,
    termMonths: 36,
    monthlyPayment: 600,
  };

  it("no car loan passes; one within 20/3/8 passes with its payment share", () => {
    expect(byId(run({ borrowing: borrowing() }), "carRule").headline).toBe(
      "No car loan",
    );
    const r = byId(
      run({
        borrowing: borrowing({ carLoans: [car] }),
        years: [makeYear({ grossIncome: 120_000 })],
      }),
      "carRule",
    );
    expect(r.status).toBe("reached");
    expect(r.headline).toBe("Within 20/3/8 — car payments 6.0% of gross pay");
  });

  it("no debts entered isn't no loans, until a debt or a typed 0 says so", () => {
    const habits = (manualEntered: boolean) => {
      const results = run({
        borrowing: borrowing(),
        debts: [],
        otherDebt: { manual: 0, manualEntered, creditCardMapped: 0 },
      });
      return [byId(results, "carRule"), byId(results, "studentLoans")];
    };
    const notEntered = { status: "unknown", headline: "No debts entered" };
    expect(habits(false)).toMatchObject([notEntered, notEntered]);
    expect(habits(true)).toMatchObject([
      { status: "reached", headline: "No car loan" },
      { status: "reached", headline: "No student loans" },
    ]);
  });

  it("a long term and a heavy payment are behind, each named", () => {
    const r = byId(
      run({
        borrowing: borrowing({
          carLoans: [{ ...car, termMonths: 72, monthlyPayment: 1_200 }],
        }),
        years: [makeYear({ grossIncome: 120_000 })],
      }),
      "carRule",
    );
    expect(r.status).toBe("behind");
    expect(r.headline).toBe("Car: 72-month term (36 or fewer)");
    expect(r.note).toBe("Car payments are 12.0% of gross pay (8% or less)");
  });

  it("with no pay today the payment isn't judged, and a long term still is", () => {
    const judged = (termMonths: number) =>
      byId(
        run({
          borrowing: borrowing({ carLoans: [{ ...car, termMonths }] }),
          years: [makeYear({ grossIncome: null })],
        }),
        "carRule",
      );
    expect(judged(36)).toMatchObject({
      status: "unknown",
      headline: "Needs income",
    });
    expect(judged(72).status).toBe("behind");
  });

  it("missing details aren't judged", () => {
    const r = byId(
      run({
        borrowing: borrowing({ carLoans: [{ ...car, purchasePrice: null }] }),
        years: [makeYear({ grossIncome: 120_000 })],
      }),
      "carRule",
    );
    expect(r.status).toBe("unknown");
  });

  it("student loans over the first full year's pay are behind; under it reached", () => {
    const loan = (total: number) => ({
      owner: "Alex",
      totalOriginal: total,
      loanYear: 2010,
      firstSalary: { year: 2015, salary: 52_000 },
    });
    const over = byId(
      run({ borrowing: borrowing({ studentLoans: [loan(80_000)] }) }),
      "studentLoans",
    );
    expect(over.status).toBe("behind");
    expect(over.headline).toBe(
      "Alex borrowed $80,000 against $52,000 earned in 2015",
    );
    expect(
      byId(
        run({ borrowing: borrowing({ studentLoans: [loan(30_000)] }) }),
        "studentLoans",
      ).status,
    ).toBe("reached");
  });

  it("student loans without an amount or a salary say what's missing", () => {
    const r = byId(
      run({
        borrowing: borrowing({
          studentLoans: [
            {
              owner: "Alex",
              totalOriginal: null,
              loanYear: 2010,
              firstSalary: null,
            },
          ],
        }),
      }),
      "studentLoans",
    );
    expect(r.status).toBe("unknown");
    expect(r.headline).toBe("Alex: add each loan's original amount");
  });

  it("a loan with no owner is still said when someone else's loans are judged", () => {
    const r = byId(
      run({
        borrowing: borrowing({
          studentLoans: [
            {
              owner: "Alex",
              totalOriginal: 30_000,
              loanYear: 2010,
              firstSalary: { year: 2015, salary: 52_000 },
            },
          ],
          jointStudentLoans: 1,
        }),
      }),
      "studentLoans",
    );
    expect(r.status).toBe("reached");
    expect(r.note).toBe("Give each student loan an owner to judge it");
  });
});
