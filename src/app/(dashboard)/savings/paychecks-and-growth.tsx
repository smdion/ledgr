"use client";

/** The Goals tab's Paychecks & Growth: the pool's growth and the extra-paycheck rules. */

import type { RefObject } from "react";
import { CARD_TITLE } from "@/components/ui/card-title";
import { ExtraPaycheckRulesEditor } from "@/components/savings/extra-paycheck-rules-editor";
import { renderPoolGrowthLine } from "./pool-growth-line";

type PaychecksAndGrowthProps = {
  /** What a link to this tab scrolls to. */
  focusRef: RefObject<HTMLDivElement | null>;
  poolGrowth: Parameters<typeof renderPoolGrowthLine>;
  goals: { id: number; name: string }[];
  monthDates: Date[];
};

export function PaychecksAndGrowth({
  focusRef,
  poolGrowth,
  goals,
  monthDates,
}: PaychecksAndGrowthProps) {
  return (
    <div ref={focusRef} className="space-y-4">
      {/* Pool Growth — full-width compact bar */}
      <div className="border-subtle/40 flex items-center gap-6 rounded-lg border px-4 py-3">
        <div>
          <h3 className={CARD_TITLE}>Pool Growth</h3>
          <p className="text-faint mt-0.5 text-xs">
            Derived from raise rates &middot; flat budget assumed
          </p>
        </div>
        {renderPoolGrowthLine(...poolGrowth)}
      </div>

      {/* Extra paycheck rules, one column per earner. The
          Savings/Budget toggle is also on Salary Profiles; the
          goal splits, growth and month overrides live here. */}
      <ExtraPaycheckRulesEditor
        goals={goals}
        monthDates={monthDates}
        layout="columns"
      />
    </div>
  );
}
