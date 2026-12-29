import { describe, it, expect } from "vitest";
import {
  FILING_STATUS_ORDER,
  FILING_STATUS_RULES,
  jointTable,
  parseReturnFilingStatus,
  PROJECTION_FILING_STATUSES,
  spousePair,
  survivorTable,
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

  type P = { id: number; birthYear: number | null };
  const birthYear = (p: P) => p.birthYear;
  const younger: P = { id: 1, birthYear: 1987 };
  const older: P = { id: 2, birthYear: 1985 };
  const child: P = { id: 3, birthYear: 2015 };

  it("pairs a joint return's two people, in the order they're listed", () => {
    expect(spousePair("MFJ", [younger, older], birthYear)).toEqual([
      younger,
      older,
    ]);
    expect(spousePair("MFJ", [younger], birthYear)).toBeNull();
    for (const status of ["QSS", "Single", "HOH", null] as const)
      expect(spousePair(status, [younger, older], birthYear)).toBeNull();
  });

  it("leaves a child listed as a person out of the pair, wherever they're listed", () => {
    for (const people of [
      [child, younger, older],
      [younger, child, older],
      [younger, older, child],
    ])
      expect(spousePair("MFJ", people, birthYear)).toEqual([younger, older]);
  });

  it("reads an unknown birth year as the youngest", () => {
    const unknown: P = { id: 4, birthYear: null };
    expect(spousePair("MFJ", [unknown, younger, older], birthYear)).toEqual([
      younger,
      older,
    ]);
  });
});
