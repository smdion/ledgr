/** What the "Close <year>" window says. `over` is whether the year's Dec 31 has come. */
import { formatCurrency, formatDate } from "@/lib/utils/format";

export const CLOSE_YEAR_STEPS = [
  "Balances",
  "Money in and out",
  "Cash, home and debts",
  "Review and close",
] as const;

/** Step 3's boxes, by their field. */
export const CLOSE_YEAR_FIELD_LABELS = {
  cash: "Cash",
  houseValue: "Home value",
  otherLiabilities: "Other debts",
  grossIncome: "Household gross income",
} as const;

export const closeYearHelp = (year: number) =>
  `Records ${year}'s year-end figures and starts ${year + 1} from them. You can still correct a closed year in the Performance table.`;

/** On Historical, under the badge of a year that is over but not closed. */
export const notClosedLines = (year: number) => [
  `${year} is over but not closed yet. Its cash, home value and other debts are what Ledgr has now.`,
  `Closing ${year} on the Performance page records its figures.`,
];

/** Before Dec 31: what closing now would record. */
export const notOverWarning = (year: number, started: boolean) =>
  started
    ? `${year} isn't over yet. If you close it now, today's balances become its ending balances, and ${year + 1} starts from them.`
    : `${year} hasn't started yet. Close it after December 31, ${year}.`;

export const balancesIntro = (date: string, over: boolean) =>
  over
    ? `Enter what each account held on ${formatDate(date, "long")}. Your statements show it.`
    : `Enter what each account holds today, ${formatDate(date, "long")}.`;

export const BALANCES_NOTES = {
  closedAccount: (year: number, over: boolean) =>
    `An account marked closed counts as $0. If it ${over ? "held money on December 31" : "still holds money"}, reopen it, close ${year}, then mark it closed again.`,
  noPermission:
    "You don't have permission to save balances. Someone who does can save them on the Portfolio page. Or continue and type the ending balances in the next step.",
  noSnapshot:
    "There is no earlier snapshot to start from. Continue and type the ending balances in the next step.",
  saved: (date: string, total: number) =>
    `You already saved balances for ${formatDate(date, "long")}: ${formatCurrency(total)} in total. To change them, go to Portfolio → Snapshots.`,
};

export const moneyIntro = (year: number) =>
  `Check what went into and came out of each account in ${year}.`;

export const figuresIntro = (year: number, over: boolean) =>
  `These are the figures Ledgr has now. Change any that ${over ? `were different on December 31, ${year}` : "are wrong"}. Your changes apply to ${year} only.`;

export const cashSourceNote = (fetchedOn: string | null) =>
  fetchedOn === null
    ? "From the cash figure you entered."
    : `From your budget app, last updated ${formatDate(fetchedOn, "long")}.`;

export const FIGURE_NOTES = {
  mortgage:
    "Worked out from your loan. To change it, edit the loan on Liabilities.",
  otherAssets: "From the Assets page.",
  incomeBlank:
    "Leave it blank if you don't know. Scores that need it will show a dash. Enter 0 if there was none.",
};

export const incomeLabel = (year: number) =>
  `Household gross income for ${year} (optional)`;

const andList = (items: readonly string[]) =>
  new Intl.ListFormat("en-US", { type: "conjunction" }).format(items);

/** Where the income box's figure is from, or whose pay it waits for; null with nothing known. */
export function incomeNote(
  income: {
    estimate: number | null;
    known: readonly { name: string; amount: number }[];
    missing: readonly string[];
  },
  year: number,
): string | null {
  const { estimate, known, missing } = income;
  if (estimate !== null)
    return known.length > 0 && missing.length === 0
      ? "Ledgr's estimate: the pay entered on Historical, or else each job's paychecks on your Salary Profile, from its first day to its last. A job that is in neither isn't counted. Change it if you know the real figure."
      : `The income already recorded for ${year}.`;
  const noPay = `no ${year} pay for ${andList(missing)}. Enter the total if you know it.`;
  if (known.length > 0) {
    const amounts = known.map(
      (k) => `${formatCurrency(k.amount, 0)} for ${k.name}`,
    );
    return `Ledgr has ${andList(amounts)}, but ${noPay}`;
  }
  return missing.length > 0 ? `Ledgr has ${noPay}` : null;
}

/** Names how many linked accounts the budget app doesn't list, whose money the cash and other
 *  debts shown leave out. */
export function missingLinkedWarnings(
  {
    cashAccounts,
    creditCards,
  }: {
    cashAccounts: number;
    creditCards: number;
  },
  over: boolean,
): { cash: string[]; debts: string[] } {
  const list = "in your budget app's list";
  const held = over ? "held money on December 31" : "still holds money";
  const heldMany = over ? "held money on December 31" : "still hold money";
  const owed = over ? "owed money on December 31" : "still owe money";
  const cash =
    cashAccounts === 1
      ? `1 linked cash account isn't ${list}, so its money isn't counted here. Add it if it ${held}.`
      : `${cashAccounts} linked cash accounts aren't ${list}, so their money isn't counted here. Add it if they ${heldMany}.`;
  const debts =
    creditCards === 1
      ? `1 linked credit card isn't ${list}, so what you owed on it isn't counted here. Add it if you ${owed}.`
      : `${creditCards} linked credit cards aren't ${list}, so what you owed on them isn't counted here. Add it if you ${owed}.`;
  return {
    cash: cashAccounts > 0 ? [cash] : [],
    debts: creditCards > 0 ? [debts] : [],
  };
}

export const netWorthLabel = (year: number, over: boolean) =>
  over
    ? `Net worth on December 31, ${year}`
    : `Net worth to record for ${year}`;
