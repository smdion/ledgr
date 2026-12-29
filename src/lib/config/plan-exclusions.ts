import { EARLY_ACCESS_NOT_COVERED } from "./eligibility-labels";

/** What the retirement plan doesn't include, one line each, listed under the
 *  projection on the Retirement page. A change that models one deletes its
 *  line; each line's comment names the docs row that tracks it. */
export const PLAN_EXCLUSIONS: readonly string[] = [
  // TAX-01: federal tax only.
  "State and local income tax: every tax figure is federal.",
  // TAX-02 Gaps: no other income; the yearly brokerage yield isn't drawn.
  "Pensions, annuities, and the dividends and interest a taxable brokerage pays each year: none of it is counted as income.",
  // CALCULATIONS § Rules Ledgr doesn't model: yearly brokerage dividends and interest.
  "Yearly tax on a taxable brokerage's dividends and interest: Ledgr charges none, so a brokerage balance can read high. Ledgr also leaves that income out of the income tests for ACA premium credits, Medicare surcharges and the 3.8% net investment income tax.",
  // CALCULATIONS § Rules Ledgr doesn't model: survivor step-up at a first death.
  "A first death: both spouses are planned to the end. Ledgr shows no survivor benefit and no lower spending. The survivor would file as single, so tax on the same income would be higher than shown.",
  // RET-12, WDR-21 Gaps; CALCULATIONS § Rules Ledgr doesn't model: IRC 1014.
  "An heir's step-up in basis: the Bracket Ceiling and withdrawal-strategy rankings value the money left at the end as if sold. So a brokerage's gain left then is taxed.",
  // RET-21: locked money is locked until 59½, or the Rule of 55 for the plan of the job left.
  EARLY_ACCESS_NOT_COVERED,
  // RET-23: every HSA draw is priced as non-medical.
  "Medical use of HSA money in retirement: Ledgr taxes every HSA withdrawal as non-medical, so the tax shown can be high.",
  // ENG-07: contributions are credited before the year's growth; draws leave at its start.
  "Timing inside a year: each year's contributions earn a full year of growth, and each retirement year's withdrawals leave in January.",
  // ENG-15 Gaps: the retirement year's work months aren't drawn for.
  "Spending above your pay in the months you work in the year the last of you retires: Ledgr counts that pay as enough for those months.",
  // CALCULATIONS § Rules Ledgr doesn't model: 457(b), SIMPLE and SEP limits.
  "457(b), SIMPLE IRA and SEP IRA accounts: each has its own limit, so an account entered as another type gets the wrong limit.",
  // TAX-03; `lib/pure/tax/tax.ts`.
  "Itemized deductions: every year takes the standard deduction.",
  // CALCULATIONS § Rules Ledgr doesn't model: Medicare Part B and D base premiums.
  "Standard Medicare Part B and D premiums: only the income-based surcharge is counted, so put the premiums in your Retirement budget.",
  // TAX-22; CALCULATIONS § Rules Ledgr doesn't model: later years' senior deduction.
  "The senior deduction after the plan's first year: Ledgr phases it out on the year before's income, so the tax can read high the year after you stop work.",
  // TAX-01 Gaps: no MFS.
  "Married filing separately, which isn't a supported filing status.",
  // TAX-01 Gaps: no credits.
  "Tax credits, such as the child tax credit: none is subtracted, so the tax shown can be more than you'd owe.",
  // TAX-03, TAX-21: the §63(f) blindness add-on.
  "The extra standard deduction for blindness.",
  // LIM-06, LIM-18 Gaps.
  "Payroll stopping at the 401(k) limit, and an employer's match true-up: a year's contributions are spread over all its paychecks.",
  // LIM-08 Gaps: coverage after a job ends.
  "HSA coverage after a job ends (COBRA or a spouse's plan): the HSA limit ends with the job's HSA.",
  // LIM-08 Gaps: the per-spouse family ceiling.
  "Each spouse's share of a family HSA limit when one spouse's HSA job ends during the year.",
  // LIM-06: no input for money put in at an employer that isn't a job.
  "Money you put in this year at an employer you haven't entered as a job: it isn't counted against this year's limit.",
  // TAX-33; CALCULATIONS § Rules Ledgr doesn't model: IRC 219(g).
  "A pension, or a plan you haven't entered, as a plan at work: the Traditional IRA deduction doesn't shrink for it, so the tax shown can be less than you'd owe.",
  // CALCULATIONS § Rules Ledgr doesn't model: IRC 414(v)(7).
  "The required Roth catch-up for high earners from 2026: catch-up money stays in the account type you chose.",
  // CALCULATIONS § Rules Ledgr doesn't model: IRC 402(g)(7).
  "The 403(b) 15-year catch-up.",
  // CALCULATIONS § Rules Ledgr doesn't model: IRC 6433.
  "The Saver's Match.",
  // DESIGN § Contributions and limits: the match is always traditional.
  "A Roth employer match: the match always goes in pre-tax.",
  // `household-timeline.ts`: ages count from the primary person.
  "Growth by each person's age: the Money Guy rule and the built-in mixes use the primary person's age. They count the household as retired when the last earner retires.",
  // `limitCoverage`; `chooseSpousesHint` in display-labels/people.ts.
  "Each spouse's own family HSA limit with three or more people: until you choose the spouses in Settings → People, each spouse gets the full family limit.",
  // ENG-20 Gaps: average cost.
  "Brokerage cost basis by lot: a sale's gain is its share of the account's whole gain (average cost), and losses aren't realized.",
  // SIM-18 Gaps: growth is before fund fees.
  "Fund fees (expense ratios): returns are index returns before fees, so a fund's yearly fee lowers real results. A 0.05% fee takes about 1.5% off the balance over 30 years, and 0.5% about 14%.",
];
