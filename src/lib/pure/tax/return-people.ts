/** The people on the household's return: the ones whose 65+ amounts it takes. */
import {
  filingRules,
  parseReturnFilingStatus,
  type SpouseLink,
} from "@/lib/config/filing-status";
import { iraSpouses } from "@/lib/pure/contributions/ira-compensation";

/** The ids on the return (IRC 63(f)(1), 151(d)(5)(C)): a joint return's spouses (iraSpouses), none
 *  for three or more people with no pair stored; a one-person return's filer, the first of
 *  `filerIds` in `people` (the chosen filer, then the primary person), else the first person. */
export function returnPersonIds(
  filingStatus: string | null | undefined,
  people: readonly SpouseLink[],
  filerIds: readonly (number | null | undefined)[],
): number[] {
  const status = parseReturnFilingStatus(filingStatus);
  if (status == null) return people.map((p) => p.id);
  if (filingRules(status).peopleOnReturn === 2)
    return people.length < 2
      ? people.map((p) => p.id)
      : iraSpouses(status, people);
  const filer =
    filerIds.flatMap((id) => people.filter((p) => p.id === id))[0] ?? people[0];
  return filer ? [filer.id] : [];
}
