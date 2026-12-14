/** The contributions reading's figures, as the paycheck entry sends them: each person's
 *  contributions per account, paid through payroll and outside it, and the joint accounts'. */
import type { ContributionsReading } from "@/lib/pure/contributions/contributions-reading";
import type {
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import { ledgr } from "@/server/readings/ledgr-text";
import { CONTRIBUTION_MEANINGS as M } from "@/server/readings/meanings/contributions";
import { LABEL_LIMIT, untrusted } from "@/server/tools/privacy";

const shownOn = { page: "Paycheck", card: "Household Contribution Snapshot" };
const money = (meaning: FigureSpec["meaning"]): FigureSpec => ({
  meaning,
  basis: "setting",
  dollars: { today: true },
  shownOn,
});

export const CONTRIBUTION_SPECS = {
  contributionsCounted: {
    meaning: M.contributionsCounted,
    basis: "setting",
    shownOn,
  },
  employee: money(M.employee),
  throughPayroll: money(M.throughPayroll),
  outsidePayroll: money(M.outsidePayroll),
  fromBonus: money(M.fromBonus),
  employerMatch: money(M.employerMatch),
  totalWithoutMatch: money(M.totalWithoutMatch),
  totalWithMatch: money(M.totalWithMatch),
} satisfies Record<string, FigureSpec>;

type F = FigureBuilder<keyof typeof CONTRIBUTION_SPECS>;
type Group = Pick<
  ContributionsReading["joint"],
  "accounts" | "totalWithoutMatch" | "totalWithMatch"
>;

/** Each account's figures under its label, then the totals. */
function groupFigures(f: F, group: Group): FigureId[] {
  const accounts = group.accounts.flatMap((a) =>
    f.within("account", untrusted(a.label, LABEL_LIMIT), () => [
      f.money("employee", a.employee),
      f.money("throughPayroll", a.throughPayroll),
      f.money("outsidePayroll", a.outsidePayroll),
      f.money("fromBonus", a.fromBonus),
      f.money("employerMatch", a.employerMatch),
    ]),
  );
  return [
    ...accounts,
    f.money("totalWithoutMatch", group.totalWithoutMatch),
    f.money("totalWithMatch", group.totalWithMatch),
  ];
}

/** The figures of one person, inside their name. A person with no active job has none counted. */
export const personContributions = (
  f: F,
  person: ContributionsReading["people"][number],
): FigureId[] =>
  person.status === "noActiveJob"
    ? [f.yesNo("contributionsCounted", false)]
    : groupFigures(f, person);

/** The joint accounts' figures, under "Joint accounts". */
export const jointContributions = (
  f: F,
  joint: ContributionsReading["joint"],
): FigureId[] =>
  joint.accounts.length === 0
    ? []
    : f.within("joint", ledgr("Joint accounts"), () => groupFigures(f, joint));
