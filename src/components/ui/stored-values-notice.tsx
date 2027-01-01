"use client";

import Link from "next/link";
import {
  cantUseText,
  fixOf,
  PAGE_WAITS_END,
  PAGE_WAITS_TITLE,
  problemText,
  stepText,
  type StoredProblem,
} from "@/lib/config/stored-problems";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { Callout } from "./callout";

/** Where a saved value is set again: a link for an admin, who can set it. */
export function FixPlace({
  problem,
  admin,
}: {
  problem: StoredProblem;
  admin: boolean;
}) {
  const { place, href } = fixOf(problem);
  if (!admin) return place;
  return (
    <Link href={href} className="font-semibold underline">
      {place}
    </Link>
  );
}

/** In place of figures that read a saved value Ledgr can't use: each one, and where to set it
 *  again. With one, the step closes the message; with more, each has its own. */
export function StoredValuesNotice({
  problems,
}: {
  problems: readonly StoredProblem[];
}) {
  const admin = isAdmin(useUser());
  const step = (problem: StoredProblem) => (
    <>
      {stepText(problem, admin)} <FixPlace problem={problem} admin={admin} />.
    </>
  );
  const [only, ...more] = problems;
  return (
    <Callout tone="warn" title={PAGE_WAITS_TITLE}>
      {cantUseText(problems.length)}
      <ul className="my-1 list-disc pl-4">
        {problems.map((problem) => (
          <li key={`${problem.record}|${problem.problem}`}>
            {problemText(problem)}
            {more.length > 0 && <> {step(problem)}</>}
          </li>
        ))}
      </ul>
      <p>
        {only && more.length === 0 && <>{step(only)} </>}
        {PAGE_WAITS_END}
      </p>
    </Callout>
  );
}
