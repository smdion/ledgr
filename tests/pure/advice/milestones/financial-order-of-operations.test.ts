import { describe, it, expect } from "vitest";
import {
  currentFooStep,
  evaluateMilestones,
} from "@/lib/pure/advice/milestones/milestones";
import type { MilestoneDebt } from "@/lib/pure/advice/milestones/milestones";
import {
  meetsMoneyGuyRate,
  meetsRateTarget,
} from "@/lib/pure/advice/milestones/milestones.shared";
import { makeInput, makeSavings } from "../../../fixtures/milestones";
import { byId, run } from "./milestones-helpers";

describe("Financial Order of Operations", () => {
  it("judges each step and finds the one you're on", () => {
    const results = run();
    expect(byId(results, "foo1").status).toBe("unknown");
    expect(byId(results, "foo2").status).toBe("reached");
    expect(byId(results, "foo3").status).toBe("reached");
    expect(byId(results, "foo4").status).toBe("reached");
    expect(byId(results, "foo5").status).toBe("reached");
    expect(byId(results, "foo6")).toMatchObject({
      status: "behind",
      nextStep:
        "Pat 401k: $8,500.00 more reaches the 2026 IRS limit — contribute it this year",
    });
    expect(byId(results, "foo7").status).toBe("behind");
    expect(byId(results, "foo9")).toMatchObject({
      status: "onTrack",
      expectedYear: 2045,
    });
    expect(currentFooStep(results)).toBe(6);
  });

  it("step 6 covers every Retirement-category limit, not just the 401k", () => {
    const r = byId(run(), "foo6");
    // IRA 7,000 + HSA 8,550 + 401k 15,000 of 7,000 + 8,550 + 23,500
    expect(r.headline).toBe(
      "$30,550.00 of $39,050.00 a year of IRS contribution limits used",
    );
    expect(r.nextStep).toBe(
      "Pat 401k: $8,500.00 more reaches the 2026 IRS limit — contribute it this year",
    );
    const portfolioIra = run({
      limits: makeInput().limits!.map((l) =>
        l.label === "IRA" ? { ...l, retirement: false, contributed: 0 } : l,
      ),
    });
    // An IRA kept in Portfolio is step 5's business, not step 6's.
    expect(byId(portfolioIra, "foo6").nextStep).toBe(
      "Pat 401k: $8,500.00 more reaches the 2026 IRS limit — contribute it this year",
    );
    expect(byId(portfolioIra, "foo5").status).toBe("behind");
    expect(byId(run({ retirementUnlimited: 3_000 }), "foo6").note).toBe(
      "Plus $3,000.00 a year into retirement accounts without an IRS limit",
    );
  });

  it("step 6: 25% into Retirement accounts before maxing out completes it", () => {
    const savings = makeSavings({ rate: 0.29, retirementRate: 0.26 });
    const r = byId(run({ savings }), "foo6");
    expect(r.status).toBe("reached");
    expect(r.headline).toBe("Investing 26% for retirement before maxing out");
    // The high-income threshold only decides whether the match counts.
    expect(
      byId(
        run({ savings: { ...savings, matchCounted: false, highIncome: true } }),
        "foo6",
      ).status,
    ).toBe("reached");
    // A rate that rounds to 25% counts.
    expect(
      byId(run({ savings: makeSavings({ retirementRate: 0.249 }) }), "foo6")
        .status,
    ).toBe("reached");
    // Portfolio money is step 7's, not step 6's.
    expect(
      byId(
        run({ savings: makeSavings({ rate: 0.29, retirementRate: 0.24 }) }),
        "foo6",
      ).status,
    ).toBe("behind");
  });

  it("the 25% rule and step 7 count Portfolio money and say what's in it", () => {
    const savings = makeSavings({
      rate: 0.293,
      retirementRate: 0.249,
      matchCounted: false,
      highIncome: true,
    });
    const r = byId(run({ savings }), "savingsRate");
    expect(r.status).toBe("reached");
    expect(r.headline).toBe("Saving 29% of gross pay");
    expect(r.note).toBe(
      "25% into Retirement accounts · employer match left out (pay over $200,000.00)",
    );
    expect(byId(run({ savings }), "foo7").status).toBe("reached");
    expect(meetsMoneyGuyRate(0.244)).toBe(false);
    expect(meetsRateTarget(0.149, 0.15)).toBe(true);
    expect(meetsRateTarget(0.144, 0.15)).toBe(false);
    expect(meetsMoneyGuyRate(0.245)).toBe(true);
  });

  it("flags match left on the table", () => {
    const r = byId(
      run({ match: { captured: 2_000, available: 3_000 } }),
      "foo2",
    );
    expect(r).toMatchObject({
      status: "behind",
      alert: true,
      short: "$1,000.00/yr missed",
    });
  });

  it("treats no match offered as done", () => {
    expect(
      byId(run({ match: { captured: 0, available: 0 } }), "foo2").status,
    ).toBe("reached");
  });

  it("can't judge other debt it has no rates for", () => {
    const input = makeInput();
    input.years[2] = { ...input.years[2]!, otherLiabilities: 2_400 };
    const r = byId(evaluateMilestones(input), "foo3");
    expect(r.status).toBe("unknown");
    expect(r.headline).toBe("$2,400.00 of other debt");
  });

  it("can't judge steps 5 and 6 while a limit is missing, and says where to add it", () => {
    const limits = [
      {
        fooStep5: true,
        retirement: true,
        owner: "Household",
        label: "HSA",
        contributed: 3_000,
        limit: null,
      },
    ];
    for (const id of ["foo5", "foo6"] as const)
      expect(byId(run({ limits }), id)).toMatchObject({
        status: "unknown",
        headline: "This year's IRS limits aren't entered",
      });
    // No room is offered against it.
    expect(JSON.stringify(run({ limits }))).not.toContain("of IRS room");
  });

  it("can't judge step 5 without accounts (eligibility is invisible)", () => {
    const r = byId(run({ limits: [] }), "foo5");
    expect(r.status).toBe("unknown");
    expect(r.nextStep).toContain("Roth IRA");
    expect(byId(run({ limits: [] }), "foo6").status).toBe("unknown");
  });

  it("ticked checklist items complete steps 1 and 8", () => {
    const results = run({ checklist: { deductibles: true, prepaid: true } });
    expect(byId(results, "foo1").status).toBe("reached");
    expect(byId(results, "foo8").status).toBe("reached");
  });

  it("every step reached → no current step", () => {
    const results = run({
      checklist: { deductibles: true, prepaid: true },
      limits: [],
      savings: makeSavings({
        rate: 0.3,
        saved: 45_000,
        savedWithMatch: 50_000,
        compensation: 150_000,
        matchCounted: true,
        highIncome: false,
      }),
    }).map((r) => (r.id === "foo5" ? { ...r, status: "reached" as const } : r));
    expect(currentFooStep(results)).toBeNull();
  });
});

describe("FOO steps 3 and 9 with the debts list", () => {
  const debt = (
    o: Partial<MilestoneDebt> & Pick<MilestoneDebt, "name" | "kind">,
  ): MilestoneDebt => ({
    balance: 10_000,
    rate: 0.05,
    ownerAge: 35,
    open: true,
    payoffYear: 2030,
    never: false,
    stale: false,
    paidOffYear: null,
    ...o,
  });
  /** Nothing typed for the debts that aren't listed. */
  const otherDebt = { manual: 0, manualEntered: false, creditCardMapped: 0 };
  const typedZero = { ...otherDebt, manualEntered: true };

  it("no debts entered isn't no debt, until a debt or a typed 0 says so", () => {
    const notEntered = {
      status: "unknown",
      headline: "No debts entered",
      nextStep:
        "List your debts on Liabilities. If you have none, type 0 for other debts on Net Worth",
    };
    const steps = (o: Parameters<typeof run>[0]) => {
      const years = makeInput().years.map((y) => ({
        ...y,
        mortgageBalance: 0,
      }));
      const results = run({ mortgage: null, years, ...o });
      return [byId(results, "foo3"), byId(results, "foo9")];
    };
    expect(steps({ debts: [], otherDebt })).toMatchObject([
      notEntered,
      notEntered,
    ]);
    expect(steps({ debts: [], otherDebt: typedZero })).toMatchObject([
      { status: "reached", headline: "No debt besides the mortgage" },
      { status: "reached", headline: "Debt-free" },
    ]);
    const paidOff = debt({
      name: "Car",
      kind: "auto_loan",
      open: false,
      balance: 0,
      paidOffYear: 2020,
    });
    expect(steps({ debts: [paidOff], otherDebt })).toMatchObject([
      { status: "reached" },
      { status: "reached", headline: "Debt-free" },
    ]);
  });

  it("step 3 judges each debt against Money Guy's line for its owner's age", () => {
    // 5.5% student loan: below the 6% line in your 20s, above 5% in your 30s.
    const student = (ownerAge: number) =>
      byId(
        run({
          debts: [
            debt({
              name: "Nelnet",
              kind: "student_loan",
              rate: 0.055,
              ownerAge,
            }),
          ],
          otherDebt,
        }),
        "foo3",
      );
    expect(student(27)).toMatchObject({
      status: "reached",
      headline: "No high-interest debt",
    });
    expect(student(33)).toMatchObject({
      status: "behind",
      alert: true,
      subjects: ["Nelnet"],
      impact: { kind: "perYear", amount: 550 },
    });
    expect(student(33).nextStep).toMatch(/Nelnet \(5\.5%\)/);
    // The amount is in the text itself.
    expect(student(33).nextStep).toMatch(/about \$550 a year in interest$/);
  });

  it("a card on the list is a balance carried at any rate; mapped cards aren't judged", () => {
    expect(
      byId(
        run({
          debts: [debt({ name: "Visa", kind: "credit_card", rate: null })],
          otherDebt,
        }),
        "foo3",
      ),
    ).toMatchObject({
      status: "behind",
      note: "No rate yet for Visa (interest not counted)",
    });
    const mapped = byId(
      run({ debts: [], otherDebt: { ...typedZero, creditCardMapped: 900 } }),
      "foo3",
    );
    expect(mapped).toMatchObject({
      status: "reached",
      headline: "No debt besides the mortgage",
    });
    expect(mapped.note).toMatch(/aren't judged/);
  });

  it("step 3 can't judge a debt without a rate, or debt that isn't itemized", () => {
    expect(
      byId(
        run({
          debts: [debt({ name: "Loan", kind: "personal_loan", rate: null })],
          otherDebt,
        }),
        "foo3",
      ),
    ).toMatchObject({ status: "unknown", headline: "No rate for Loan" });
    expect(
      byId(
        run({ debts: [], otherDebt: { ...typedZero, manual: 2400 } }),
        "foo3",
      ).headline,
    ).toBe("$2,400.00 of other debt not itemized");
  });

  it("step 9 is debt-free in the last payoff year — mortgage or other debt", () => {
    // run()'s mortgage is paid off in 2045.
    expect(
      byId(
        run({
          debts: [debt({ name: "Car", kind: "auto_loan", payoffYear: 2050 })],
          otherDebt,
        }),
        "foo9",
      ),
    ).toMatchObject({
      status: "onTrack",
      expectedYear: 2050,
      headline: "Debt-free 2050",
    });
    expect(
      byId(
        run({
          debts: [debt({ name: "Car", kind: "auto_loan", payoffYear: 2028 })],
          otherDebt,
        }),
        "foo9",
      ).expectedYear,
    ).toBe(2045);
  });

  it("step 9: a debt that never pays off is behind; one without a payment is unknown; paid-off debts are achievements", () => {
    expect(
      byId(
        run({
          debts: [
            debt({
              name: "Visa",
              kind: "credit_card",
              payoffYear: null,
              never: true,
            }),
          ],
          otherDebt,
        }),
        "foo9",
      ),
    ).toMatchObject({ status: "behind" });
    const r = byId(
      run({
        debts: [
          debt({ name: "Loan", kind: "personal_loan", payoffYear: null }),
          debt({
            name: "Nelnet",
            kind: "student_loan",
            open: false,
            balance: 0,
            paidOffYear: 2017,
          }),
        ],
        otherDebt,
      }),
      "foo9",
    );
    expect(r.status).toBe("unknown");
    expect(r.achievements).toEqual([{ year: 2017, label: "Paid off Nelnet" }]);
  });

  it("step 9: an open debt whose payoff estimate has passed asks for a new balance, not 'on track'", () => {
    const r = byId(
      run({
        debts: [
          debt({
            name: "Car",
            kind: "auto_loan",
            payoffYear: null,
            stale: true,
          }),
        ],
        otherDebt,
      }),
      "foo9",
    );
    expect(r.status).toBe("unknown");
    expect(r.nextStep).toMatch(/Update the balance of Car/);
  });

  it("step 9: a payoff date still ahead is not an achievement yet", () => {
    const r = byId(
      run({
        debts: [debt({ name: "Car", kind: "auto_loan", paidOffYear: 2099 })],
        otherDebt,
      }),
      "foo9",
    );
    expect(r.achievements ?? []).toEqual([]);
  });

  it("without the list, a mortgage plus other debt is no longer 'on track'", () => {
    const input = makeInput();
    input.years[2] = { ...input.years[2]!, otherLiabilities: 2_400 };
    expect(byId(evaluateMilestones(input), "foo9")).toMatchObject({
      status: "unknown",
      headline: "Mortgage and other debt in progress",
    });
  });
});
