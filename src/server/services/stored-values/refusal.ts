/** The stop for a saved value Ledgr can't use: the call fails, naming every one at once, and the
 *  page shows them with where to set each again (stored-values-notice.tsx). */
import { TRPCError } from "@trpc/server";
import {
  storedProblemsText,
  type StoredProblem,
} from "@/lib/config/stored-problems";

export class StoredValuesRefused extends TRPCError {
  constructor(readonly problems: readonly StoredProblem[]) {
    super({
      code: "PRECONDITION_FAILED",
      message: storedProblemsText(problems),
    });
    this.name = "StoredValuesRefused";
  }
}

/** Throws when there is one, each named once. */
export function refuseStoredProblems(problems: readonly StoredProblem[]): void {
  if (problems.length === 0) return;
  const byText = new Map(problems.map((p) => [`${p.record}|${p.problem}`, p]));
  throw new StoredValuesRefused([...byText.values()]);
}
