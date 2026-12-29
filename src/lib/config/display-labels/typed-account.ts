/** Why an account typed beside its balance can't be saved (`typedAccountRefusal`), as the New
 *  Snapshot form and the server both say it. */
import { CONTRIBUTION_SETTINGS_PLACE } from "../contribution-settings-place";

export function typedAccountRefusalText<Stored extends string>(
  reason: "closed" | "category",
  { name, category }: { name: string; category: Stored },
): string {
  return reason === "closed"
    ? `${name} is closed. Reopen it on ${CONTRIBUTION_SETTINGS_PLACE} to give it a balance.`
    : `You already have ${name}, and its category is ${category}. Choose ${category}, or change its category on ${CONTRIBUTION_SETTINGS_PLACE}.`;
}
