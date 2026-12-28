/**
 * Answer key: the saved figures of the reviewed households
 * (`households-reviewed.ts`: hand worksheet H1, H3, H4, H6 and H6s), held
 * to figures worked by hand from the published rules, never read from
 * `src/`. A re-record that moves one of them fails here.
 *
 * Sources, all for 2026: Pub 15-T (2026) Worksheet 1A (line 1g: 8,600
 * Single, 12,900 married filing jointly; none with Step 2(c)); Rev. Proc.
 * 2025-32 § 4.01 (brackets) and § 4.14 (standard deduction 16,100 Single);
 * Notice 2025-67 (402(g) 24,500; IRA 7,500); the SSA wage base 184,500;
 * IRC § 3101(a) 6.2%, § 3101(b)(1) 1.45%, § 3101(b)(2) 0.9% past 200,000
 * Single; the Uniform Lifetime Table, Treas. Reg. § 1.401(a)(9)-9(c)
 * (73: 26.5, 75: 24.6, 76: 23.7).
 */
import { describe, it } from "vitest";
import { cents } from "../fixtures/answer-key";
import { YEARS_PAGE } from "./headline/plan";
import { byName, savedFigures } from "./headline/saved";

/** One saved figure, by its names: page, figure, then person or year. */
function figure(household: string, ...names: string[]): number {
  const value = byName(savedFigures(household))[names.join(" > ")];
  if (typeof value !== "number")
    throw new Error(`${household}: ${names.join(" > ")} is not a number`);
  return value;
}

/** What the check figures below are saved as on Paycheck. */
const CHECK = {
  gross: "Gross a check",
  federalTaxableGross: "Taxable pay a check",
  federalWithholding: "Withholding a check",
  ficaWages: "Social Security wages a check",
  ficaSS: "Social Security a check",
  ficaMedicare: "Medicare a check",
  netPay: "Take-home a check",
  bonusGross: "Bonus",
  bonusFica: "Bonus Social Security and Medicare",
};
const EARNER: Record<string, string> = {
  "ws-h1": "Avery",
  "ws-h3": "Cameron",
  "ws-h4": "Kai",
};

/** Figures on the earner's regular check on Paycheck. */
const check = (household: string, ...fields: (keyof typeof CHECK)[]) =>
  Object.fromEntries(
    fields.map((f) => [
      f,
      figure(household, "Paycheck", CHECK[f], EARNER[household]!),
    ]),
  );

describe("ws-h1: single, $58,000, biweekly, health $60 pre-tax, Roth 401(k) 6%", () => {
  // Per check: 58,000 / 26 = 2,230.77; less health 60 = 2,170.77.
  // Withholding: 2,170.77 x 26 = 56,440.02; less 8,600 = 47,840.02;
  // 1,240 + 12% x (47,840.02 - 19,900) = 4,592.80; / 26 = 176.65.
  it("baseline/ws-h1-withholding [PAY-06]", () => {
    cents(
      check("ws-h1", "gross", "federalTaxableGross", "federalWithholding"),
      {
        gross: 2230.77,
        federalTaxableGross: 2170.77,
        federalWithholding: 176.65,
      },
    );
  });

  // Health is a § 125 deduction, so FICA wages are 2,170.77 too.
  it("baseline/ws-h1-social-security [PAY-10]", () => {
    cents(check("ws-h1", "ficaSS"), { ficaSS: 134.59 }); // 2,170.77 x 6.2%
  });

  it("baseline/ws-h1-medicare [PAY-11]", () => {
    cents(check("ws-h1", "ficaMedicare"), { ficaMedicare: 31.48 }); // x 1.45%
  });

  // The year: wages 56,440; taxable 56,440 - 16,100 = 40,340;
  // tax 1,240 + 12% x (40,340 - 12,400) = 4,592.80.
  it("baseline/ws-h1-year-tax [TAX-01]", () => {
    const tax = (name: string) => figure("ws-h1", "Taxes", name);
    cents(
      {
        taxable: tax("Taxable income"),
        tax: tax("Federal tax"),
        socialSecurity: tax("Social Security"),
        medicare: tax("Medicare"),
      },
      // 56,440.02 x 6.2% and x 1.45%.
      {
        taxable: 40340,
        tax: 4592.8,
        socialSecurity: 3499.28,
        medicare: 818.38,
      },
    );
  });

  // Roth 401(k) 6% of 58,000 = 3,480; the match, 50% of it on up to 6%
  // of pay, = 1,740.
  it("baseline/ws-h1-contribution [LIM-19]", () => {
    const account = (name: string) =>
      figure("ws-h1", "Contributions", name, "Avery, 401k, Retirement");
    cents(
      { employee: account("Yours"), match: account("Employer match") },
      { employee: 3480, match: 1740 },
    );
  });

  it("baseline/ws-h1-limits [LIM-01]", () => {
    const limit = (name: string) => figure("ws-h1", "Contributions", name);
    cents(
      { deferral: limit("401(k) limit"), ira: limit("IRA limit") },
      { deferral: 24500, ira: 7500 },
    );
  });
});

describe("ws-h3: married, one earner, $140,000, 401(k) 10%, health and HSA, bonus", () => {
  // Per check: 140,000 / 26 = 5,384.62; pre-tax health 200, 401(k)
  // 538.46 and HSA 300 leave 4,346.16. Withholding: x 26 = 113,000.16;
  // less 12,900 = 100,100.16; 2,480 + 12% x (100,100.16 - 44,100) =
  // 9,200.02; / 26 = 353.85.
  it("baseline/ws-h3-withholding [PAY-06]", () => {
    cents(
      check("ws-h3", "gross", "federalTaxableGross", "federalWithholding"),
      {
        gross: 5384.62,
        federalTaxableGross: 4346.16,
        federalWithholding: 353.85,
      },
    );
  });

  // FICA wages keep the 401(k): 5,384.62 - 200 - 300 = 4,884.62;
  // x 6.2% and x 1.45%.
  it("baseline/ws-h3-fica [PAY-04]", () => {
    cents(check("ws-h3", "ficaWages", "ficaSS", "ficaMedicare"), {
      ficaWages: 4884.62,
      ficaSS: 302.85,
      ficaMedicare: 70.83,
    });
  });

  // Bonus 15% of 140,000 = 21,000; its FICA 21,000 x 7.65% = 1,606.50.
  it("baseline/ws-h3-bonus-fica [PAY-16]", () => {
    cents(check("ws-h3", "bonusGross", "bonusFica"), {
      bonusGross: 21000,
      bonusFica: 1606.5,
    });
  });
});

describe("ws-h4: single, two jobs ($120,000 biweekly, $90,000 monthly), Step 2(c) on both", () => {
  // Job A per check: 120,000 / 26 = 4,615.38; 401(k) 13,611.11 / 26 =
  // 523.50 leaves 4,091.88. Checkbox table: x 26 = 106,388.88;
  // 8,983 + 24% x (106,388.88 - 60,900) = 19,900.33; / 26 = 765.40.
  // Take-home 4,615.38 - 523.50 - 765.40 - 286.15 - 66.92 = 2,973.41.
  it("baseline/ws-h4-job-a-check [PAY-13]", () => {
    cents(
      check(
        "ws-h4",
        "gross",
        "federalWithholding",
        "ficaSS",
        "ficaMedicare",
        "netPay",
      ),
      {
        gross: 4615.38,
        federalWithholding: 765.4,
        ficaSS: 286.15,
        ficaMedicare: 66.92,
        netPay: 2973.41,
      },
    );
  });

  // Box 1: 210,000 - 24,500 = 185,500; taxable 185,500 - 16,100 =
  // 169,400; tax 1,240 + 4,560 + 12,166 + 24% x (169,400 - 105,700) =
  // 33,254. Social Security 184,500 x 6.2% = 11,439. Medicare 210,000 x
  // 1.45% = 3,045, plus 0.9% x 10,000 = 90.
  it("baseline/ws-h4-year-tax [TAX-09]", () => {
    const tax = (name: string) => figure("ws-h4", "Taxes", name);
    cents(
      {
        wages: tax("Federal wages"),
        taxable: tax("Taxable income"),
        tax: tax("Federal tax"),
        socialSecurity: tax("Social Security"),
        medicare: tax("Medicare"),
        additional: tax("Additional Medicare"),
      },
      {
        wages: 185500,
        taxable: 169400,
        tax: 33254,
        socialSecurity: 11439,
        medicare: 3135,
        additional: 90,
      },
    );
  });
});

/** An owner's RMD in a projection year. */
const rmd = (household: string, year: number, owner: string) =>
  figure(
    household,
    YEARS_PAGE,
    "Required withdrawal by person",
    String(year),
    owner,
  );

describe("ws-h6 and ws-h6s: retired, RMDs at flat returns", () => {
  // ws-h6, 2026: 900,000 / 24.6 = 36,585.37. 2027: the owner's
  // 863,414.63 / 23.7 = 36,431.00; the spouse, 73, 300,000 / 26.5 =
  // 11,320.75.
  it("baseline/ws-h6-rmd [RET-03]", () => {
    cents(
      {
        y2026: rmd("ws-h6", 2026, "Morgan"),
        y2027: rmd("ws-h6", 2027, "Morgan"),
        spouse: rmd("ws-h6", 2027, "Casey"),
      },
      { y2026: 36585.37, y2027: 36431, spouse: 11320.75 },
    );
  });

  // ws-h6s, 2026: 500,000 / 24.6 = 20,325.20. 2027: 479,674.80 / 23.7 =
  // 20,239.44.
  it("baseline/ws-h6s-rmd [RET-03]", () => {
    cents(
      {
        y2026: rmd("ws-h6s", 2026, "Frankie"),
        y2027: rmd("ws-h6s", 2027, "Frankie"),
      },
      { y2026: 20325.2, y2027: 20239.44 },
    );
  });
});

describe("take-home per check foots to the lines shown", () => {
  // ws-h1: 2,230.77 - 60 - 176.65 - 134.59 - 31.48 - 133.85 = 1,694.20.
  // ws-h3: 5,384.62 - 1,038.46 - 353.85 - 302.85 - 70.83 = 3,618.63.
  it("baseline/ws-take-home-foots [PAY-13]", () => {
    cents(
      {
        wsH1: check("ws-h1", "netPay").netPay!,
        wsH3: check("ws-h3", "netPay").netPay!,
      },
      { wsH1: 1694.2, wsH3: 3618.63 },
    );
  });
});
