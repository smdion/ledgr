/** The way forward from each empty page (`EmptyState`'s `link`): where the data
 *  the page is missing is entered. */

import {
  profilesHref,
  RETIREMENT_PROFILE_PLACE,
  SALARY_PROFILE_PLACE,
} from "../profile-tabs";
import { settingsHref, settingsLocationLabel } from "../settings-sections";

export const EMPTY_PAGE_LINKS = {
  snapshot: {
    href: "/portfolio",
    label: "Add a portfolio snapshot on the Portfolio page →",
  },
  job: { href: "/historical", label: "Add a job on the Historical page →" },
  salaryProfile: {
    href: profilesHref("salary"),
    label: `Make one active on ${SALARY_PROFILE_PLACE} →`,
  },
  person: {
    href: settingsHref("general", "people"),
    label: `Add a person in ${settingsLocationLabel("general", "people")} →`,
  },
  budgetApp: {
    href: settingsHref("integrations"),
    label: `Connect a budget app in ${settingsLocationLabel("integrations")} →`,
  },
  retirement: {
    href: profilesHref("retirement"),
    label: `Set up retirement on ${RETIREMENT_PROFILE_PLACE}`,
  },
} as const;
