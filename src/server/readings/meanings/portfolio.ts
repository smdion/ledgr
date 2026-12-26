/** What each figure of the Account Balances reading means, in the Portfolio page's words. */
import type { Meaning } from "@/server/tools/figures";

const SNAPSHOT = "in the latest portfolio snapshot";

export const PORTFOLIO_MEANINGS = {
  total: {
    label: "All account balances",
    means: `Every account's balance ${SNAPSHOT}, added up: Retirement and Portfolio accounts alike.`,
    calculation: "HH-59",
  },
  byAccountType: {
    label: "Balance by account type",
    means: `The balances of every account of one type ${SNAPSHOT}; an account tracked in Ledgr counts under its tracked type.`,
    calculation: "HH-59",
  },
  byInstitution: {
    label: "Balance by institution",
    means: `The balances held at one institution ${SNAPSHOT}.`,
    calculation: "HH-59",
  },
  byPerson: {
    label: "Balance by person",
    means: `The balances one person owns ${SNAPSHOT}; joint accounts count under Joint.`,
    calculation: "HH-59",
  },
  byPersonAndTaxType: {
    label: "Balance by person and tax type",
    means: `The balances one person owns of one tax type ${SNAPSHOT}.`,
    calculation: "HH-59",
  },
  byTaxBucket: {
    label: "Balance by tax bucket",
    means: `The balances of one tax type ${SNAPSHOT} (pre-tax, Roth, HSA or after-tax), by the type each row is booked under.`,
    calculation: "HH-59",
  },
  byAccount: {
    label: "Balance of one account",
    means: `One active account's balance ${SNAPSHOT}, its parts added up.`,
    calculation: "HH-59",
  },
} satisfies Record<string, Meaning>;
