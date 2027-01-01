/**
 * Settings rates sent as numbers (IRS limit growth, withholding and LTCG
 * bracket rates) save a typed percent from its digits, and a stored rate
 * prefills as the percent it reads at six places.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, screen, fireEvent } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import {
  holdMutation,
  mutationCalls,
  resetTrpcMock,
  setQuery,
  settleMutation,
  utilsCalledPaths,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));

import { IrsLimitGrowthSetting } from "@/components/settings/irs-limit-growth";
import { TaxBracketsSettings } from "@/components/settings/tax-brackets";
import { LtcgBracketsSettings } from "@/components/settings/ltcg-brackets";

const YEAR = 2026;

beforeEach(() => {
  resetTrpcMock();
  // No write settles: the tests read what was sent.
  holdMutation("settings.appSettings.upsert");
  holdMutation("settings.taxBrackets.update");
  holdMutation("settings.ltcgBrackets.update");
});

/** Opens an InlineEdit by its shown text, types, and commits on blur. */
function editShown(shown: string, typed: string) {
  fireEvent.click(screen.getByText(shown));
  const input = screen.getByDisplayValue(/./);
  fireEvent.change(input, { target: { value: typed } });
  fireEvent.blur(input);
}

/** Opens the unset IRS limit growth field (shown as the plan's inflation, empty when open). */
function editUnset(typed: string) {
  fireEvent.click(screen.getByText("Plan's inflation"));
  const input = screen.getByRole("textbox");
  fireEvent.change(input, { target: { value: typed } });
  fireEvent.blur(input);
}

describe("rates the settings send as numbers", () => {
  it("IRS limit growth: 1.1% saves 0.011, not 0.011000000000000001", () => {
    setQuery("settings.appSettings.list", []);
    renderWithApp(<IrsLimitGrowthSetting />, { role: "admin" });
    editUnset("1.1");
    expect(mutationCalls("settings.appSettings.upsert").at(-1)).toEqual(
      expect.objectContaining({ value: 0.011 }),
    );
  });

  it("IRS limit growth: unset reads the plan's inflation; a typed 2% is saved", () => {
    setQuery("settings.appSettings.list", []);
    renderWithApp(<IrsLimitGrowthSetting />, { role: "admin" });
    expect(screen.getByText("(default)")).toBeTruthy();
    editUnset("2");
    expect(mutationCalls("settings.appSettings.upsert").at(-1)).toEqual(
      expect.objectContaining({ value: 0.02 }),
    );
    act(() => settleMutation("settings.appSettings.upsert"));
    expect(utilsCalledPaths()).toEqual(["invalidate"]);
  });

  it("IRS limit growth: clearing a set rate deletes it", () => {
    setQuery("settings.appSettings.list", [
      { key: "irs_limit_growth_rate", value: 0.025 },
    ]);
    renderWithApp(<IrsLimitGrowthSetting />, { role: "admin" });
    editShown("2.5%", "");
    expect(mutationCalls("settings.appSettings.upsert").at(-1)).toEqual(
      expect.objectContaining({ key: "irs_limit_growth_rate", value: null }),
    );
  });

  it("a withholding bracket rate: 1.1% saves 0.011", () => {
    setQuery("settings.taxBrackets.list", [
      {
        id: 4,
        taxYear: YEAR,
        filingStatus: "Single",
        w4Checkbox: false,
        brackets: [{ threshold: 0, baseWithholding: 0, rate: 0.1 }],
        shipped: false,
      },
    ]);
    renderWithApp(<TaxBracketsSettings year={YEAR} />, { role: "admin" });
    editShown("10.0%", "1.1");
    expect(mutationCalls("settings.taxBrackets.update").at(-1)).toEqual(
      expect.objectContaining({
        brackets: [{ threshold: 0, baseWithholding: 0, rate: 0.011 }],
      }),
    );
    // Pay reads the tables.
    settleMutation("settings.taxBrackets.update");
    expect(utilsCalledPaths()).toEqual(["invalidate"]);
  });

  it("an LTCG rate: 1.1% saves 0.011, and 23.8% prefills as 23.8", () => {
    setQuery("settings.ltcgBrackets.list", [
      {
        id: 6,
        taxYear: YEAR,
        filingStatus: "Single",
        brackets: [{ threshold: null, rate: 0.238 }],
        shipped: false,
      },
    ]);
    renderWithApp(<LtcgBracketsSettings year={YEAR} />, { role: "admin" });
    fireEvent.click(screen.getByText("23.8%"));
    const input = screen.getByDisplayValue(/^23\.[78]/);
    expect(input).toHaveValue(23.8);
    fireEvent.change(input, { target: { value: "1.1" } });
    fireEvent.blur(input);
    expect(mutationCalls("settings.ltcgBrackets.update").at(-1)).toEqual(
      expect.objectContaining({
        brackets: [{ threshold: null, rate: 0.011 }],
      }),
    );
    // The plan reads the table.
    settleMutation("settings.ltcgBrackets.update");
    expect(utilsCalledPaths()).toEqual(["invalidate"]);
  });
});
