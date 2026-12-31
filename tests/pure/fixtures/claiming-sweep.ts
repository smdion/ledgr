/** The claiming-age sweep on a one-person fixture, each candidate built as the router builds it: the
 *  person's entry at that age, its amount adjusted for it. */
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { fraBirthYear } from "@/lib/config/social-security";
import {
  computeAdjustedBenefit,
  sweepClaimingAges,
} from "@/lib/pure/retirement/social-security";
import { primaryBenefit } from "./engine-input";

export function sweepOnePerson(
  input: ProjectionInput,
  person: { pia: number; dateOfBirth: string; ages?: number[] },
) {
  const cohort = fraBirthYear(person.dateOfBirth);
  return sweepClaimingAges({
    ...person,
    buildCandidateInput: (claimingAge) => ({
      ...input,
      socialSecurityEntries: primaryBenefit(
        input,
        computeAdjustedBenefit(person.pia, cohort, claimingAge * 12),
        claimingAge,
      ),
    }),
  });
}
