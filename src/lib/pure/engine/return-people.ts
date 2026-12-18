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

type ReturnPeople = readonly ReturnInput["people"][number][];

/** Each input's return people with the fields they were read from, kept until one of those
 *  fields changes: the engine asks several times a year. */
const returnPeopleOf = new WeakMap<
  ReturnInput,
  { from: readonly unknown[]; people: ReturnPeople }
>();

/** The people on the return; a one-person return's filer is the chosen one, else the primary
 *  person. Each stored spouse comes from their Social Security entry. */
export function returnPeople(input: ReturnInput): ReturnPeople {
  const from = [
    input.filingStatus,
    input.people,
    input.primaryPersonId,
    input.returnFilerPersonId,
    input.socialSecurityEntries,
  ];
  const kept = returnPeopleOf.get(input);
  if (kept?.from.every((value, i) => value === from[i])) return kept.people;
  const people = readReturnPeople(input);
  returnPeopleOf.set(input, { from, people });
  return people;
}

function readReturnPeople(input: ReturnInput): ReturnPeople {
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
