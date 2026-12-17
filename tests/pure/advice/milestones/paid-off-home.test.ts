import { describe, it, expect } from "vitest";
import {
  evaluateMilestones,
  type MilestoneInput,
  type MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones";
import { extraPrincipalToPayOffBy } from "@/lib/pure/advice/milestones/paid-off-home";
import { makeInput, makeSavings, makeYear } from "../../../fixtures/milestones";

function byId(results: MilestoneResult[], id: string): MilestoneResult {
  const r = results.find((x) => x.id === id);
  if (!r) throw new Error(`no result ${id}`);
  return r;
}

describe("paid-off home fits the household", () => {
  // Every FOO step before 9 done: limits filled and the 25% retirement rate met.
  const fooDone = {
    savings: makeSavings({ rate: 0.3, retirementRate: 0.3 }),
    checklist: { deductibles: true, prepaid: true },
  };
  const owed = (
    age: number,
    o: Partial<NonNullable<MilestoneInput["mortgage"]>> = {},
    year: Partial<Parameters<typeof makeYear>[0]> = {},
    overrides: Partial<MilestoneInput> = {},
  ) => {
    const input = makeInput({
      ...fooDone,
      mortgage: {
        active: true,
        monthlyHousingCost: 2_500,
        payoffYear: 2056,
        balance: 200_000,
        annualRate: 0.06,
        principalAndInterest: 1_199.1,
        ...o,
      },
      ...overrides,
    });
    input.years[2] = { ...input.years[2]!, age, liquid: 100_000, ...year };
    return byId(evaluateMilestones(input), "paidOffHome");
  };

  it("the extra principal a month that pays it off by the target age", () => {
    expect(
      extraPrincipalToPayOffBy(
        {
          active: true,
          monthlyHousingCost: 0,
          payoffYear: 2050,
          balance: 100_000,
          annualRate: 0,
          principalAndInterest: 600,
        },
        100,
      ),
    ).toBe(400);
    expect(
      extraPrincipalToPayOffBy(
        { active: true, monthlyHousingCost: 0, payoffYear: 2050 },
        100,
      ),
    ).toBeNull();
    expect(owed(35, { payoffYear: 2060 }).nextStep).toMatch(
      /^Pay about \$[\d,.]+ more principal a month to own the home by 60 — it's on schedule \d+ years after age 60$/,
    );
  });

  it("asks for no extra principal at 60 or later", () => {
    expect(owed(68, { payoffYear: 2033 })).toMatchObject({
      status: "behind",
      nextStep: null,
    });
    expect(owed(60, { payoffYear: 2040 }).nextStep).toBeNull();
  });

  it("liquid investments that cover the balance count as able to be paid off", () => {
    expect(owed(45, {}, { liquid: 250_000 })).toMatchObject({
      status: "onTrack",
      nextStep: null,
      note: "Liquid investments could pay off the balance today",
    });
  });

  it("waits for the earlier FOO steps", () => {
    const r = owed(
      45,
      {},
      {},
      { savings: makeSavings({ retirementRate: 0.1 }) },
    );
    expect(r).toMatchObject({
      status: "behind",
      nextStep: null,
      note: "Extra principal comes after FOO step 6",
    });
  });

  it("asks only what fits within 30% of gross pay for housing", () => {
    const r = owed(59, {
      balance: 400_000,
      annualRate: 0.0275,
      principalAndInterest: 1_633,
      payoffYear: 2056,
    });
    expect(r.nextStep).toBeNull();
    expect(r.note).toMatch(
      /^Owning it by 60 would take about \$[\d,.]+ more principal a month, past 30% of gross pay for housing$/,
    );
    expect(owed(45).nextStep).toMatch(
      /^Pay about \$[\d,.]+ more principal a month to own the home by 60 — it's on schedule \d+ years after age 60$/,
    );
  });
});
