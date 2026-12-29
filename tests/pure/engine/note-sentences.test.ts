/**
 * Every note the engine can put on a run or a year, as the sentence a person
 * reads: letter for letter and in order, from the module that raises it.
 * Fictional households and made-up amounts.
 */
import { describe, expect, it } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import { checkAca, type AcaInput } from "@/lib/pure/engine/aca-check";
import {
  routePercentage,
  routeWaterfall,
} from "@/lib/pure/engine/contribution-routing";
import { checkHouseholdIrmaa } from "@/lib/pure/engine/household-irmaa";
import { distributeWithdrawals } from "@/lib/pure/engine/individual-accounts/withdrawals";
import { validateEngineInputs } from "@/lib/pure/engine/input-validation";
import { checkIrmaa } from "@/lib/pure/engine/irmaa-check";
import { settleIrmaaCharge } from "@/lib/pure/engine/projection-year-handlers/irmaa-charge";
import {
  enforceOwnerRmds,
  enforceRmd,
} from "@/lib/pure/engine/rmd-enforcement";
import {
  paycheckYearSpill,
  routeFromSpecs,
} from "@/lib/pure/engine/spec-routing";
import type { ProjectionInput } from "@/lib/pure/engine/types";
import { pastTargetWarning } from "@/lib/pure/engine/withdrawal-routing/caps";
import { routeWithdrawalsPercentage } from "@/lib/pure/engine/withdrawal-routing/percentage";
import { routeWithdrawalsWaterfall } from "@/lib/pure/engine/withdrawal-routing/waterfall";
import { buildCategoryRecord } from "@/lib/config/account-types";
import { onePerson } from "../../fixtures/engine-people";
import { noteTexts } from "../../helpers/note-texts";
import { shippedTaxTables } from "../../helpers/tax-data";
import {
  makeAccountBalances,
  makeAccumulationConfig,
  makeContributionSpec,
  makeDecumulationConfig,
  makeDecumulationSlot,
  makeEmployerMatch,
  makeYearLimits,
  ON_THE_POT,
} from "../fixtures/engine-fixtures";
import { annRoth, couple, people } from "../fixtures/gap-year-couple";
import { noPortfolioMoney } from "../fixtures/no-held-ledger";
import { acct, household } from "../fixtures/two-person-household";

const noMatch = makeEmployerMatch({ "401k": 0 });
const caps = (over: Partial<Record<"401k" | "ira" | "hsa", number>>) => ({
  ...buildCategoryRecord<number | null>(() => null),
  ...over,
});
const runNotes = (input: ProjectionInput) =>
  noteTexts(calculateProjection(input).warnings);
const yearNotes = (input: ProjectionInput, year: number) =>
  noteTexts(
    calculateProjection(input).projectionByYear.find((y) => y.year === year)!
      .warnings,
  );

describe("a run's notes", () => {
  it("the input's own notes first, then each fallback the run took, in order", () => {
    const input = household(
      [
        { ...acct("Ann IRA", "ira", 100_000, 1) },
        {
          ...acct("Ann Margin", "brokerage", -2_000.5, 1, "afterTax"),
          parentCategory: "Portfolio",
        },
        // One account, two tax parts: named once.
        acct("Old 401k", "401k", 10_000, 9),
        acct("Old 401k", "401k", 5_000, 9, "taxFree"),
      ],
      {
        inputWarnings: ["A note the server wrote."],
        inflationRate: 5,
        postRetirementRaise: 9,
        salaryGrowthRate: -2,
      },
      { withdrawalRoutingMode: "percentage", withdrawalSplits: undefined },
    );
    input.decumulationDefaults.distributionTaxRates.rothBracketOverlay = null;
    expect(runNotes(input)).toEqual([
      "A note the server wrote.",
      "Account \"Old 401k\" names an owner who isn't among the household's people. No person's age rules apply to it: early-withdrawal age, RMDs and QCDs. Its money still counts in the household's figures. Set its owner so its age rules apply.",
      "Salary growth rate clamped from -200.0% to -100%",
      "Inflation rate clamped from 500.0% to 20%",
      "Spending raise clamped to 20%",
      "Ann Margin is saved below $0, and the other accounts of its type in the same Retirement or Portfolio group can't cover $2000.50 of it, so the projection counts that $2000.50 as $0.",
      "Percentage withdrawal mode selected but no withdrawal splits configured — each year is drawn from every account in proportion to what each can give. An admin can set the splits on Profiles → Retirement, under Taxes in Retirement.",
      "Your saved retirement settings have no Roth bracket overlay setting, so it was read as on, as earlier versions ran it.",
      "Retirement year (2013) is this year or earlier — entire projection will be in decumulation.",
    ]);
  });

  it("a retirement year past the projection's end", () => {
    expect(runNotes(couple({ retirementYear: 2050 }))).toEqual([
      "Retirement year (2050) is beyond the projection's end (2045) — retirement phase will never be reached.",
    ]);
  });

  it("a person's own raise below -100%, no return rates and contributions all $0", () => {
    const notes: Parameters<typeof validateEngineInputs>[1] = [];
    validateEngineInputs(
      {
        ...couple({
          salaryGrowthRateByPerson: { 1: -1.5 },
          contributionSpecs: [
            makeContributionSpec({
              contributionAccountId: 1,
              account: ON_THE_POT,
              baseAnnual: 0,
              value: 0,
            }),
          ],
        }),
        returnRates: [],
      },
      notes,
    );
    expect(noteTexts(notes)).toEqual([
      "A person's salary growth rate clamped from -150.0% to -100%",
      "No return rates configured — investment growth will be 0%",
      "All contribution accounts have $0 contributions configured",
    ]);
  });
});

describe("a working year's notes", () => {
  const waterfall = (
    over: Parameters<typeof makeAccumulationConfig>[0],
    target = 20_000.5,
  ) =>
    noteTexts(
      routeWaterfall(
        target,
        makeAccumulationConfig({ accountOrder: ["401k"], ...over }),
        makeYearLimits(),
        noMatch,
      ).warnings,
    );

  it("no account order to route by", () => {
    expect(waterfall({ accountOrder: [] })).toEqual([
      "No account order configured — contributions cannot be routed. Configure account priority in contribution settings.",
    ]);
  });

  it("a tax-type cap moves the rest to the account's other side", () => {
    expect(
      waterfall({
        taxSplits: { "401k": 1 },
        taxTypeCaps: { traditional: null, roth: 10_000 },
      }),
    ).toEqual([
      "Roth cap ($10,000) hit — $10,000.5 shifted to Traditional in 401k",
    ]);
    expect(
      waterfall({
        taxSplits: { "401k": 0 },
        taxTypeCaps: { traditional: 10_000, roth: null },
      }),
    ).toEqual([
      "Traditional cap ($10,000) hit — $10,000.5 shifted to Roth in 401k",
    ]);
  });

  it("an account's own cap under its IRS limit", () => {
    expect(waterfall({ accountCaps: caps({ "401k": 5_000 }) })).toEqual([
      "401k capped at $5,000 (IRS limit: $23,500)",
    ]);
  });

  it("a split over its IRS limit, and one over its own cap", () => {
    const { warnings } = routePercentage(
      100_000,
      makeAccumulationConfig({
        accountSplits: {
          "401k": 0.4,
          "403b": 0,
          hsa: 0,
          ira: 0.15,
          brokerage: 0.45,
        },
        accountCaps: caps({ ira: 5_000 }),
      }),
      makeYearLimits(),
      noMatch,
    );
    expect(noteTexts(warnings)).toEqual([
      "401k: $16,500 overflow (IRS limit $23,500 exceeded)",
      "ira: $10,000 overflow (account cap $5,000 exceeded)",
    ]);
  });

  it("people's contributions over an IRS limit name each of them, a joint one as joint", () => {
    const hsa = (contributionAccountId: number, ownerName?: string) =>
      makeContributionSpec({
        contributionAccountId,
        account: ON_THE_POT,
        category: "hsa",
        ownerName,
      });
    expect(
      noteTexts(
        paycheckYearSpill([hsa(1, "Ann"), hsa(2)], [300.25, 200]).warnings,
      ),
    ).toEqual([
      "HSA contributions over the IRS limit (Ann, joint) — $500.25 overflow → brokerage, less any income tax on pre-tax pay in it",
    ]);
  });

  it("contributions over the household's own account cap", () => {
    const spec = makeContributionSpec({
      contributionAccountId: 1,
      account: ON_THE_POT,
    });
    const { warnings } = routeFromSpecs(
      [spec],
      { capped: [{ cappedAnnual: 20_000, overBy: 0 }] } as never,
      makeYearLimits(),
      noMatch,
      makeAccumulationConfig({ accountCaps: caps({ "401k": 15_000 }) }),
    );
    expect(noteTexts(warnings)).toEqual([
      "401K contributions exceed account limit $15,000 — $5,000 overflow → brokerage, less any income tax on pre-tax pay in it",
    ]);
  });

  it("a gap year's saving skipped, then whose pay has no paycheck", () => {
    expect(
      yearNotes(
        couple({
          brokerageContributionRamp: 1_000,
          paychecks: { childBirthYears: null, byPerson: {} } as never,
        }),
        2031,
      ),
    ).toEqual([
      "2031: $5,000 of saving skipped: the pay left after spending doesn't cover it, and a working year draws for spending only.",
      "2031: Bo's pay has no paycheck to figure its take-home from, so it counts as $0 brought home. Its W-4 status has no withholding table, or there is no pay today. An admin can add the table in Settings → Reference Data. Or add the pay in Profiles → Salary.",
    ]);
  });

  it("pay with no paycheck and no name to give it", () => {
    const unnamed = couple(
      {
        paychecks: { childBirthYears: null, byPerson: {} } as never,
        socialSecurityEntries: people.map(({ personName: _, ...p }) => p),
      } as never,
      [annRoth()],
    );
    expect(yearNotes(unnamed, 2031)).toEqual([
      "2031: Pay has no paycheck to figure its take-home from, so it counts as $0 brought home. Its W-4 status has no withholding table, or there is no pay today. An admin can add the table in Settings → Reference Data. Or add the pay in Profiles → Salary.",
    ]);
  });

  it("a brokerage goal the money only partly covers, and one it doesn't", () => {
    const goal = (id: number, name: string) => ({
      id,
      name,
      targetAmount: 50_000,
      targetYear: 2028,
      priority: id,
    });
    const input = couple(
      { brokerageGoals: [goal(1, "Car"), goal(2, "Boat")] },
      [
        annRoth(),
        {
          ...acct("Bo Taxable", "brokerage", 20_000, 2, "afterTax"),
          parentCategory: "Portfolio",
        },
      ],
    );
    expect(yearNotes(input, 2028)).toEqual([
      'Brokerage goal "Car" part-funded — insufficient balance',
      'Brokerage goal "Boat" unfunded — insufficient balance',
    ]);
  });
});

describe("a retired year's withdrawal notes", () => {
  const only401k = makeAccountBalances({
    preTax: 100_000,
    taxFree: 0,
    hsa: 0,
    afterTax: 0,
    afterTaxBasis: 0,
  });

  it("a Traditional cap that leaves need unmet", () => {
    const { warnings } = routeWithdrawalsWaterfall(
      30_000,
      makeDecumulationConfig({
        withdrawalOrder: ["401k"],
        withdrawalTaxTypeCaps: { traditional: 20_000, roth: null },
      }),
      only401k,
    );
    expect(noteTexts(warnings)).toEqual([
      "Traditional withdrawal cap hit — $10,000 unmet from 401k",
    ]);
  });

  it("an account's withdrawal cap", () => {
    const { warnings } = routeWithdrawalsWaterfall(
      6_000.5,
      makeDecumulationConfig({
        withdrawalOrder: ["401k"],
        withdrawalAccountCaps: caps({ "401k": 5_000 }),
      }),
      only401k,
    );
    expect(noteTexts(warnings)).toEqual([
      "401k withdrawal capped at $5,000 — $1,000.5 shifts to next account",
    ]);
  });

  it("a draw past the bracket target", () => {
    expect(noteTexts([pastTargetWarning(1_234.5)])).toEqual([
      "$1,235 went past your bracket target, because the other accounts couldn't cover the year's spending.",
    ]);
  });

  it.each([
    [
      { "401k": 0.7, ira: -0.2, hsa: -0.1, brokerage: 0.5 },
      [
        "Withdrawal split below 0% for ira, hsa counts as 0%.",
        "Withdrawal splits sum to 120%, not 100%: each account gives its split's part of the total, so the year draws its need.",
      ],
    ],
    [
      { "401k": 0.8765 },
      [
        "Withdrawal splits sum to 87.65%, not 100%: each account gives its split's part of the total, so the year draws its need.",
      ],
    ],
    [
      {},
      [
        "Withdrawal splits sum to 0%: this year is drawn from every account in proportion to what each can give.",
      ],
    ],
  ])("withdrawal splits of %j", (splits, sentences) => {
    const { warnings } = routeWithdrawalsPercentage(
      1_000,
      makeDecumulationConfig({
        withdrawalSplits: { ...buildCategoryRecord(() => 0), ...splits },
      }),
      makeAccountBalances(),
    );
    expect(noteTexts(warnings)).toEqual(sentences);
  });

  it.each([
    ["brokerage", { withdrawal: 500 }, "brokerage"],
    ["401k", { withdrawal: 500, rothWithdrawal: 500 }, "401k Roth"],
    [
      "401k",
      { withdrawal: 500, traditionalWithdrawal: 500 },
      "401k traditional",
    ],
  ] as const)(
    "a %s draw with no account to take it from",
    (cat, slot, label) => {
      const { warnings } = distributeWithdrawals(
        [makeDecumulationSlot(cat, slot)],
        [],
        (ia) => ia.name,
        new Map(),
      );
      expect(noteTexts(warnings)).toEqual([
        `Individual-account shortfall: $500.00 of ${label} withdrawal could not be allocated to any tracked account`,
      ]);
    },
  );
});

describe("a retired year's RMD notes", () => {
  it("a household's RMD its accounts can't pay", () => {
    const { warnings } = enforceRmd({
      age: 75,
      rmdStartAge: 73,
      priorYearEndTradBalance: 100_000,
      overrideRmdRequired: 45_454.55,
      slots: [],
      totalTraditionalWithdrawal: 0,
      totalWithdrawal: 0,
      accountBalance: makeAccountBalances({ preTax: 0 }),
      qcdCredit: 0,
      nonRetirement: noPortfolioMoney(),
    });
    expect(noteTexts(warnings)).toEqual([
      "RMD SHORTFALL: $45455 of Traditional distribution still required this year but only $0 available. IRS penalty (25% excise tax) on the $45455 shortfall would be ~$11364. The rest of the balance is held as Portfolio money, in accounts Ledgr doesn't draw for retirement — take it from there to meet the RMD.",
    ]);
  });

  it("one person's RMD their accounts can't pay", () => {
    const bo = acct("Bo IRA", "ira", 1_000, 2);
    const { warnings } = enforceOwnerRmds({
      owners: [{ personId: 2, personName: "Bo", required: 5_000 }],
      primaryPersonId: 1,
      slots: [],
      totalTraditionalWithdrawal: 0,
      totalWithdrawal: 0,
      accountBalance: {
        ...makeAccountBalances({ preTax: 0 }),
        ira: { structure: "roth_traditional", traditional: 1_000, roth: 0 },
      },
      indAccounts: [bo],
      indKey: (ia) => ia.name,
      indBalance: new Map([[bo.name, 1_000]]),
      nonRetirement: noPortfolioMoney(),
    });
    expect(noteTexts(warnings)).toEqual([
      "RMD SHORTFALL: Bo's accounts can pay $1000 of the $5000 Traditional distribution required this year. IRS penalty (25% excise tax) on the $4000 shortfall would be ~$1000. The rest of Bo's balance is held as Portfolio money, in accounts Ledgr doesn't draw for retirement — take it from there to meet the RMD.",
    ]);
  });

  it("a Traditional account with no owner", () => {
    const input = household([
      acct("Old IRA", "ira", 440_000, undefined),
      acct("Bo 401k", "401k", 500_000, 2),
    ]);
    expect(yearNotes(input, 2026)).toEqual([
      "A Traditional account has no owner — its RMD is counted with the primary person's. Give it an owner so the RMD falls on the right person.",
    ]);
  });
});

describe("a retired year's Medicare and ACA notes", () => {
  const irmaa = {
    filingStatus: "MFJ",
    irmaaBrackets: shippedTaxTables(2026).irmaaBrackets,
    projectedMagi: 220_000,
    magiTaxYear: 2026,
    rothConversionAmount: 20_000,
  } as const;
  const conversion =
    "IRMAA: the 2026 Roth conversion of $20000 pushed 2026 MAGI over the $218,000 cliff — adding $1,148.4/yr to each person's surcharge";

  it("a conversion over a Medicare cliff", () => {
    expect(
      noteTexts(checkIrmaa({ ...irmaa, anyPayer: true }).warnings),
    ).toEqual([conversion]);
  });

  it.each([
    [1, "the person"],
    [2, "the 2 people"],
  ])("a tier with no Part B split and %i off Part D", (off, whom) => {
    const unsplit = {
      MFJ: [{ magiThreshold: 218_000, annualSurcharge: 1_148.4 }],
    };
    expect(
      noteTexts(
        checkHouseholdIrmaa({
          ...irmaa,
          irmaaBrackets: unsplit,
          people: [0, 1].map((i) => ({ medicarePartD: i >= off, share: 1 })),
        }).warnings,
      ),
    ).toEqual([
      conversion,
      `IRMAA: the 2026 MAGI's tier has no Part B/Part D split, so the full surcharge is charged for ${whom} not on Part D`,
    ]);
  });

  it("a surcharge read from a working year", () => {
    const { warnings } = settleIrmaaCharge(
      {
        input: {
          filingStatus: "Single",
          irmaaOnTopOfBudget: true,
          people: onePerson(1960),
        },
      } as never,
      {
        year: 2028,
        setup: { year: 2028, spendingShare: 1 },
        tables: { grownIrmaaBracketsForCheck: irmaa.irmaaBrackets },
      } as never,
      { year: 2026, magi: 300_000, rothConversion: 0, worked: true },
    );
    expect(noteTexts(warnings)).toEqual([
      "IRMAA 2028: $6,355 surcharge from 2026 working-year income ($300,000 MAGI). Stopping work is a life-changing event: file Form SSA-44 and Social Security can use your lower income instead.",
    ]);
  });

  it.each([
    [
      80_000,
      5_000,
      "ACA: MAGI $85000 exceeds $84,600 cliff by $400 — subsidy lost — sourcing $400 less from brokerage (and more from Roth) would keep MAGI under the cliff",
    ],
    [
      84_700,
      0,
      "ACA: MAGI $84700 exceeds $84,600 cliff by $100 — subsidy lost",
    ],
  ])(
    "income over the ACA cliff: %i drawn, %i of gains",
    (traditionalDraws, realizedGains, sentence) => {
      const input: AcaInput = {
        enableAcaAwareness: true,
        monthBeforeMedicare: true,
        householdSize: 2,
        fplGrowthFactor: 1,
        fplByHousehold: shippedTaxTables().fplByHousehold,
        income: {
          traditionalDraws,
          realizedGains,
          rothTaxableGrowth: 0,
          rothConversions: 0,
          wages: 0,
          socialSecurity: { gross: 0 },
        },
      };
      expect(noteTexts(checkAca(input).warnings)).toEqual([sentence]);
    },
  );
});
