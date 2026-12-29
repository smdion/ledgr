/** The Spending raise's reason for a strategy that doesn't grow spending by it. */
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { SpendingRaiseSection } from "@/components/retirement/sections/spending-raise";
import { makeSettings } from "./fixtures/retirement-settings";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text: string }) => <span title={text} />,
}));

describe("the raise's reason off a raise strategy", () => {
  it.each([
    ["spending_decline", "grows with inflation less its decline rate"],
    ["rmd_spending", "grows with inflation until required withdrawals begin"],
    ["constant_percentage", "is sized from your balance"],
  ])(
    "%s says how it grows spending, and that only the budget line reads the raise",
    (withdrawalStrategy, words) => {
      render(
        <SpendingRaiseSection
          settings={makeSettings({ withdrawalStrategy })}
          upsertSettings={{ mutate: vi.fn() }}
          isEditable
        />,
      );
      const tip = screen.getByTitle(/not by this raise\. Under every strategy/);
      expect(tip.title).toContain(words);
    },
  );
});
