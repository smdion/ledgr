/** The milestone registry: each built-in milestone's group, source, title and rule text, apart
 *  from config/milestones.ts's thresholds so pages that read only a threshold don't load it. */
import { highInterestLineText } from "./debts";
import {
  CAR_RULE,
  HIGH_INCOME_LINE,
  MONEY_GUY_NAPKIN_SOURCE,
  STUDENT_LOAN_RULE,
  type MilestoneDefinition,
} from "./milestones";

/** How the growth milestones are judged: what happened in past years,
 *  napkin math for years that haven't. */
const GROWTH_JUDGED =
  "Past years use your recorded gain from Performance; this year and later use Money Guy's napkin math (8% growth a year). This year counts once it's finalized in Performance.";

const MILESTONES = [
  // --- Wealth journey (Money Guy's 7) ---
  {
    id: "zero",
    group: "journey",
    source: "moneyGuy",
    title: "Reaching zero",
    rule: "Net worth of $0 or more — everything you own covers everything you owe.",
    focus: { topic: "netWorth" },
  },
  {
    id: "first100k",
    group: "journey",
    source: "moneyGuy",
    title: "Your first $100k",
    rule: "$100,000 in liquid investments: retirement accounts, brokerage, HSA and cash.",
    focus: { topic: "investedAssets" },
  },
  {
    id: "investmentsSaveHarder",
    group: "journey",
    source: "moneyGuy",
    title: "Investments save harder than you",
    rule: "A year's growth on your investments is bigger than a year of saving.",
    adaptedNote: `${GROWTH_JUDGED} A year of saving includes employer money and comes from your recorded contributions for past years, your paycheck plan for this year, and the retirement projection for future years.`,
    publishedSource: MONEY_GUY_NAPKIN_SOURCE,
    focus: { topic: "investedAssets" },
  },
  {
    id: "twoComma",
    group: "journey",
    source: "moneyGuy",
    title: "Two Comma Club",
    rule: "$1 million net worth, home equity included.",
    focus: { topic: "netWorth" },
  },
  {
    id: "liquidMillionaire",
    group: "journey",
    source: "moneyGuy",
    title: "Liquid millionaire",
    rule: "$1 million in liquid investments — the home doesn't count.",
    focus: { topic: "investedAssets" },
  },
  {
    id: "moneyWorksHarder",
    group: "journey",
    source: "moneyGuy",
    title: "Money works harder than you",
    rule: "A year's growth on your investments is bigger than your gross pay.",
    adaptedNote: GROWTH_JUDGED,
    publishedSource: MONEY_GUY_NAPKIN_SOURCE,
    focus: { topic: "investedAssets" },
  },
  {
    id: "fi",
    group: "journey",
    source: "moneyGuy",
    title: "Financial independence",
    rule: "Your liquid net worth reaches your FI target (the yearly spending it covers ÷ your FI rate). Liquid net worth counts all your investments — retirement and other — plus cash.",
    adaptedNote:
      "Money Guy confirms FI with a stress test, not the 4% rule alone — check the Retirement page's simulation too.",
    focus: { topic: "retirementProjection" },
  },

  // --- Financial Order of Operations ---
  {
    id: "foo1",
    group: "foo",
    source: "moneyGuy",
    title: "1 · Deductibles covered",
    rule: "Enough cash to pay your highest insurance deductibles.",
    focus: { topic: "savingsGoals" },
  },
  {
    id: "foo2",
    group: "foo",
    source: "moneyGuy",
    title: "2 · Employer match",
    rule: "Contribute enough to get every dollar of the employer match.",
    focus: { topic: "contributionElections" },
  },
  {
    id: "foo3",
    group: "foo",
    source: "moneyGuy",
    title: "3 · High-interest debt",
    rule: "Pay off credit cards and high-rate loans.",
    adaptedNote: highInterestLineText(),
    focus: { topic: "debts" },
  },
  {
    id: "foo4",
    group: "foo",
    source: "moneyGuy",
    title: "4 · Emergency reserves",
    rule: "3–6 months of expenses in cash.",
    focus: { topic: "savingsGoals" },
  },
  {
    id: "foo5",
    group: "foo",
    source: "moneyGuy",
    title: "5 · Roth IRA & HSA",
    rule: "Fill the IRA and HSA to their IRS limits.",
    adaptedNote:
      "Money Guy: skip it without a high-deductible health plan (no HSA) or a way to fund a Roth IRA.",
    focus: { topic: "contributionElections" },
  },
  {
    id: "foo6",
    group: "foo",
    source: "moneyGuy",
    title: "6 · Max out retirement",
    rule: "Fill the IRS limit of every account in the Retirement category (401(k)/403(b), IRA, HSA) with your own contributions — or reach 25% of gross pay into Retirement accounts first (Portfolio money is step 7's).",
    adaptedNote:
      "Money Guy's step 6 is the employer plans; Ledgr counts every account you've put in the Retirement category, so step 5's IRA and HSA are part of it. Employer match isn't counted — the IRS limit is for your own deferrals (an HSA's limit includes employer money). Money Guy says hitting 25% before maxing out is enough to move on \"if you don't have a high income\" but gives no number; Ledgr's high-income line only decides whether the match counts toward the 25%.",
    focus: { topic: "contributionElections" },
  },
  {
    id: "foo7",
    group: "foo",
    source: "moneyGuy",
    title: "7 · Hyperaccumulation",
    rule: "Save and invest 25% of gross pay, brokerage included.",
    focus: { topic: "savingsRate" },
  },
  {
    id: "foo8",
    group: "foo",
    source: "moneyGuy",
    title: "8 · Prepaid future expenses",
    rule: "Save ahead for big costs you can see coming — college, the next car.",
    focus: { topic: "savingsGoals" },
  },
  {
    id: "foo9",
    group: "foo",
    source: "moneyGuy",
    title: "9 · Low-interest debt",
    rule: "Only now pay extra on low-rate debt like the mortgage.",
    focus: { topic: "debts" },
  },

  // --- Wealth ---
  {
    id: "wealthFormula",
    group: "wealth",
    source: "moneyGuy",
    title: "Prodigious Accumulator of Wealth",
    rule: "Net worth at least 2× (household average age × gross income averaged over the last three years) ÷ (10 + years until 40).",
    adaptedNote:
      "The Millionaire Next Door's original is age × income ÷ 10. Money Guy adds the years-until-40 so the formula works for people in their 20s and 30s.",
    focus: { topic: "netWorth" },
  },
  {
    id: "moneyGuyCheckpoints",
    group: "wealth",
    source: "moneyGuy",
    title: "Income-multiple checkpoints",
    rule: "Liquid investments of 1× gross income by 30, 3× by 40, 6.5× by 50, 13.7× by 60 and 20× at 65.",
    adaptedNote:
      "Money Guy keeps Fidelity's 1× and 3×, then raises the bar (Fidelity: 6× at 50, 10× at 67) and counts all liquid investments, not just retirement accounts.",
    focus: { topic: "investedAssets" },
  },
  {
    id: "fidelityCheckpoints",
    group: "wealth",
    source: "fidelity",
    title: "Fidelity savings targets",
    rule: "Retirement savings of 1× salary by 30, 3× by 40, 6× by 50, 8× by 60 and 10× at 67.",
    focus: { topic: "retirementProjection" },
  },

  // --- Saving ---
  {
    id: "savingsRate",
    group: "saving",
    source: "moneyGuy",
    title: "25% savings rate",
    rule: `Save and invest 25% of gross pay — retirement accounts, HSA and brokerage alike (a rate that rounds to 25% counts). The employer match counts until household pay reaches the high-income line: $${HIGH_INCOME_LINE.married / 1000}k married filing jointly, $${HIGH_INCOME_LINE.single / 1000}k otherwise, or your own (set beside the match switch).`,
    adaptedNote:
      "Money set aside for a specific future cost (college, the next car) is step 8, not part of the 25%. Starting later needs more: 6% from age 20, 10% from 25, 17% from 30, about 25% from 35.",
    focus: { topic: "savingsRate" },
  },
  {
    id: "alwaysBuying",
    group: "saving",
    source: "moneyGuy",
    title: "Always Be Buying",
    rule: "Keep investing on a schedule — especially when the market falls. Stopping in a downturn is the mistake this guards against.",
    adaptedNote:
      "Two checks. Months: where SimpleFIN shows deposits, a month with none breaks the streak (a month a feed didn't report is left out, not counted against you; the feed can't tell employer money from yours). Years: in each year your investments lost money, your own contributions (from Performance, employer money left out) should hold at 90% of the year before — a job change can cause a drop too.",
    focus: { topic: "savingsRate" },
  },
  {
    id: "saveRaises",
    group: "saving",
    source: "moneyGuy",
    title: "Save your raises (60/40)",
    rule: "Put at least 60% of each raise toward saving and investing; let the other 40% raise your lifestyle.",
    adaptedNote:
      "Ledgr compares finalized years: the change in what you contributed yourself (every account, employer money left out) against the change in household salary. Bonuses aren't judged. A lump deposit (a house sale, an inheritance) counts as saving, so a year with one can look better than it was; a new job mid-year shows up across two years.",
    focus: { topic: "savingsRate" },
  },
  {
    id: "pfRetirementRate",
    group: "saving",
    source: "personalFinance",
    title: "15% for retirement",
    rule: "Save at least 15%, up to 20%, of pre-tax income for retirement — the Retirement category — before saving for other goals.",
    adaptedNote:
      "If you're behind on retirement savings, save more than 15%; if you can't reach it yet, start with 10%.",
    focus: { topic: "savingsRate" },
  },
  {
    id: "megaBackdoor",
    group: "saving",
    source: "personalFinance",
    title: "Mega backdoor Roth room",
    rule: "After the 401(k) is full, some plans take after-tax contributions up to the IRS total-additions limit (employee + employer + after-tax), converted to Roth.",
    adaptedNote:
      "Only if your plan allows after-tax contributions and in-plan Roth conversions or in-service withdrawals — ask HR. Catch-up contributions don't count toward the limit.",
    focus: { topic: "contributionElections" },
  },
  {
    id: "goalHorizon",
    group: "saving",
    source: "personalFinance",
    title: "Near-term goals out of stocks",
    rule: "Money for goals sooner than 3–5 years belongs in savings, CDs or I bonds; a conservative stock/bond mix only for goals further out.",
    focus: { topic: "brokerageGoals" },
  },

  // --- Safety ---
  {
    id: "emergencyFund",
    group: "safety",
    source: "moneyGuy",
    title: "Emergency fund",
    rule: "3–6 months of essential expenses in cash; 6 is fully stocked.",
    adaptedNote:
      "Money Guy suggests more with one income or a specialized job, and 12–18 months in retirement.",
    focus: { topic: "savingsGoals" },
  },
  {
    id: "protection",
    group: "safety",
    source: "moneyGuy",
    title: "Protect and plan",
    rule: "Wills, term life insurance and health-care directives — Money Guy's 40s checklist. Term life only while someone depends on your income and investments are short of the FI target.",
    focus: { topic: "milestone", milestoneId: "protection" },
  },

  // --- Home ---
  {
    id: "housing",
    group: "housing",
    source: "moneyGuy",
    title: "Affordable home (3/5/25)",
    rule: "Housing costs under 25% of gross pay (3–5% down, stay 5+ years).",
    adaptedNote:
      "The traditional lender rule is 28% of gross pay with 20% down. Money Guy allows up to ~30% in a high-cost area.",
    focus: { topic: "mortgage" },
  },
  {
    id: "paidOffHome",
    group: "housing",
    source: "moneyGuy",
    title: "Paid-off home by 60",
    rule: "The house paid off — or able to be — by the end of your 50s.",
    focus: { topic: "mortgage" },
  },

  // --- Investing (Bogleheads) ---
  // --- Borrowing ---
  {
    id: "carRule",
    group: "borrowing",
    source: "moneyGuy",
    title: "20/3/8 car rule",
    rule: `Finance a car with at least ${CAR_RULE.minDownShare * 100}% down, for ${CAR_RULE.maxTermMonths / 12} years or less, and keep every car payment together under ${CAR_RULE.maxPaymentShare * 100}% of gross monthly pay.`,
    adaptedNote:
      "Judged on each open car loan in the debts list from its purchase price, original amount and term. Money Guy's exception for luxury cars (pay cash, or pay it off within a year) isn't something Ledgr can tell from the list.",
    focus: { topic: "debts" },
  },
  {
    id: "studentLoans",
    group: "borrowing",
    source: "moneyGuy",
    title: "Student loans vs first-year pay",
    rule: "Borrow no more for school, in total, than you earn in your first year of work.",
    adaptedNote: `Judged per person on student loans in the debts list (their original amounts) against the first full year of salary on record at or after the earliest loan, within ${STUDENT_LOAN_RULE.maxYearsAfterLoan} years. A year a job started after January is partial, so the next one counts. Joint student loans aren't judged.`,
    focus: { topic: "debts" },
  },
  {
    id: "rebalance",
    group: "investing",
    source: "bogleheads",
    title: "Rebalancing (5/25 bands)",
    rule: "Each asset class within 5 points, or 25% of its target, of where you want it (the 25% band only for classes targeted at 5% or more).",
    adaptedNote:
      "Targets come from your active Retirement Profile's glide path at your age. “Age in bonds” is the Bogleheads' classic starting point for the bond share.",
    focus: { topic: "rebalance" },
  },
  {
    id: "lowCost",
    group: "investing",
    source: "bogleheads",
    title: "Low cost",
    rule: "A blended expense ratio of 0.20% or less.",
    focus: { topic: "fundCosts" },
  },
  {
    id: "fundCosts",
    group: "investing",
    source: "personalFinance",
    title: "Low-cost funds, fund by fund",
    rule: "Domestic stock index funds under 0.1%, international stock under 0.2%, bond funds under 0.1% — r/personalfinance's bar for a good 401(k) lineup.",
    focus: { topic: "fundCosts" },
  },
] as const satisfies readonly MilestoneDefinition[];

export type BuiltInMilestoneId = (typeof MILESTONES)[number]["id"];

export const MILESTONE_BY_ID: Record<BuiltInMilestoneId, MilestoneDefinition> =
  Object.fromEntries(MILESTONES.map((m) => [m.id, m])) as Record<
    BuiltInMilestoneId,
    MilestoneDefinition
  >;

/** The milestone rows the dashboard Financial Checkup shows, with their
 *  short labels. (Its savings-rate row is the household's own switchable
 *  rate and sits after the debt row.) */
export const CHECKUP_MILESTONES = [
  { id: "emergencyFund", label: "Emergency Fund" },
  { id: "foo2", label: "Employer Match" },
  { id: "foo3", label: "High-Interest Debt" },
  { id: "wealthFormula", label: "Wealth Score" },
  { id: "fi", label: "FI Progress" },
] as const satisfies readonly { id: BuiltInMilestoneId; label: string }[];
