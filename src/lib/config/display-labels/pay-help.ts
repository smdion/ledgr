// The Paycheck page's tips and its pay stub words, apart from the display-labels index so the
// other pages don't bundle them.

/** A pay stub check's finding, by its status. */
export const PAYSTUB_STATUS_LABELS = {
  match: "Matches",
  off: "Off",
  skipped: "Not compared",
} as const;

/** Deduction names shown in capitals, by their lowercase name. */
export const DEDUCTION_ACRONYMS: Record<string, string> = {
  hsa: "HSA",
  ira: "IRA",
  fsa: "FSA",
};

/** The pay stub's tips. */
export const PAY_STUB_TIPS = {
  grossPay: "Your total pay before any deductions or taxes are taken out",
  federalTaxable:
    "Gross pay minus before-tax deductions — what federal income tax is figured on",
  federalWithholding:
    "Federal income tax withheld based on your W-4 filing status and salary. This is your per-job withholding election — retirement projections use a separate filing status setting.",
  socialSecurity:
    "The year's Social Security rate on pay up to its wage base. In a year you pass that, this check shows the year's average.",
  medicare:
    "The year's Medicare rate on all pay. Each employer also holds back Additional Medicare once your pay there passes its threshold. In a year you pass that, this check shows the year's average. Your tax return settles the real amount.",
  netPay: "Your actual take-home amount after all deductions and taxes",
};

/** The Bonus section's tips. */
export const BONUS_TIPS = {
  goesTo:
    "Extra spending: the bonus isn't part of your budget. Living Costs shows its take-home as its own bar instead of counting it as unallocated.",
  multiplier:
    "Scales your bonus target — 1.0x means on-target, higher means exceeding expectations",
  actual:
    "Lock in this year's actual bonus once it's paid out, instead of the calculated salary x percent x multiplier. Only affects this calendar year — next year's projections still use the full formula.",
  paidOn:
    "Date when bonus is typically paid. Helps model contribution timing and cash flow.",
  federalSupplemental:
    "Bonuses use the flat supplemental withholding rate instead of your regular bracket. Bonus pay over $1,000,000 is withheld at the mandatory top rate.",
};

/** The pay schedule section's tips. */
export const PAY_SCHEDULE_TIPS = {
  knownPayday:
    "Any scheduled payday, not one moved for a weekend. It sets the days you're paid. Paid on the 15th and the last day? Enter a month's last day. Blank counts weekly and biweekly pay from the job's start date, twice-a-month pay on the 1st and 15th, and monthly pay on the 1st.",
  salaryDivisor:
    "What each check divides the salary by. Pay periods: the schedule's usual number, so a year with an extra payday pays an extra check. Year's paydays: this year's own count, so the year's pay stays the salary. It matters only in a year with more paydays than usual.",
  budgetPaychecks:
    "How many paychecks a month the budget counts on. Blank uses the usual number for the pay schedule.",
};

/** The note on a year with an unusual number of checks (yearPaycheckCount), and its picker. The days
 *  come formatted. */
export const PAYCHECK_COUNT_TEXT = {
  unusual: (count: number, year: number, usual: number) =>
    `${count} paychecks in ${year}, not the usual ${usual}`,
  /** This year's January 1 check is marked as paid the December before. */
  paidEarly: (count: number, year: number) =>
    `${count} paychecks in ${year}: your January 1 check was paid in December ${year - 1}`,
  /** The next year's January 1 check, not marked. */
  mayBeEarly: (nextYear: number) =>
    `Your January 1, ${nextYear} check may be paid in December`,
  paydays: (first: string, last: string, known: string | null) =>
    known === null
      ? `Paydays run from ${first} to ${last}, counted from your start date. Set a known payday to be sure.`
      : `Paydays run from ${first} to ${last}, counted from your known payday, ${known}.`,
  picker: (year: number) => `Paychecks in ${year}`,
  pickThisYear: (usual: number, year: number) =>
    `Pick ${usual} if your January 1 check was paid in December ${year - 1}.`,
  pickNextYear: (more: number, year: number) =>
    `Pick ${more} if your January 1, ${year + 1} check is paid in December ${year}.`,
} as const;

/** The Paycheck card's other tips. */
export const PAYCHECK_TIPS = {
  ficaShare: "Your share of FICA",
  w4Credits:
    "W-4 Step 3: the total you claimed for children and other credits, for the whole year. Each paycheck withholds its share less. Also enter your children's birth years on Taxes, so the tax you owe counts the credit too.",
  extraWithholding:
    "W-4 Step 4(c) — a flat extra amount added to federal withholding each paycheck, on top of the bracket calculation.",
  otherPay:
    "Lines on your stub's earnings side besides salary. A taxable benefit that isn't paid (e.g. group life insurance over $50k) adds to your taxes but not your take-home.",
  stubCheck:
    "Ledgr compares each figure with its own for the same check, and says what most likely explains a difference — a deduction taxed differently, a taxable benefit, or the W-4.",
};
