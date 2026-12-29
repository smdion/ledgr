import { describe, it, expect } from "vitest";
import {
  FILING_STATUS_ORDER,
  FILING_STATUS_RULES,
  jointTable,
  parseReturnFilingStatus,
  PROJECTION_FILING_STATUSES,
  householdCouple,
  spousePair,
  survivorTable,
  type ReturnPerson,
} from "@/lib/config/filing-status";
import {
  retirementFilingStatus,
  w4BoxSetting,
} from "@/lib/pure/tax/filing-status";
import { SK_TAX_FILING_STATUS } from "@/lib/constants/settings-keys";

describe("filing status", () => {
  it("lists every return status in order", () => {
    expect(FILING_STATUS_ORDER).toEqual(["MFJ", "Single", "HOH", "QSS"]);
  });

  it("puts two people on a joint return, one on the others", () => {
    expect(FILING_STATUS_RULES.MFJ.peopleOnReturn).toBe(2);
    expect(FILING_STATUS_RULES.Single.peopleOnReturn).toBe(1);
    expect(FILING_STATUS_RULES.HOH.peopleOnReturn).toBe(1);
    expect(FILING_STATUS_RULES.QSS.peopleOnReturn).toBe(1);
  });

  it("QSS reads the joint row for survivor rules, the single row for joint-only ones (IRC 2(a), 63(f)(3))", () => {
    const table = { MFJ: "m", Single: "s", HOH: "h" } as const;
    expect(survivorTable(table, "QSS")).toBe("m");
    expect(jointTable(table, "QSS")).toBe("s");
    expect(FILING_STATUS_RULES.QSS.marriedAddOn).toBe(true);
  });

  it("a new job's W-4 box: QSS ticks the joint one (W-4 Step 1(c))", () => {
    const stated = (value: unknown) => [{ key: SK_TAX_FILING_STATUS, value }];
    expect(w4BoxSetting(stated("QSS"))).toBe("MFJ");
    expect(w4BoxSetting(stated("HOH"))).toBe("HOH");
    expect(w4BoxSetting([])).toBeNull();
  });

  it("projection years file QSS as Single; the others as themselves", () => {
    expect(PROJECTION_FILING_STATUSES).toEqual(["MFJ", "Single", "HOH"]);
    expect(retirementFilingStatus(null, "QSS")).toBe("Single");
    expect(retirementFilingStatus("QSS", "MFJ")).toBe("Single");
    expect(retirementFilingStatus(null, "HOH")).toBe("HOH");
  });

  it("with no status anywhere the projection has none, never a guess", () => {
    expect(retirementFilingStatus(null, null)).toBeNull();
  });

  it("reads each status's own tax-table row for both kinds of rule", () => {
    const table = { MFJ: "m", Single: "s", HOH: "h" } as const;
    for (const status of ["MFJ", "Single", "HOH"] as const) {
      expect(survivorTable(table, status)).toBe(table[status]);
      expect(jointTable(table, status)).toBe(table[status]);
    }
    expect(FILING_STATUS_RULES.MFJ.marriedAddOn).toBe(true);
    expect(FILING_STATUS_RULES.Single.marriedAddOn).toBe(false);
    expect(FILING_STATUS_RULES.HOH.marriedAddOn).toBe(false);
  });

  it("parses the four statuses and nothing else", () => {
    expect(parseReturnFilingStatus("HOH")).toBe("HOH");
    expect(parseReturnFilingStatus("QSS")).toBe("QSS");
    expect(parseReturnFilingStatus("MFS")).toBeNull();
    expect(parseReturnFilingStatus(null)).toBeNull();
  });

  const pair = (
    status: Parameters<typeof spousePair>[0],
    people: readonly ReturnPerson[],
  ) => spousePair(status, people, (p) => p);
  const younger: ReturnPerson = { id: 1, birthYear: 1987, isPrimary: true };
  const older: ReturnPerson = { id: 2, birthYear: 1985 };

  it("pairs a joint return's two people, in the order they're listed", () => {
    expect(pair("MFJ", [younger, older])).toEqual([younger, older]);
    expect(pair("MFJ", [older, younger])).toEqual([older, younger]);
    expect(pair("MFJ", [younger])).toBeNull();
    for (const status of ["QSS", "Single", "HOH", null] as const)
      expect(pair(status, [younger, older])).toBeNull();
  });

  it("leaves a child or a parent out of the pair, wherever they're listed", () => {
    for (const birthYear of [2015, 2008, 1955]) {
      const other: ReturnPerson = { id: 3, birthYear };
      for (const people of [
        [other, younger, older],
        [younger, other, older],
        [younger, older, other],
      ])
        expect(pair("MFJ", people)).toEqual([younger, older]);
    }
  });

  it("finds the same couple whatever the filing status, and one person alone", () => {
    const child: ReturnPerson = { id: 3, birthYear: 2015 };
    const couple = (people: readonly ReturnPerson[]) =>
      householdCouple(people, (p) => p);
    expect(couple([child, younger, older])).toEqual([younger, older]);
    expect(couple([younger])).toEqual([younger]);
    expect(couple([])).toEqual([]);
  });

  it("never takes someone with no birth year as the spouse while another is listed", () => {
    const unknown: ReturnPerson = { id: 4, birthYear: null };
    expect(pair("MFJ", [unknown, younger, older])).toEqual([younger, older]);
  });
});
