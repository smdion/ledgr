/** What the "Close <year>" window says. `over` is whether the year's Dec 31 has come. */

export const closeYearHelp = (year: number) =>
  `Records ${year}'s year-end figures and starts ${year + 1} from them. You can still correct a closed year in the Performance table.`;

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
