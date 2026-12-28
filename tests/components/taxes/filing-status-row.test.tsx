import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp } from "../../helpers/render-with-app";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));
vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
import { resetTrpcMock, setQuery } from "../trpc-mock";
import { FilingStatusRow } from "@/components/taxes/filing-status-row";

beforeEach(() => {
  resetTrpcMock();
  setQuery("settings.appSettings.list", [
    { key: "tax_filing_status", value: "MFJ" },
  ]);
});

describe("FilingStatusRow", () => {
  it("names a status the upgrade filled from a W-4 as unconfirmed", () => {
    renderWithApp(<FilingStatusRow status="MFJ" source="upgradeW4" />, {
      role: "admin",
    });
    expect(screen.getByRole("combobox")).toHaveDisplayValue(
      "Married filing jointly (from the W-4 at the upgrade, unconfirmed)",
    );
  });

  it("shows the household's own status by its label alone", () => {
    renderWithApp(<FilingStatusRow status="MFJ" source="household" />, {
      role: "admin",
    });
    expect(screen.getByRole("combobox")).toHaveDisplayValue(
      "Married filing jointly",
    );
  });
});
