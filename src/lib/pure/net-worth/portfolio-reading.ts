/**
 * The Portfolio page's Account Balances reading: the latest snapshot's balances grouped by
 * account type, institution, person and tax bucket, and per account, from the page's own
 * breakdowns (portfolioBreakdowns).
 */
import { PORTFOLIO_SENTENCES as SAYS } from "@/lib/config/display-labels/portfolio-balances";
import { accountDisplayName } from "@/lib/utils/format";
import { portfolioBreakdowns } from "./portfolio-breakdowns";

type Breakdowns = NonNullable<ReturnType<typeof portfolioBreakdowns>>;
type Rows = Breakdowns["accountTypeRows"];
type Verdict = "balances" | "noMoney" | "noSnapshot";

export type PortfolioReading = {
  topic: "portfolio";
  verdict: { kind: Verdict };
  when: null;
  sentence: string;
  byAccountType: Rows;
  byInstitution: Rows;
  byPerson: Rows;
  byPersonAndTaxType: Rows;
  byTaxBucket: Rows;
  /** Each active tracked account the snapshot holds, largest first, by its shown name. */
  byAccount: { label: string; amount: number }[];
  /** Notes the page shows about the snapshot's rows (an owner who isn't in People). */
  notes: string[];
} & (
  | { leads: "snapshot"; snapshotDate: string; total: number }
  /** No snapshot to read (its day null with none saved). */
  | { leads: "none"; snapshotDate: string | null; total: null }
);

const none = (
  kind: Verdict,
  sentence: string,
  snapshotDate: string | null,
): PortfolioReading => ({
  topic: "portfolio",
  leads: "none",
  verdict: { kind },
  when: null,
  sentence,
  snapshotDate,
  total: null,
  byAccountType: [],
  byInstitution: [],
  byPerson: [],
  byPersonAndTaxType: [],
  byTaxBucket: [],
  byAccount: [],
  notes: [],
});

type Account = Parameters<typeof accountDisplayName>[0] &
  Parameters<typeof portfolioBreakdowns>[1][number];

/** The reading over the latest snapshot (or none), the tracked accounts and the people. */
export function portfolioReadingOf<A extends Account>(
  latest: {
    snapshotDate: string;
    rows: Parameters<typeof portfolioBreakdowns>[0];
  } | null,
  accounts: readonly A[],
  peopleMap: Map<number, string>,
): PortfolioReading {
  if (!latest) return none("noSnapshot", SAYS.noSnapshot, null);
  const b = portfolioBreakdowns(latest.rows, accounts, peopleMap);
  if (!b)
    return none(
      "noMoney",
      SAYS.noMoney(latest.snapshotDate),
      latest.snapshotDate,
    );
  return {
    topic: "portfolio",
    leads: "snapshot",
    verdict: { kind: "balances" },
    when: null,
    sentence: SAYS.balances(latest.snapshotDate),
    snapshotDate: latest.snapshotDate,
    total: b.portfolioTotal,
    byAccountType: b.accountTypeRows,
    byInstitution: b.institutionRows,
    byPerson: b.personRows,
    byPersonAndTaxType: b.personDetailRows,
    byTaxBucket: b.taxRows,
    byAccount: b.activeAccounts.map((a) => {
      const amount = b.balanceByPerformanceId.get(a.id);
      // activeAccounts holds only the accounts the snapshot has a balance for.
      if (amount === undefined)
        throw new Error(`No balance for account ${a.id}`);
      return { label: accountDisplayName(a), amount };
    }),
    notes: b.ownerNotes,
  };
}
