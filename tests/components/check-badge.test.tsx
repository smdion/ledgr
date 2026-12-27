import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CheckBadge } from "@/components/performance/check-badge";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { PerfCheck } from "@/lib/pure/investments/performance-checks";

const gain = (accepted: boolean): PerfCheck => ({
  kind: "unbalanced",
  amount: 250,
  gain: 8000,
  endingOn: null,
  accepted,
});
const chain = (accepted: boolean): PerfCheck => ({
  kind: "chain",
  amount: 100,
  previousYear: 2024,
  previousEnding: 100000,
  accepted,
});

function renderBadge(
  props: Partial<React.ComponentProps<typeof CheckBadge>> = {},
) {
  return render(
    <TooltipProvider>
      <CheckBadge
        checks={[]}
        note={null}
        estimatedFields={[]}
        onOpen={vi.fn()}
        {...props}
      />
    </TooltipProvider>,
  );
}

/** The pop-up's text, opened by focusing the badge. */
async function popUp(trigger: HTMLElement) {
  fireEvent.focus(trigger);
  return (await screen.findByRole("tooltip")).textContent;
}

describe("CheckBadge", () => {
  it.each([false, true])(
    "treats a row with only a gain difference (accepted: %s) as a row with nothing",
    async (accepted) => {
      renderBadge({ checks: [gain(accepted)] });
      const button = screen.getByRole("button", { name: "Notes and checks" });
      expect(button).toHaveTextContent(/^\+$/);
      expect(await popUp(button)).toBe(
        "Add a note or mark figures as estimated",
      );
    },
  );

  it("shows a viewer nothing for a row with only a gain difference", () => {
    const { container } = renderBadge({
      checks: [gain(true)],
      onOpen: undefined,
    });
    expect(container).toBeEmptyDOMElement();
  });

  it("lists the other checks without the gain difference", async () => {
    renderBadge({ checks: [gain(false), chain(false)] });
    const button = screen.getByRole("button", { name: /1 check to look at/ });
    const text = await popUp(button);
    expect(text).toMatch(/Starts \$100\.00 above 2024's ending/);
    expect(text).not.toMatch(/Gain entered as/);
    expect(text).toMatch(/Click to add notes or accept a gap\./);
  });

  it.each([
    ["a note", { note: "Rolled over" }],
    ["an estimated figure", { estimatedFields: ["fees" as const] }],
  ])("offers no gap to accept for %s alone", async (_, props) => {
    renderBadge({ checks: [gain(false)], ...props });
    const text = await popUp(screen.getByRole("button"));
    expect(text).toMatch(/Click to add or edit notes\./);
    expect(text).not.toMatch(/accept|Gain entered as/);
  });
});
