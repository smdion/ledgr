/**
 * The Retirement page's Withdrawal Routing panel: the saved mode, order or splits the plan
 * runs, and the link to where they are changed. It holds no control of its own.
 */
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { DecumulationPanel } from "@/components/retirement-projection/projection-card/decumulation-panel";

const saved = {
  withdrawalStrategy: "fixed",
  withdrawalRoutingMode: "bracket_filling",
  withdrawalOrder: null as string[] | null,
  withdrawalSplits: null as Record<string, number> | null,
};

function renderPanel(
  settings: Partial<typeof saved> | null,
  person: string | null = null,
) {
  render(
    <DecumulationPanel
      state={{
        isPersonFiltered: person !== null,
        personFilterName: person ?? "",
        // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the fields the panel reads
        engineSettings: (settings && { ...saved, ...settings }) as any,
      }}
    />,
    { wrapper: TooltipProvider },
  );
}

describe("the Withdrawal Routing panel", () => {
  it("shows the saved order in Waterfall mode", () => {
    renderPanel({
      withdrawalRoutingMode: "waterfall",
      withdrawalOrder: ["brokerage", "ira", "401k", "403b", "hsa"],
    });
    expect(
      screen.getByText("Waterfall · Brokerage → IRA → 401(k) → 403(b) → HSA"),
    ).toBeInTheDocument();
  });

  it("shows only the Traditional part of the order in Bracket Filling", () => {
    renderPanel({ withdrawalOrder: ["brokerage", "ira", "401k", "403b"] });
    expect(
      screen.getByText(
        "Bracket Filling · IRA → 401(k) → 403(b) → Roth/Brokerage/HSA (cost-ranked)",
      ),
    ).toBeInTheDocument();
  });

  it("shows the saved splits in Percentage mode, each account type's share", () => {
    renderPanel({
      withdrawalRoutingMode: "percentage",
      withdrawalSplits: {
        "401k": 0.7,
        "403b": 0,
        ira: 0,
        hsa: 0,
        brokerage: 0.3,
      },
    });
    const line = screen.getByText(/^Percentage · /).textContent;
    expect(line).toContain("401(k) 70");
    expect(line).toContain("IRA 0");
    expect(line).toContain("Brokerage 30");
  });

  it("is changed on Profiles → Retirement, and nowhere here", () => {
    renderPanel({});
    expect(
      screen.getByRole("link", { name: "Change in Profiles → Retirement" }),
    ).toHaveAttribute("href", "/profiles?tab=retirement");
    expect(screen.queryByRole("button", { name: "Configure" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("names the person when the page is filtered to one", () => {
    renderPanel({}, "Alice");
    expect(screen.getByText("Withdrawal Routing — Alice")).toBeInTheDocument();
  });

  it("shows nothing until the plan's settings have loaded", () => {
    renderPanel(null);
    expect(screen.queryByText("Withdrawal Routing")).toBeNull();
  });
});
