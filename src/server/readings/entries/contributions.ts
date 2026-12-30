/** The contributions reading's figures, as the paycheck entry sends them: each person's
 *  contributions per account, paid through payroll and outside it, their money in so far and the
 *  room under each IRS limit, and the joint accounts'. */
import {
  ESTIMATED_MARK,
  PART_NOT_RECORDED_MARK,
} from "@/lib/config/display-labels/contributions";
import { NOT_RECORDED_LABEL } from "@/lib/config/display-labels/wealth";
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
const soFar = (meaning: FigureSpec["meaning"]): FigureSpec => ({
  ...money(meaning),
  period: "this year, through today",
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
  soFarEmployee: soFar(M.soFarEmployee),
  soFarEmployer: soFar(M.soFarEmployer),
  soFarKnown: { meaning: M.soFarKnown, basis: "setting", shownOn },
  yearLimit: money(M.yearLimit),
  roomAfterPlan: money(M.roomAfterPlan),
  roomToday: money(M.roomToday),
  overLimitBy: money(M.overLimitBy),
  totalWithoutMatch: money(M.totalWithoutMatch),
  totalWithMatch: money(M.totalWithMatch),
} satisfies Record<string, FigureSpec>;

type F = FigureBuilder<keyof typeof CONTRIBUTION_SPECS>;
type Group = Pick<
  ContributionsReading["joint"],
  "accounts" | "totalWithoutMatch" | "totalWithMatch"
>;
type Account = Group["accounts"][number];

/** An account's money in so far, and in the page's words what of it isn't recorded. */
function soFarFigures(
  f: F,
  { money, isEstimated, notRecorded }: Account["soFar"],
): FigureId[] {
  if (money === null) return [f.text("soFarKnown", ledgr(NOT_RECORDED_LABEL))];
  const marks = [
    ...(isEstimated ? [ESTIMATED_MARK] : []),
    ...(notRecorded === "part" ? [PART_NOT_RECORDED_MARK] : []),
  ];
  return [
    f.money("soFarEmployee", money.employee),
    f.money("soFarEmployer", money.employerMatch),
    ...(marks.length > 0
      ? [f.text("soFarKnown", ledgr(marks.join(", ")))]
      : []),
  ];
}

/** Each account's figures under its label, then the totals. */
function groupFigures(f: F, group: Group): FigureId[] {
  const accounts = group.accounts.flatMap((a) =>
    f.within("account", untrusted(a.label, LABEL_LIMIT), () => [
      f.money("employee", a.employee),
      f.money("throughPayroll", a.throughPayroll),
      f.money("outsidePayroll", a.outsidePayroll),
      f.money("fromBonus", a.fromBonus),
      f.money("employerMatch", a.employerMatch),
      ...soFarFigures(f, a.soFar),
    ]),
  );
  return [
    ...accounts,
    f.money("totalWithoutMatch", group.totalWithoutMatch),
    f.money("totalWithMatch", group.totalWithMatch),
  ];
}

/** The figures of one person, inside their name; `noActiveJob`: nothing of theirs is planned, though
 *  a job that ended this year may have put money in. */
export const personContributions = (
  f: F,
  person: ContributionsReading["people"][number],
): FigureId[] => [
  ...(person.status === "noActiveJob"
    ? [f.yesNo("contributionsCounted", false)]
    : groupFigures(f, person)),
  ...person.pastAccounts.flatMap((a) =>
    f.within("account", untrusted(a.label, LABEL_LIMIT), () =>
      soFarFigures(f, a.soFar),
    ),
  ),
  ...person.limits.flatMap((l) =>
    f.within("account", ledgr(l.label), () => [
      f.money("yearLimit", l.limit),
      f.money("roomAfterPlan", l.roomAfterPlan),
      ...(l.roomToday === null ? [] : [f.money("roomToday", l.roomToday)]),
      ...(l.overBy > 0 ? [f.money("overLimitBy", l.overBy)] : []),
    ]),
  ),
];

/** The joint accounts' figures, under "Joint accounts". */
export const jointContributions = (
  f: F,
  joint: ContributionsReading["joint"],
): FigureId[] =>
  joint.accounts.length === 0
    ? []
    : f.within("joint", ledgr("Joint accounts"), () => groupFigures(f, joint));
