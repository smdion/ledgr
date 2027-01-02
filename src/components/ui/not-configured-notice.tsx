import {
  PROJECTION_NOT_CONFIGURED_MESSAGE,
  type ProjectionNotConfigured,
} from "@/lib/pure/simulation/not-configured";
import Link from "next/link";
import {
  CHOOSE_GROWTH,
  TYPE_RATES,
} from "@/lib/config/display-labels/growth-choice";
import { profilesHref } from "@/lib/config/profile-tabs";
import { Callout } from "./callout";

const PROFILE = profilesHref("retirement");

/** The reasons the household fixes on a page of its own, each with its link. */
export const FIXED_ON: Partial<
  Record<ProjectionNotConfigured, { href: string; words: string }>
> = {
  no_growth_choice: { href: PROFILE, words: CHOOSE_GROWTH },
  no_typed_rates: { href: PROFILE, words: TYPE_RATES },
  no_retirement_budget: { href: PROFILE, words: "Set the amount" },
  no_filing_status: { href: "/taxes", words: "Choose it on Taxes" },
};

/** Why a projection or Simulation can't run, as a procedure's
 *  `notConfigured` names it; what a projection misses links to where it's set. */
export function NotConfiguredNotice({
  reason,
}: {
  reason: ProjectionNotConfigured;
}) {
  const link = FIXED_ON[reason];
  return (
    <Callout tone="warn">
      {PROJECTION_NOT_CONFIGURED_MESSAGE[reason]}
      {link && (
        <>
          {" "}
          <Link href={link.href} className="underline">
            {link.words}
          </Link>
        </>
      )}
    </Callout>
  );
}
