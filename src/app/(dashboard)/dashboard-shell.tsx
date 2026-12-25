"use client";

import { ScenarioProvider } from "@/lib/context/scenario-context";
import { ScenarioBar } from "@/components/layout/scenario-bar";
import { QuickSearch } from "@/components/layout/quick-search";
import { ChatButton } from "@/components/chat/chat-button";
import { MenuButton } from "@/components/layout/dashboard-layout";
import { usePrivacy } from "@/lib/context/privacy-context";
import { useHouseholdTimeZoneDefault } from "@/app/(dashboard)/use-household-timezone-default";

/** `chat`: whether the chat button can show at all (never on a demo-only server). */
export function DashboardShell({
  chat,
  children,
}: {
  chat: boolean;
  children: React.ReactNode;
}) {
  const { privacy } = usePrivacy();
  useHouseholdTimeZoneDefault();
  return (
    <ScenarioProvider>
      {/* Keyed on privacy so toggling remounts the page and every
          formatCurrency call re-runs against the new flag. */}
      <div
        key={privacy ? "private" : "public"}
        className="flex h-full flex-col"
      >
        {/* The header bar: the menu button, the scenario bar, then Ask. Below
            `sm` the scenario bar's parts join this row, and its view switch
            wraps to a full-width second row. */}
        <div className="bg-surface-primary border-default flex flex-wrap items-center border-b max-sm:pl-1 print:hidden">
          <MenuButton />
          <div className="min-w-0 flex-1 max-sm:contents">
            <ScenarioBar />
          </div>
          {chat && <ChatButton />}
        </div>
        <QuickSearch />
        {/* overflow-auto gives the page its own scroll region on screen;
            print drops it and the padding. */}
        <div className="flex-1 overflow-auto p-3 md:p-4 print:overflow-visible print:p-0">
          {children}
        </div>
      </div>
    </ScenarioProvider>
  );
}
