/** A saved value Ledgr can't use: what a page that needs it says in place of its figures, and
 *  the screen where it is set again. The server finds them (server/services/stored-values). */
import { formatList } from "@/lib/utils/format-list";
import {
  CONTRIBUTION_PROFILE_PLACE,
  profilesHref,
  RETIREMENT_PROFILE_PLACE,
} from "./profile-tabs";

/** Each screen that sets such a value again: what to do there, its name and its link. */
const FIXES = {
  retirement: {
    step: "choose it again on",
    place: RETIREMENT_PROFILE_PLACE,
    href: profilesHref("retirement"),
  },
  changesByYear: {
    step: "delete that year or type it again under",
    place: "Retirement → Changes by year",
    href: "/retirement",
  },
  snapshot: {
    step: "choose a snapshot on",
    place: "Retirement",
    href: "/retirement",
  },
  salary: {
    step: "enter it again on",
    place: "Profiles → Salary",
    href: profilesHref("salary"),
  },
  contributions: {
    step: "enter it again on",
    place: CONTRIBUTION_PROFILE_PLACE,
    href: profilesHref("contributions"),
  },
} as const;

export type StoredProblem = {
  /** The record that holds it: `Retirement Profile "Main plan"`. */
  record: string;
  /** What is saved and why it can't be used, with no full stop. */
  problem: string;
  fix: keyof typeof FIXES;
};

export const fixOf = (problem: StoredProblem) => FIXES[problem.fix];

/** The step that mends it, for an admin, or for someone who has to ask one. */
export const stepText = (problem: StoredProblem, admin: boolean) => {
  const { step } = fixOf(problem);
  return admin
    ? step.charAt(0).toUpperCase() + step.slice(1)
    : `Ask an admin to ${step}`;
};

export const PAGE_WAITS_TITLE = "This page can't be worked out yet.";
export const PAGE_WAITS_END =
  "Nothing was changed, and your other pages still work.";

export const cantUseText = (count: number) =>
  `Ledgr can't use ${count === 1 ? "one saved setting" : `${count} saved settings`}:`;

/** Over Changes by year or the planned Brokerage events: the years of those that can't be read. */
export function unreadableYearsText(
  years: readonly string[],
  areEvents: boolean,
  admin: boolean,
): string {
  const list = formatList([...years]);
  const what = areEvents
    ? `A planned event for ${list} is saved in a form Ledgr can't read, so this page leaves it out.`
    : `${list.charAt(0).toUpperCase()}${list.slice(1)} in Changes by year ${years.length === 1 ? "is" : "are"} saved in a form Ledgr can't read.`;
  if (!admin) return what;
  return `${what} ${areEvents ? "Delete it, then add it again." : "Type it again below, or delete it."}`;
}

/** The title over a restored backup's values to set again. */
export const restoredTitle = (count: number) =>
  `Restored. ${count === 1 ? "One setting needs" : `${count} settings need`} you.`;

export const problemText = ({ record, problem }: StoredProblem) =>
  `${record}: ${problem}.`;

/** The whole message as plain text, for a reader with no page. */
export function storedProblemsText(problems: readonly StoredProblem[]): string {
  const lines = problems.map(
    (p) => `${problemText(p)} ${stepText(p, true)} ${fixOf(p).place}.`,
  );
  return [
    PAGE_WAITS_TITLE,
    cantUseText(problems.length),
    ...lines,
    PAGE_WAITS_END,
  ].join(" ");
}
