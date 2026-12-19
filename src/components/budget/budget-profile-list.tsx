"use client";

/** The budget profile list wired to its mutations, under the `budget` permission. */

import { hasPermission, useUser } from "@/lib/context/user-context";
import { BudgetProfileSidebar } from "./budget-profile-sidebar";
import { useBudgetProfileMutations } from "./use-budget-profile-mutations";
import { useDuplicateProfile } from "./use-duplicate-profile";

type SidebarProps = React.ComponentProps<typeof BudgetProfileSidebar>;

export function BudgetProfileList(
  props: Pick<
    SidebarProps,
    | "profiles"
    | "displayProfileId"
    | "apiService"
    | "apiLink"
    | "onSelectProfile"
  >,
) {
  const canEdit = hasPermission(useUser(), "budget");
  const {
    setActiveProfile,
    createProfile,
    deleteProfile,
    renameProfile,
    duplicateProfile,
  } = useBudgetProfileMutations();
  const { duplicate } = useDuplicateProfile(duplicateProfile);

  return (
    <BudgetProfileSidebar
      {...props}
      canEdit={canEdit}
      onRename={(id, name) => renameProfile.mutate({ id, name })}
      onCreateProfile={(name) => createProfile.mutate({ name })}
      onSetActiveProfile={(id) => setActiveProfile.mutate({ id })}
      onDeleteProfile={(id) => deleteProfile.mutate({ id })}
      onDuplicateProfile={duplicate}
    />
  );
}
