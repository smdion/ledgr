/** Four made-up households for the Levels of Wealth card, as its approved mock-up shows them. */
import type {
  MilestoneDebt,
  MilestoneInput,
  MilestoneLimit,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones";
import { makeInput, makeSavings, makeYear } from "./milestones";

const limit = (
  label: string,
  fooStep5: boolean,
  contributed: number,
  max: number,
): MilestoneLimit => ({
  fooStep5,
  retirement: !fooStep5,
  owner: "Pat",
  label,
  contributed,
  limit: max,
});

export const cardDebt = (
  overrides: Partial<MilestoneDebt> = {},
): MilestoneDebt => ({
  name: "Card",
  kind: "credit_card",
  balance: 2_800,
  rate: 0.24,
  ownerAge: 27,
  open: true,
  payoffYear: 2028,
  never: false,
  stale: false,
  paidOffYear: null,
  ...overrides,
});

/** A household with one year on record, no debt but the mortgage, and the given figures. */
function household(
  year: Partial<MilestoneYear>,
  overrides: Partial<MilestoneInput>,
): MilestoneInput {
  return makeInput({
    years: [makeYear(year)],
    projection: null,
    debts: [],
    otherDebt: { manual: 0, manualEntered: true, creditCardMapped: 0 },
    checklist: { deductibles: true },
    ...overrides,
  });
}

/** 27, $62,000 a year, a card balance and a small cash cushion. */
export const startingOut = (overrides: Partial<MilestoneInput> = {}) =>
  household(
    {
      age: 27,
      grossIncome: 62_000,
      netWorth: 9_000,
      liquid: 11_800,
      wealthScore: 0.1,
      fiProgress: 0.01,
    },
    {
      budgetLeft: 410,
      debts: [cardDebt()],
      match: { captured: 1_860, available: 1_860 },
      efundMonths: 1.2,
      efundEssentialMonthly: 3_000,
      fiTarget: 1_180_000,
      savings: makeSavings({
        rate: 0.06,
        retirementRate: 0.06,
        saved: 3_720,
        savedWithMatch: 3_720,
        compensation: 62_000,
      }),
      limits: [
        limit("IRA", true, 0, 7_500),
        limit("403b", false, 1_860, 24_500),
      ],
      ...overrides,
    },
  );

/** 38, $140,000 a year, $265,000 invested, saving $28,000 a year. */
export const building = (
  overrides: Partial<MilestoneInput> = {},
  year: Partial<MilestoneYear> = {},
) =>
  household(
    {
      age: 38,
      grossIncome: 140_000,
      netWorth: 310_000,
      liquid: 265_000,
      wealthScore: 0.7,
      fiProgress: 265 / 1_395,
      ...year,
    },
    {
      budgetLeft: 640,
      match: { captured: 5_600, available: 5_600 },
      efundMonths: 4,
      efundEssentialMonthly: 4_500,
      fiTarget: 1_395_000,
      savings: makeSavings({
        rate: 0.2,
        retirementRate: 0.2,
        saved: 28_000,
        savedWithMatch: 28_000,
        compensation: 140_000,
      }),
      limits: [
        limit("IRA", true, 4_500, 7_500),
        limit("403b", false, 17_900, 24_500),
      ],
      mortgage: { active: true, monthlyHousingCost: 2_100, payoffYear: 2047 },
      ...overrides,
    },
  );

/** 52, $150,000 a year, $1,690,000 net worth, short of the full employer match. */
export const aheadWithAGap = (overrides: Partial<MilestoneInput> = {}) =>
  household(
    {
      age: 52,
      grossIncome: 150_000,
      netWorth: 1_690_000,
      liquid: 1_310_000,
      wealthScore: 2.2,
      fiProgress: 131 / 240,
    },
    {
      budgetLeft: 900,
      match: { captured: 4_200, available: 6_000 },
      efundMonths: 6,
      efundEssentialMonthly: 5_000,
      fiTarget: 2_400_000,
      savings: makeSavings({
        rate: 0.18,
        retirementRate: 0.18,
        saved: 27_000,
        savedWithMatch: 27_000,
        compensation: 150_000,
      }),
      limits: [
        limit("IRA", true, 8_600, 8_600),
        limit("403b", false, 19_000, 32_500),
      ],
      checklist: { deductibles: true, prepaid: true },
      mortgage: { active: true, monthlyHousingCost: 2_400, payoffYear: 2033 },
      ...overrides,
    },
  );

/** 63, no pay, $1,910,000 invested against a $1,800,000 FI target. */
export const retired = (overrides: Partial<MilestoneInput> = {}) =>
  household(
    {
      age: 63,
      grossIncome: null,
      netWorth: 2_300_000,
      liquid: 1_910_000,
      wealthScore: null,
      fiProgress: 191 / 180,
      mortgageBalance: 0,
    },
    {
      budgetLeft: null,
      match: null,
      limits: null,
      savings: null,
      efundMonths: 12,
      efundEssentialMonthly: 4_000,
      fiTarget: 1_800_000,
      checklist: { deductibles: true, prepaid: true },
      mortgage: null,
      ...overrides,
    },
  );
