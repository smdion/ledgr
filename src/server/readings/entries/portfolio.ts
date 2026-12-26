/** The Account Balances reading: the latest portfolio snapshot's balances, grouped. */
import { z } from "zod/v4";
import type { PortfolioReading } from "@/lib/pure/net-worth/portfolio-reading";
import { defineReading } from "@/server/readings/define";
import type {
  EnvelopeParts,
  FigureBuilder,
  FigureId,
} from "@/server/readings/envelope";
import { ledgr } from "@/server/readings/ledgr-text";
import { PORTFOLIO_MEANINGS as M } from "@/server/readings/meanings/portfolio";
import { LABEL_LIMIT, untrusted } from "@/server/tools/privacy";

const SHOWN_ON = { page: "Portfolio", card: "Account Balances" };

const SPECS = {
  total: { meaning: M.total, basis: "recorded" },
  byAccountType: { meaning: M.byAccountType, basis: "recorded" },
  byInstitution: { meaning: M.byInstitution, basis: "recorded" },
  byPerson: { meaning: M.byPerson, basis: "recorded" },
  byPersonAndTaxType: { meaning: M.byPersonAndTaxType, basis: "recorded" },
  byTaxBucket: { meaning: M.byTaxBucket, basis: "recorded" },
  byAccount: { meaning: M.byAccount, basis: "recorded" },
} as const;
type Name = keyof typeof SPECS;
type F = FigureBuilder<Name>;
type Rows = PortfolioReading["byAccount"];

/** Every balance as recorded on the snapshot's day; each row's label is Ledgr's (account
 *  and tax types) or text a person typed (institutions, names, account names). */
function figuresOf(r: PortfolioReading, f: F): FigureId[] {
  if (r.leads === "none") return [];
  const dollars = { recordedOn: r.snapshotDate };
  const rows = (name: Name, list: Rows, typed: boolean) =>
    list.map((x) =>
      f.money(name, x.amount, {
        dollars,
        row: typed ? untrusted(x.label, LABEL_LIMIT) : ledgr(x.label),
      }),
    );
  return [
    f.money("total", r.total, { dollars }),
    ...rows("byAccountType", r.byAccountType, false),
    ...rows("byInstitution", r.byInstitution, true),
    ...rows("byPerson", r.byPerson, true),
    ...rows("byPersonAndTaxType", r.byPersonAndTaxType, true),
    ...rows("byTaxBucket", r.byTaxBucket, false),
    ...rows("byAccount", r.byAccount, true),
  ];
}

function portfolioParts(r: PortfolioReading, f: F): EnvelopeParts {
  const figures = figuresOf(r, f);
  return {
    asOf: null,
    // The sentence quotes no name or amount: it is Ledgr's own.
    pageSays: { template: ledgr(r.sentence), figures: [] },
    answers:
      figures.length > 0 ? [{ basis: "recorded", leads: true, figures }] : [],
    missing:
      r.verdict.kind === "noSnapshot"
        ? [
            {
              key: "snapshot",
              label: ledgr("Portfolio snapshot"),
              status: "notEntered",
              says: ledgr(r.sentence),
              enterOn: {
                page: ledgr("Portfolio"),
                card: ledgr("Account Balances"),
              },
            },
          ]
        : [],
    // The envelope sends each note as untrusted: a note can quote an account name.
    notes: r.notes,
    leavesOut: [
      ledgr(
        "Earlier snapshots, holdings and account numbers: only the latest snapshot's grouped balances are sent.",
      ),
    ],
  };
}

export const portfolio = defineReading({
  key: "portfolio",
  procedure: "projection.readings.getPortfolio",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "portfolio_balances",
    answers:
      "Call this for the household's account balances in its latest portfolio snapshot: the total, and the balances by account type, institution, person, person and tax type, tax bucket and account, as the Portfolio page's Account Balances card shows them. Each figure's `row` names its group or account.",
    notFor:
      "It doesn't give returns, contributions or fees over time: investment_performance does. It doesn't give the mix of funds and asset classes: asset_mix does. It doesn't give net worth: net_worth_history does.",
    input: z.strictObject({}),
    args: () => undefined,
  },
  read: () => ({ now: new Date(0) }),
  envelope: portfolioParts,
});
