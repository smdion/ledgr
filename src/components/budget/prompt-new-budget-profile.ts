import { promptText } from "@/components/ui/confirm-dialog";

/** "+ New" for a Budget Profile, on the Budget page and Profiles → Savings: asks for its name. */
export async function promptNewBudgetProfile(
  create: (name: string) => void,
): Promise<void> {
  const name = await promptText(
    "New budget profile name:",
    "e.g. Aggressive Savings",
  );
  if (name) create(name);
}
