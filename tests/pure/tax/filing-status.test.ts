import { describe, it, expect } from "vitest";
import {
  householdFilingStatus,
  readProfileFilingStatus,
  returnFilerSetting,
} from "@/lib/pure/tax/filing-status";
import { SK_TAX_RETURN_FILER } from "@/lib/constants/settings-keys";

describe("householdFilingStatus", () => {
  const status = { key: "tax_filing_status", value: "MFJ" };
  const marker = (value: unknown) => ({
    key: "tax_filing_status_upgrade",
    value,
  });

  it("is the household's own with no marker, or a settled one", () => {
    const own = { status: "MFJ", source: "household" };
    expect(householdFilingStatus([status])).toEqual(own);
    expect(householdFilingStatus([status, marker("settled")])).toEqual(own);
  });

  it("is the upgrade's W-4 while the marker says fromW4", () => {
    expect(householdFilingStatus([status, marker("fromW4")])).toEqual({
      status: "MFJ",
      source: "upgradeW4",
    });
  });

  it("reads an unknown marker as settled, and no status as none", () => {
    expect(householdFilingStatus([status, marker("later")])?.source).toBe(
      "household",
    );
    expect(householdFilingStatus([marker("fromW4")])).toBeNull();
  });
});

describe("returnFilerSetting", () => {
  const stored = (value: unknown) => [{ key: SK_TAX_RETURN_FILER, value }];

  it("reads a stored person id", () => {
    expect(returnFilerSetting(stored(7))).toBe(7);
  });

  it("reads unset, null and anything not an id as null", () => {
    expect(returnFilerSetting([])).toBeNull();
    for (const value of [null, "7", 0, -2, 1.5, { id: 7 }])
      expect(returnFilerSetting(stored(value))).toBeNull();
  });
});

describe("readProfileFilingStatus", () => {
  it("reads null as Auto and a known status as itself, with no note", () => {
    expect(readProfileFilingStatus(null)).toEqual({ value: null, notes: [] });
    expect(readProfileFilingStatus("HOH")).toEqual({
      value: "HOH",
      notes: [],
    });
  });

  it("reads a stored value outside the four as Auto, with a note naming it", () => {
    expect(readProfileFilingStatus("MFS")).toEqual({
      value: null,
      notes: [
        "The Retirement Profile's saved filing status \"MFS\" isn't one this version knows, so the projection uses Auto (this year's status). Update Ledgr, or an admin can pick a filing status.",
      ],
    });
  });
});
