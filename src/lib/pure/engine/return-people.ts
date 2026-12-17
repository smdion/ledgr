/** The engine's people on the household's return (returnPersonIds). */
import type { AgeRuleKey } from "@/lib/config/age-rules";
import { countReachingAgeRule, reachesAgeRule } from "@/lib/pure/household/age";
import { returnPersonIds } from "@/lib/pure/tax/return-people";
import type { ProjectionInput } from "./types";

type ReturnInput = Pick<
  ProjectionInput,
  | "filingStatus"
  | "people"
  | "primaryPersonId"
  | "returnFilerPersonId"
  | "socialSecurityEntries"
  | "perPersonBirthYears"
>;

/** The people on the return; a one-person return's filer is the chosen one, else the primary
 *  person. Each stored spouse comes from their Social Security entry. */
export function returnPeople(input: ReturnInput) {
  const spouseOf = new Map(
    (input.socialSecurityEntries ?? []).map((e) => [
      e.personId,
      e.spousePersonId,
    ]),
  );
  const ids = returnPersonIds(
    input.filingStatus,
    input.people.map((p) => ({
      id: p.personId,
      spouseId: spouseOf.get(p.personId) ?? null,
    })),
    [input.returnFilerPersonId, input.primaryPersonId],
  );
  return input.people.filter((p) => ids.includes(p.personId));
}

/** How many people on the return meet `rule` in `year`. With no people sent, the household's
 *  count (countReachingAgeRule). */
export function countOnReturn(
  input: ReturnInput,
  representativeAge: number,
  rule: AgeRuleKey,
  year: number,
): number {
  if (input.people.length === 0)
    return countReachingAgeRule(
      input.perPersonBirthYears,
      representativeAge,
      rule,
      year,
    );
  return returnPeople(input).filter((p) =>
    reachesAgeRule(p.birthYear, rule, year),
  ).length;
}
