/** The Retirement page's tabs: Projection, Strategy Comparison and Projection Health. */
import type { ReactNode } from "react";
import { Tabs } from "@/components/ui/tabs";
import type { FocusStateValue } from "@/lib/config/focus-topics";

type RetirementTab = FocusStateValue<"retirementTab">;

const TABS: readonly {
  value: RetirementTab;
  label: ReactNode;
  ariaLabel?: string;
}[] = [
  { value: "projection", label: "Projection" },
  {
    value: "comparison",
    ariaLabel: "Strategy Comparison",
    label: (
      <>
        <span aria-hidden="true" className="sm:hidden">
          Comparison
        </span>
        <span aria-hidden="true" className="hidden sm:inline">
          Strategy Comparison
        </span>
      </>
    ),
  },
  { value: "planHealth", label: "Projection Health" },
];

type RetirementPageTabsProps = {
  pageTab: RetirementTab;
  setPageTab: (tab: RetirementTab) => void;
  setComparisonExpanded: (expanded: boolean) => void;
};
export function RetirementPageTabs({
  pageTab,
  setPageTab,
  setComparisonExpanded,
}: RetirementPageTabsProps) {
  return (
    <div className="mb-4 w-fit max-w-full print:hidden">
      <Tabs
        look="tray"
        value={pageTab}
        tabs={TABS}
        onChange={(tab) => {
          setPageTab(tab);
          if (tab === "comparison") setComparisonExpanded(true);
        }}
      />
    </div>
  );
}
