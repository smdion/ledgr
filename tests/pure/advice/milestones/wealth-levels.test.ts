/**
 * Money Guy's five levels: each level's test at its boundary, missing figures, and what the card
 * says for the approved mock-up's four households. The expected figures are the mock-up's own.
 */
import { describe, expect, it } from "vitest";
import {
  evaluateMilestones,
  type MilestoneInput,
  type MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones";
import { prodigiousNetWorth } from "@/lib/pure/advice/milestones/wealth";
import { wealthLevels } from "@/lib/pure/advice/milestones/wealth-levels";
import {
  earlyGapWords,
  levelCell,
  levelHeadline,
  nextLevelWords,
  STEP_STATE_LABELS,
  stepCell,
} from "@/lib/pure/advice/milestones/wealth-level-words";
import { WEALTH_LEVELS } from "@/lib/config/milestones";
import {
  makeProjection,
  makeSavings,
  makeYear,
  PRICES,
} from "../../../fixtures/milestones";
import {
  aheadWithAGap,
  building,
  cardDebt,
  retired,
  startingOut,
} from "../../../fixtures/wealth-levels";

function judged(input: MilestoneInput) {
  const results = evaluateMilestones(input);
  const levels = wealthLevels(input, results);
  if (!levels) throw new Error("no levels");
  return { input, results, levels };
}
const levelsOf = (input: MilestoneInput) => judged(input).levels;
const withYear = (input: MilestoneInput, year: Partial<MilestoneYear>) => ({
  ...input,
  years: input.years.map((y) => ({ ...y, ...year })),
});
const cells = (input: MilestoneInput) =>
  WEALTH_LEVELS.map(({ level }) => levelCell(level, judged(input)));
const steps = (input: MilestoneInput) =>
  Array.from({ length: 9 }, (_, i) => {
    const { state, text } = stepCell(i + 1, judged(input));
    return `${STEP_STATE_LABELS[state]}: ${text}`;
  });

describe("the approved mock-up's households", () => {
  it("Starting out: level 1, the next dollar on the card balance", () => {
    const input = startingOut();
    const facts = judged(input);
    expect(levelHeadline(facts)).toEqual({
      title: "Level 1: Stability",
      nextDollar: "Next dollar: step 3, High-interest debt",
    });
    expect(cells(input).map((c) => c.text)).toEqual([
      "$410 a month left over",
      "Steps 3 and 4 open",
      "Not yet",
      "Not yet",
      "Not yet",
    ]);
    // $2,800 owed + 1.8 months short at $3,000 = $8,200; 1.2 months ($3,600) of $11,800 is there.
    const next = nextLevelWords(facts);
    expect(next).toMatchObject({
      title: "To level 2, Strategy",
      toGo: "$8,200 to go",
      how: "Pay off the $2,800 card, then add $5,400 to the emergency fund.",
    });
    expect(next?.progress).toBeCloseTo(3_600 / 11_800, 6);
    expect(earlyGapWords(facts)).toBeNull();
    expect(steps(input)).toEqual([
      "Done: Covered",
      "Done: $1,860 a year",
      "Open: $2,800 at 24%",
      "Open: 1.2 of 3 months",
      "Not now: Later",
      "Not now: Later",
      "Not now: Later",
      "Not now: Later",
      "Not now: Later",
    ]);
  });

  it("Building: level 2, 76% of the way to level 3", () => {
    const input = building();
    const facts = judged(input);
    expect(levelHeadline(facts)).toEqual({
      title: "Level 2: Strategy",
      nextDollar: "Next dollar: step 5, Roth IRA & HSA",
    });
    expect(cells(input).map((c) => c.text)).toEqual([
      "$640 a month left over",
      "4 months in cash",
      "76% of the way",
      "0.7× of 2×",
      "19% of FI target",
    ]);
    expect(cells(input).map((c) => c.met)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    // $28,000 ÷ 8% = $350,000, less $265,000.
    expect(nextLevelWords(facts)).toMatchObject({
      title: "To level 3, Security",
      toGo: "$85,000 to go",
      how: "At $350,000 invested, a year of growth at 8% matches the $28,000 you save. Step 5 is where the next dollar goes.",
    });
    expect(steps(input)).toEqual([
      "Done: Covered",
      "Done: $5,600 a year",
      "Done: None",
      "Done: 4 of 3 months",
      "Under way: $4,500 of $7,500",
      "Not now: After step 5",
      "Under way: 20% of 25%",
      "Not now: Not ticked yet",
      "Under way: Mortgage, 2047",
    ]);
  });

  it("Ahead, with a gap: level 4 stays, and the open step is named", () => {
    const input = aheadWithAGap();
    const facts = judged(input);
    expect(levelHeadline(facts)).toEqual({
      title: "Level 4: Freedom",
      nextDollar: "Next dollar: step 2, Employer match",
    });
    expect(cells(input).map((c) => c.text)).toEqual([
      "$900 a month left over",
      "Step 2 is open",
      "Growth beats saving",
      "2.2× of 2×",
      "55% of FI target",
    ]);
    expect(cells(input).map((c) => c.met)).toEqual([
      true,
      false,
      true,
      true,
      false,
    ]);
    expect(nextLevelWords(facts)).toMatchObject({
      title: "To level 5, Abundance",
      toGo: "$1,090,000 to go",
      how: "$1,310,000 of a $2,400,000 FI target.",
    });
    expect(earlyGapWords(facts)).toBe(
      "One early step is still open. Step 2: you're missing $1,800 a year of employer match.",
    );
    expect(steps(input).slice(1, 9)).toEqual([
      "Open: $1,800 a year missed",
      "Done: None",
      "Done: 6 of 3 months",
      "Done: Filled",
      "Under way: $19,000 of $32,500",
      "Under way: 18% of 25%",
      "Done: Saving ahead",
      "Under way: Mortgage, 2033",
    ]);
  });

  it("Retired: level 5 covers the levels under it", () => {
    const input = retired();
    const facts = judged(input);
    expect(levelHeadline(facts)).toEqual({
      title: "Level 5: Abundance",
      nextDollar: "No step left to do",
    });
    expect(cells(input)).toEqual([
      { met: true, isHere: false, text: "Covered by level 5" },
      { met: true, isHere: false, text: "Covered by level 5" },
      { met: true, isHere: false, text: "Covered by level 5" },
      { met: true, isHere: false, text: "Covered by level 5" },
      { met: true, isHere: true, text: "106% of FI target" },
    ]);
    expect(nextLevelWords(facts)).toBeNull();
    expect(steps(input)).toEqual([
      "Done: Covered",
      "Not now: No pay",
      "Done: None",
      "Done: 12 of 3 months",
      "Not now: No pay",
      "Not now: No pay",
      "Not now: No pay",
      "Done: Saving ahead",
      "Done: Debt-free",
    ]);
  });
});

describe("level 1: take-home pay covers the budget", () => {
  const at = (budgetLeft: number | null | undefined) =>
    judged(startingOut({ budgetLeft }));

  it("is passed with nothing left over, and not a dollar short", () => {
    expect(at(0).levels.level).toBe(1);
    const short = at(-1);
    expect(short.levels.level).toBe(0);
    expect(levelHeadline(short).title).toBe("Not at level 1 yet");
    expect(levelCell(1, short).text).toBe("$1 a month short");
    expect(nextLevelWords(short)).toEqual({
      title: "To level 1, Stability",
      toGo: "$1 a month to go",
      progress: null,
      how: "Your budget is $1 a month more than your take-home pay.",
    });
  });

  it("isn't judged with no budget or pay, and never reads as $0", () => {
    for (const missing of [null, undefined]) {
      const facts = at(missing);
      expect(facts.levels.met[1]).toBeNull();
      expect(levelHeadline(facts).title).toBe("Not enough data");
      expect(levelCell(1, facts).text).toBe("Needs a paycheck and a budget");
      expect(nextLevelWords(facts)).toMatchObject({
        toGo: null,
        progress: null,
        how: "Needs a paycheck and a budget.",
      });
    }
  });
});

describe("level 2: the emergency fund is full and steps 1 to 4 aren't behind", () => {
  it("is passed at 3 months, not just under", () => {
    expect(levelsOf(building({ efundMonths: 3 })).level).toBe(2);
    const under = judged(building({ efundMonths: 2.96 }));
    expect(under.levels.level).toBe(1);
    expect(stepCell(4, under).text).toBe("2.9 of 3 months");
  });

  it("is failed by a missed match or a high-interest debt alone", () => {
    const missed = judged(
      building({ match: { captured: 3_800, available: 5_600 } }),
    );
    expect(missed.levels.level).toBe(1);
    // A match is yearly money: there is no lump sum left to count.
    expect(nextLevelWords(missed)).toMatchObject({
      toGo: null,
      progress: null,
      how: "Get the full employer match ($1,800 a year).",
    });
    const owing = judged(building({ debts: [cardDebt({ rate: null })] }));
    expect(owing.levels.level).toBe(1);
    expect(stepCell(3, owing).text).toBe("$2,800");
  });

  it("names several debts together", () => {
    const loan = cardDebt({ name: "Loan", kind: "auto_loan", balance: 1_200 });
    expect(
      nextLevelWords(judged(startingOut({ debts: [cardDebt(), loan] })))?.how,
    ).toBe(
      "Pay off the $4,000 of high-interest debt, then add $5,400 to the emergency fund.",
    );
  });

  it("passes a step that is only waiting for information", () => {
    expect(levelsOf(building({ checklist: {} })).level).toBe(2);
  });

  it("isn't judged with no emergency fund goal", () => {
    const facts = judged(
      building({ efundMonths: null, efundEssentialMonthly: null }),
    );
    expect(facts.levels.met[2]).toBeNull();
    expect(facts.levels.level).toBe(1);
    expect(levelCell(2, facts).text).toBe("Set up an emergency fund goal");
    expect(nextLevelWords(facts)).toMatchObject({
      toGo: null,
      progress: null,
      how: "Set up an emergency fund goal.",
    });
    // No early step is open, so the later ones show where they stand.
    expect(stepCell(5, facts).text).toBe("$4,500 of $7,500");
  });
});

describe("level 3: growth beats saving, and at least 15% is saved", () => {
  it("is passed when 8% of the money matches the saving", () => {
    expect(levelsOf(building({}, { liquid: 350_000 })).level).toBe(3);
    expect(levelsOf(building({}, { liquid: 349_999 })).level).toBe(2);
  });

  it("is judged to a whole percent of pay, as the savings rate is", () => {
    const saving = (rate: number) =>
      judged(
        building(
          {
            savings: makeSavings({
              rate,
              saved: rate * 140_000,
              savedWithMatch: rate * 140_000,
              compensation: 140_000,
            }),
          },
          { liquid: 350_000 },
        ),
      );
    expect(saving(0.145).levels.level).toBe(3);
    const low = saving(0.12);
    expect(low.levels.level).toBe(2);
    expect(levelCell(3, low).text).toBe("Saving 12% of 15%");
    // 3 points of $140,000 is $4,200 a year.
    const next = nextLevelWords(low);
    expect(next?.toGo).toBe("$350 a month to go");
    expect(next?.progress).toBeCloseTo(0.8, 6);
    expect(next?.how).toBe(
      "Level 3 needs you to save at least 15% of gross pay. You save 12%. Step 5 is where the next dollar goes.",
    );
  });

  it("isn't judged with no pay", () => {
    const facts = judged(building({ savings: null }));
    expect(facts.levels.met[3]).toBeNull();
    expect(levelCell(3, facts).text).toBe("Needs a paycheck set up");
    expect(nextLevelWords(facts)).toMatchObject({
      toGo: null,
      progress: null,
      how: "Needs a paycheck set up.",
    });
  });
});

describe("level 4: Money Guy's net worth formula", () => {
  it("is passed at a Wealth Score of 2, not just under", () => {
    const at = (wealthScore: number) =>
      judged(building({}, { liquid: 400_000, wealthScore }));
    expect(at(2).levels.level).toBe(4);
    const under = at(1.96);
    expect(under.levels.level).toBe(3);
    expect(levelCell(4, under).text).toBe("1.9× of 2×");
  });

  it("gives the net worth that reaches it", () => {
    // $310,000 scores 0.5, so 1 is $620,000 and 2 is $1,240,000.
    expect(prodigiousNetWorth({ netWorth: 310_000, wealthScore: 0.5 })).toBe(
      1_240_000,
    );
    expect(
      prodigiousNetWorth({ netWorth: 310_000, wealthScore: null }),
    ).toBeNull();
    expect(
      nextLevelWords(
        judged(building({}, { liquid: 400_000, wealthScore: 0.5 })),
      ),
    ).toMatchObject({
      title: "To level 4, Freedom",
      toGo: "$930,000 to go",
      progress: 0.25,
      how: "$310,000 of a $1,240,000 net worth target.",
    });
  });

  it("isn't judged without income", () => {
    const facts = judged(building({}, { liquid: 400_000, wealthScore: null }));
    expect(facts.levels.met[4]).toBeNull();
    expect(nextLevelWords(facts)).toMatchObject({
      toGo: null,
      how: "Needs income and birth dates.",
    });
  });

  it("says when it was first reached once it no longer is", () => {
    const input = building({
      years: [
        makeYear({ year: 2024, isCurrent: false, wealthScore: 2.1 }),
        makeYear({ year: 2026, wealthScore: 1.9 }),
      ],
    });
    expect(levelCell(4, judged(input)).text).toBe(
      "1.9× of 2× · First reached 2024",
    );
  });
});

describe("level 5: the FI target is reached", () => {
  it("is passed at the target, not just under", () => {
    const at = (fiProgress: number) =>
      judged(withYear(aheadWithAGap(), { fiProgress }));
    expect(at(1).levels.level).toBe(5);
    const under = at(0.99);
    expect(under.levels.level).toBe(4);
    expect(levelCell(5, under).text).toBe("99% of FI target");
  });

  it("is passed when Social Security covers the whole Retirement budget", () => {
    const input = withYear(building({ fiTarget: null }), { fiProgress: null });
    const covered = judged(input);
    expect(covered.levels).toMatchObject({ level: 5, next: null });
    expect(levelHeadline(covered).title).toBe("Level 5: Abundance");
    expect(nextLevelWords(covered)).toBeNull();
    expect(cells(input).map((c) => c.text)).toEqual([
      "Covered by level 5",
      "Covered by level 5",
      "Covered by level 5",
      "Covered by level 5",
      "Social Security covers the Retirement budget",
    ]);
  });

  it("isn't judged with no budget to size a target", () => {
    const facts = judged(
      withYear(aheadWithAGap({ fiTarget: 0 }), { fiProgress: null }),
    );
    expect(facts.levels).toMatchObject({ level: 4, met: { 5: null } });
    expect(nextLevelWords(facts)).toMatchObject({
      toGo: null,
      progress: null,
      how: "Set a budget to get an FI target.",
    });
  });

  it("still names an early step that is open", () => {
    const facts = judged(
      retired({ debts: [cardDebt({ ownerAge: 63 })], efundMonths: 2 }),
    );
    expect(facts.levels.level).toBe(5);
    expect(levelCell(2, facts)).toMatchObject({
      met: false,
      text: "Steps 3 and 4 open",
    });
    expect(earlyGapWords(facts)).toBe(
      "Two early steps are still open. Step 3: $2,800 of high-interest debt. Step 4: 2 of 3 months in the emergency fund.",
    );
  });
});

describe("no pay, short of the FI target", () => {
  /** A plan whose first year has this salary: none once retired. */
  const planWith = (salary: number | null): MilestoneInput["projection"] => ({
    years: makeProjection(2026, 1_350_000, 0.05, 63).map((y) => ({
      ...y,
      salary,
    })),
    prices: PRICES,
  });
  const short = (overrides: Partial<MilestoneInput>) =>
    withYear(retired(overrides), { liquid: 1_350_000, fiProgress: 0.75 });

  it("reads No pay for a retired household", () => {
    const input = short({ projection: planWith(null) });
    const facts = judged(input);
    expect(facts.levels.level).toBe(2);
    expect(cells(input).map((c) => c.text)).toEqual([
      "No pay",
      "12 months in cash",
      "No pay",
      "No pay",
      "75% of FI target",
    ]);
    expect(nextLevelWords(facts)).toMatchObject({
      title: "To level 3, Security",
      toGo: null,
      how: "No pay.",
    });
  });

  it("names a retired household's missing budget", () => {
    const input = withYear(short({ projection: planWith(null), fiTarget: 0 }), {
      fiProgress: null,
    });
    expect(levelCell(1, judged(input)).text).toBe("Needs a budget");
    expect(levelCell(3, judged(input)).text).toBe("No pay");
  });

  it("asks for a paycheck when the plan still works, or there is no plan to tell", () => {
    for (const projection of [planWith(0), null]) {
      const facts = judged(short({ projection }));
      expect(levelCell(1, facts).text).toBe("Needs a paycheck and a budget");
      expect(levelCell(3, facts).text).toBe("Needs a paycheck set up");
      expect(levelCell(4, facts).text).toBe("Needs income and birth dates");
    }
  });
});

describe("the steps", () => {
  it("say what step 6 did when it is done before its limits are filled", () => {
    const facts = judged(
      building({
        savings: makeSavings({ rate: 0.26, retirementRate: 0.26 }),
      }),
    );
    expect(stepCell(6, facts)).toMatchObject({
      state: "done",
      text: "Investing 26% for retirement before maxing out",
    });
  });

  it("show a debt that never pays off as open, and no step open when none is", () => {
    const loan = cardDebt({
      name: "Loan",
      kind: "student_loan",
      rate: 0.03,
      payoffYear: null,
      never: true,
    });
    expect(stepCell(9, judged(building({ debts: [loan] }))).state).toBe("open");
    const allDone = aheadWithAGap({
      match: { captured: 6_000, available: 6_000 },
      savings: makeSavings({ rate: 0.26, retirementRate: 0.26 }),
    });
    expect(levelHeadline(judged(allDone)).nextDollar).toBe("No step is open");
  });

  it("have no levels with no history", () => {
    expect(wealthLevels(building({ years: [] }), [])).toBeNull();
  });
});
