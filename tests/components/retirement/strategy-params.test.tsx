import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { StrategyParamsSection } from "@/components/retirement/sections/strategy-params";
import { z } from "zod/v4";
import { strategyParamInputShape } from "@/lib/config/withdrawal-strategy-inputs";
import { makeSettings } from "../fixtures/retirement-settings";

/** The strategy-param part of the save's input, as the router builds it. */
const paramInput = z.object(strategyParamInputShape());

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: () => null,
}));

const optionTexts = (label: string) =>
  within(screen.getByLabelText(label))
    .getAllByRole("option")
    .map((o) => o.textContent);

describe("StrategyParamsSection number selects", () => {
  it("labels VPW's end age as an age, not a multiple", () => {
    render(
      <StrategyParamsSection
        settings={{ ...makeSettings(), withdrawalStrategy: "vpw" }}
        upsertSettings={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    const options = optionTexts("Table runs to age");
    expect(options[0]).toBe("Age 90");
    expect(options.at(-1)).toBe("Age 110");
    expect(options.some((t) => t?.endsWith("x"))).toBe(false);
  });

  it("saves VPW's end age as a whole number the save accepts", () => {
    const mutate = vi.fn();
    const settings = { ...makeSettings(), withdrawalStrategy: "vpw" as const };
    render(
      <StrategyParamsSection
        settings={settings}
        upsertSettings={{ mutate }}
        isEditable={true}
      />,
    );
    fireEvent.change(screen.getByLabelText("Table runs to age"), {
      target: { value: "95" },
    });
    const payload: unknown = mutate.mock.calls[0]?.[0];
    expect(payload).toMatchObject({ vpwEndAge: 95 });
    expect(paramInput.safeParse(payload).success).toBe(true);
  });

  it("keeps the RMD multiplier labelled as a multiple", () => {
    render(
      <StrategyParamsSection
        settings={{ ...makeSettings(), withdrawalStrategy: "rmd_spending" }}
        upsertSettings={{ mutate: vi.fn() }}
        isEditable={true}
      />,
    );
    const options = optionTexts("Required Withdrawal Multiplier");
    expect(options[0]).toBe("0.5x");
    expect(options).toContain("1x");
  });
});
