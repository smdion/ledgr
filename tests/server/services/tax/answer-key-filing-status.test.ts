/**
 * Answer key, this year's filing status and the W-4 box. Worked by hand
 * from the rule, never read from `src/`. Invented settings only.
 *
 * The rule: this year's return files as the household says. With nothing
 * said, it files as the active Retirement Profile says. With neither, the
 * status is unknown and Ledgr asks. A status Ledgr doesn't know (married
 * filing separately) reads as nothing said.
 *
 * Form W-4 (2026), Step 1(c), has three boxes: "Single or Married filing
 * separately", "Married filing jointly or Qualifying surviving spouse" and
 * "Head of household". So a surviving spouse ticks the joint box.
 */
import { describe, expect, it } from "vitest";
import { w4BoxSetting } from "@/lib/pure/tax/filing-status";
import { thisYearFilingStatus } from "@/server/services/tax/filing-status";

const says = (value: unknown) => [{ key: "tax_filing_status", value }];

describe("answer key: this year's filing status", () => {
  it("tax/PAY28-household [PAY-28] the household's own status wins over the profile's", () => {
    expect(thisYearFilingStatus(says("HOH"), "MFJ")).toEqual({
      status: "HOH",
      source: "household",
    });
  });

  it("tax/PAY28-profile [PAY-28] with nothing said, or a status Ledgr doesn't know, the profile's applies", () => {
    const fromProfile = { status: "MFJ", source: "retirementProfile" };
    expect(thisYearFilingStatus([], "MFJ")).toEqual(fromProfile);
    expect(thisYearFilingStatus(says(null), "MFJ")).toEqual(fromProfile);
    expect(thisYearFilingStatus(says("MFS"), "MFJ")).toEqual(fromProfile);
  });

  it("tax/PAY28-none [PAY-28] with neither, the status is unknown, never a guess", () => {
    const unknown = { status: null, source: null };
    expect(thisYearFilingStatus([], null)).toEqual(unknown);
    expect(thisYearFilingStatus([], undefined)).toEqual(unknown);
    expect(thisYearFilingStatus(says("MFS"), "MFS")).toEqual(unknown);
  });

  it("tax/PAY28-w4 [PAY-28] each status ticks its Form W-4 box, a surviving spouse the joint one", () => {
    const box = (status: string) => w4BoxSetting(says(status));
    expect(box("Single")).toBe("Single");
    expect(box("MFJ")).toBe("MFJ");
    expect(box("QSS")).toBe("MFJ");
    expect(box("HOH")).toBe("HOH");
    expect(w4BoxSetting([])).toBeNull();
  });
});
