// The Portfolio page's Account Balances reading's sentence. It quotes no account, institution
// or person name, and no amount, so the chat sends it as it stands.

export const PORTFOLIO_SENTENCES = {
  noSnapshot:
    "No portfolio snapshot is saved yet, so Ledgr has no account balances. Add one on the Portfolio page.",
  noMoney: (day: string) =>
    `The latest portfolio snapshot, from ${day}, holds no money.`,
  balances: (day: string) =>
    `Account balances from the latest portfolio snapshot, ${day}, grouped as the Portfolio page's Account Balances card groups them.`,
} as const;
