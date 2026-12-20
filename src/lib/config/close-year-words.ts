/** What closing a year says about the figures it shows. */

const appList = "in your budget app's list";

/** Names how many linked accounts the budget app doesn't list, whose money the cash and other
 *  debts shown leave out. */
export function missingLinkedWarnings({
  cashAccounts,
  creditCards,
}: {
  cashAccounts: number;
  creditCards: number;
}): string[] {
  const cash =
    cashAccounts === 1
      ? `1 linked cash account isn't ${appList}, so its money isn't counted here. Add it if it held money on December 31.`
      : `${cashAccounts} linked cash accounts aren't ${appList}, so their money isn't counted here. Add it if they held money on December 31.`;
  const cards =
    creditCards === 1
      ? `1 linked credit card isn't ${appList}, so what you owed on it isn't counted here. Add it if you owed money on December 31.`
      : `${creditCards} linked credit cards aren't ${appList}, so what you owed on them isn't counted here. Add it if you owed money on December 31.`;
  return [
    ...(cashAccounts > 0 ? [cash] : []),
    ...(creditCards > 0 ? [cards] : []),
  ];
}
