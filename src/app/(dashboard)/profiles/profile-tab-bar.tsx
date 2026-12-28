"use client";

import { useRouter } from "next/navigation";
import { ProfileLockToggle } from "@/components/ui/edit-lock-toggle";
import { Tabs } from "@/components/ui/tabs";
import {
  PROFILE_TABS,
  profilesHref,
  type ProfileTabKey,
} from "@/lib/config/profile-tabs";
import { hasPermission, useUser } from "@/lib/context/user-context";

/** The Profiles page's tabs, in the dependency chain's order (docs/DESIGN.md "Profiles and Plans: the rules"), and
 *  one padlock for every profile tab (EDIT_LOCK_KEYS.profileEditLocked). */
export function ProfileTabBar({
  activeTab,
  locked,
  onToggleLock,
}: {
  activeTab: ProfileTabKey;
  locked: boolean;
  onToggleLock: () => void;
}) {
  const user = useUser();
  const router = useRouter();
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 border-b">
      <Tabs
        look="underline-xs"
        value={activeTab}
        onChange={(tab) => router.replace(profilesHref(tab), { scroll: false })}
        tabs={PROFILE_TABS.filter(
          (t) => t.key !== "savings" || hasPermission(user, "savings"),
        ).map((t) => ({ value: t.key, label: t.label }))}
      />
      {activeTab !== "whatif" && activeTab !== "plans" && (
        <ProfileLockToggle
          className="ml-auto"
          locked={locked}
          onToggle={onToggleLock}
          disabled={
            activeTab === "savings"
              ? !hasPermission(user, "savings")
              : activeTab === "retirement"
                ? !hasPermission(user, "scenario")
                : !hasPermission(user, "contributionProfile")
          }
        />
      )}
    </div>
  );
}
