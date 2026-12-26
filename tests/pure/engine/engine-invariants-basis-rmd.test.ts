/**
 * Engine invariants: brokerage basis is kept per account, and unspent RMD
 * money stays retirement money.
 */
import { describe, it, expect } from "vitest";
import { calculateProjection } from "@/lib/pure/engine";
import type { IndividualAccountInput } from "@/lib/pure/accounts/account-balances.types";
import type {
  ProjectionInput,
  EngineDecumulationYear,
} from "@/lib/pure/engine/types";
import { shippedTaxTables } from "../../helpers/tax-data";
import { engineInput, type FixtureInput } from "../fixtures/engine-input";
import { AS_OF, makeFixture } from "../fixtures/engine-arbitraries";
import { noteTexts } from "../../helpers/note-texts";
import { overflowInput } from "./engine-invariants-helpers";

describe("engine invariants", () => {
  describe("retirement money stays retirement money", () => {
    describe("brokerage basis per account", () => {
      // Retired; a Retirement brokerage at 28% basis and a Portfolio one at
      // 55%; withdrawals take brokerage first.
      const twoBrokeragesFixture = (): FixtureInput => {
        const base = makeFixture({
          currentAge: 66,
          retirementYear: AS_OF.getFullYear(),
        });
        return {
          ...base,
          decumulationDefaults: {
            ...base.decumulationDefaults,
            withdrawalOrder: ["brokerage", "401k", "403b", "ira", "hsa"],
          },
          startingBalances: {
            ...base.startingBalances,
            afterTax: 40000,
            afterTaxBasis: 13900,
          },
          startingAccountBalances: {
            ...base.startingAccountBalances!,
            brokerage: {
              structure: "basis_tracking",
              balance: 40000,
              basis: 13900,
            },
          },
          individualAccounts: [
            {
              name: "401k",
              category: "401k",
              taxType: "preTax",
              startingBalance: 80000,
              parentCategory: "Retirement",
            },
            {
              name: "401k",
              category: "401k",
              taxType: "taxFree",
              startingBalance: 20000,
              parentCategory: "Retirement",
            },
            {
              name: "IRA",
              category: "ira",
              taxType: "preTax",
              startingBalance: 30000,
              parentCategory: "Retirement",
            },
            {
              name: "IRA",
              category: "ira",
              taxType: "taxFree",
              startingBalance: 20000,
              parentCategory: "Retirement",
            },
            {
              name: "HSA",
              category: "hsa",
              taxType: "hsa",
              startingBalance: 15000,
              parentCategory: "Retirement",
            },
            {
              name: "Retirement brokerage",
              category: "brokerage",
              taxType: "afterTax",
              startingBalance: 30000,
              startingBasis: 8400,
              parentCategory: "Retirement",
            },
            {
              name: "Long-term brokerage",
              category: "brokerage",
              taxType: "afterTax",
              startingBalance: 10000,
              startingBasis: 5500,
              parentCategory: "Portfolio",
            },
          ],
        };
      };
      const twoBrokerages = () => engineInput(twoBrokeragesFixture());

      it("a retirement brokerage withdrawal is priced at the Retirement brokerage's own basis", () => {
        const first = calculateProjection(
          twoBrokerages(),
        ).projectionByYear.find(
          (y): y is EngineDecumulationYear => y.phase === "decumulation",
        )!;
        const slot = first.slots.find((sl) => sl.category === "brokerage")!;
        expect(slot.withdrawal).toBeGreaterThan(0);
        // Start of that year, year 0: 8,400 / 30,000 (28%), well under the
        // 13,900/40,000 blended ratio (34.75%).
        expect(slot.basisPortion! / slot.withdrawal).toBeLessThan(0.3);
      });

      it("Portfolio basis never moves in retirement; accounts add up to the total; no basis drift", () => {
        const years = calculateProjection(twoBrokerages()).projectionByYear;
        for (const y of years) {
          const brokerage = (y.individualAccountBalances ?? []).filter(
            (a) => a.category === "brokerage",
          );
          const portfolio = brokerage.find(
            (a) => a.parentCategory === "Portfolio",
          )!;
          if (y.phase === "decumulation")
            expect(
              portfolio.costBasis,
              `${y.year} Portfolio basis`,
            ).toBeCloseTo(5500, 0);
          expect(
            noteTexts(y.warnings).filter((w) => w.includes("brokerage basis")),
            `${y.year}`,
          ).toEqual([]);
        }
      });

      const noBasisDrift = (input: ProjectionInput) => {
        const years = calculateProjection(input).projectionByYear;
        for (const y of years)
          expect(
            noteTexts(y.warnings).filter((w) => w.includes("brokerage basis")),
            `${y.year}`,
          ).toEqual([]);
        return years;
      };

      it("each year's brokerage withdrawal uses exactly the Retirement brokerage's ratio", () => {
        const years = calculateProjection(twoBrokerages()).projectionByYear;
        // The first retirement year, year 0, priced at the opening 8,400 / 30,000.
        const i = years.findIndex((y) => y.phase === "decumulation");
        expect(i).toBe(0);
        const slot = (years[i] as EngineDecumulationYear).slots.find(
          (sl) => sl.category === "brokerage",
        )!;
        expect(slot.basisPortion! / slot.withdrawal).toBeCloseTo(
          8_400 / 30_000,
          3,
        );
      });

      it("Roth conversions paid from brokerage leave no basis drift", () => {
        // A Retirement brokerage big enough to keep paying conversion tax,
        // and Traditional money worth converting.
        const small = twoBrokeragesFixture();
        const base = engineInput({
          ...small,
          startingBalances: {
            ...small.startingBalances,
            preTax: 600000,
            afterTax: 410000,
            afterTaxBasis: 120000,
          },
          startingAccountBalances: {
            ...small.startingAccountBalances!,
            "401k": {
              structure: "roth_traditional",
              traditional: 570000,
              roth: 20000,
            },
            brokerage: {
              structure: "basis_tracking",
              balance: 410000,
              basis: 120000,
            },
          },
          individualAccounts: small.individualAccounts!.map((ia) =>
            ia.name === "Retirement brokerage"
              ? { ...ia, startingBalance: 400000, startingBasis: 114500 }
              : ia.name === "401k" && ia.taxType === "preTax"
                ? { ...ia, startingBalance: 570000 }
                : ia,
          ),
        });
        const years = noBasisDrift({
          ...base,
          decumulationDefaults: {
            ...base.decumulationDefaults,
            distributionTaxRates: {
              ...shippedTaxTables(),
              ...base.decumulationDefaults.distributionTaxRates,
              enableRothConversions: true,
              rothConversionTarget: 0.22,
              taxBrackets: [
                { threshold: 0, baseWithholding: 0, rate: 0.1 },
                { threshold: 23200, baseWithholding: 2320, rate: 0.12 },
                { threshold: 94300, baseWithholding: 10852, rate: 0.22 },
              ],
              grossUpForTaxes: true,
              taxMultiplier: 1.0,
            },
          },
        });
        expect(
          years.some(
            (y) =>
              y.phase === "decumulation" &&
              (y as EngineDecumulationYear).rothConversionAmount > 0,
          ),
        ).toBe(true);
      });

      it("a lump sum in retirement brings its basis with it", () => {
        const base = twoBrokerages();
        const year = base.asOfDate.getFullYear() + 3;
        noBasisDrift({
          ...base,
          decumulationOverrides: [
            {
              year,
              lumpSums: [{ amount: 50000, targetAccount: "brokerage" }],
            },
          ] satisfies ProjectionInput["decumulationOverrides"],
        });
      });

      it("without contribution specs, brokerage contributions keep their basis", () => {
        const base = overflowInput();
        noBasisDrift({
          ...base,
          contributionSpecs: undefined,
          individualAccounts: base.individualAccounts.map((ia) =>
            ia.category === "brokerage"
              ? { ...ia, startingBasis: ia.startingBalance }
              : ia,
          ),
          accumulationDefaults: {
            ...base.accumulationDefaults,
            accountSplits: {
              "401k": 0.5,
              "403b": 0,
              hsa: 0,
              ira: 0,
              brokerage: 0.5,
            },
          },
        });
      });

      it("a goal's draw never touches Retirement basis", () => {
        const base = overflowInput();
        const year = base.asOfDate.getFullYear() + 2;
        const withBasis = (input: ProjectionInput): ProjectionInput => ({
          ...input,
          individualAccounts: input.individualAccounts.map((ia) =>
            ia.category === "brokerage"
              ? { ...ia, startingBasis: ia.startingBalance / 2 }
              : ia,
          ),
        });
        const retirementBasis = (input: ProjectionInput) =>
          calculateProjection(withBasis(input))
            .projectionByYear.find((y) => y.year === year)!
            .individualAccountBalances!.filter(
              (a) =>
                a.category === "brokerage" && a.parentCategory === "Retirement",
            )
            .reduce((t, a) => t + (a.costBasis ?? 0), 0);
        expect(
          retirementBasis({
            ...base,
            brokerageGoals: [
              {
                id: 1,
                name: "Car",
                targetAmount: 10000,
                targetYear: year,
                priority: 1,
              },
            ],
          }),
        ).toBeCloseTo(retirementBasis(base), 0);
      });
    });

    describe("unspent RMD money stays retirement money", () => {
      // Age 75 with a $3.2M Traditional 401(k) and a $40k budget: the RMD
      // far exceeds spending; the rest is reinvested.
      const rmdHousehold = (
        brokerages: IndividualAccountInput[],
        handling: "reinvest" | "spend" = "reinvest",
      ): ProjectionInput => {
        const base = makeFixture({
          currentAge: 75,
          retirementYear: AS_OF.getFullYear() - 10,
          projectionEndYear: AS_OF.getFullYear() + 3,
          birthYear: 1950,
          currentSalary: 0,
          annualExpenses: 40000,
          decumulationAnnualExpenses: 40000,
          socialSecurityAnnual: 30000,
          ssStartAge: 70,
        });
        const brok = brokerages.reduce((t, b) => t + b.startingBalance, 0);
        const brokBasis = brokerages.reduce(
          (t, b) => t + (b.startingBasis ?? 0),
          0,
        );
        return engineInput({
          ...base,
          individualAccounts: [
            {
              name: "401k",
              category: "401k",
              taxType: "preTax",
              startingBalance: 3200000,
              ownerPersonId: 1,
              ownerName: "Alex",
              parentCategory: "Retirement",
            },
            ...brokerages,
          ],
          startingBalances: {
            preTax: 3200000,
            taxFree: 0,
            afterTax: brok,
            afterTaxBasis: brokBasis,
            hsa: 0,
          },
          startingAccountBalances: {
            ...base.startingAccountBalances!,
            "401k": {
              structure: "roth_traditional",
              traditional: 3200000,
              roth: 0,
            },
            ira: { structure: "roth_traditional", traditional: 0, roth: 0 },
            hsa: { structure: "single_bucket", balance: 0 },
            brokerage: {
              structure: "basis_tracking",
              balance: brok,
              basis: brokBasis,
            },
          },
          decumulationDefaults: {
            ...base.decumulationDefaults,
            withdrawalOrder: ["401k", "403b", "ira", "brokerage", "hsa"],
            rmdExcessHandling: handling,
          },
        });
      };
      const brok = (
        name: string,
        bal: number,
        parentCategory: string,
        extra: Partial<IndividualAccountInput> = {},
      ): IndividualAccountInput => ({
        name,
        category: "brokerage",
        taxType: "afterTax",
        startingBalance: bal,
        startingBasis: bal / 2,
        parentCategory,
        ...extra,
      });
      const firstYear = (input: ProjectionInput) => {
        const y = calculateProjection(input).projectionByYear.find(
          (r): r is EngineDecumulationYear => r.phase === "decumulation",
        )!;
        return {
          excess: y.rmdExcessAmount,
          // An account with no row (the projection-only one while empty) holds $0.
          bal: (name: string) =>
            y.individualAccountBalances!.find((a) => a.name === name)
              ?.balance ?? 0,
          hasRow: (name: string) =>
            y.individualAccountBalances!.some((a) => a.name === name),
        };
      };

      it("by default it's spread over the Retirement brokerages; Portfolio gets none", () => {
        const accts = [
          brok("A", 30000, "Retirement"),
          brok("B", 10000, "Retirement"),
          brok("P", 50000, "Portfolio"),
        ];
        const reinvest = firstYear(rmdHousehold(accts));
        const spend = firstYear(rmdHousehold(accts, "spend"));
        expect(reinvest.excess).toBeGreaterThan(0);
        expect(reinvest.bal("P")).toBeCloseTo(spend.bal("P"), 0);
        expect(reinvest.bal("A") - spend.bal("A")).toBeGreaterThan(
          reinvest.bal("B") - spend.bal("B"),
        );
      });

      it("the chosen account receives all of it", () => {
        const accts = [
          brok("A", 30000, "Retirement"),
          brok("B", 10000, "Retirement", { rmdExcessTarget: true }),
          brok("P", 50000, "Portfolio"),
        ];
        const reinvest = firstYear(rmdHousehold(accts));
        const spend = firstYear(rmdHousehold(accts, "spend"));
        expect(reinvest.bal("A")).toBeCloseTo(spend.bal("A"), 0);
        expect(reinvest.bal("P")).toBeCloseTo(spend.bal("P"), 0);
        expect(reinvest.bal("B") - spend.bal("B")).toBeGreaterThan(0);
      });

      it("with no Retirement brokerage, the projection-only one takes it and nothing else", () => {
        const accts = [
          brok("P", 50000, "Portfolio"),
          brok("Projected", 0, "Retirement", {
            origin: "projected",
            startingBasis: 0,
          }),
        ];
        const reinvest = firstYear(rmdHousehold(accts));
        const spend = firstYear(rmdHousehold(accts, "spend"));
        expect(reinvest.bal("P")).toBeCloseTo(spend.bal("P"), 0);
        expect(reinvest.bal("Projected")).toBeGreaterThan(0);
        expect(spend.bal("Projected")).toBe(0);
        // Shown once it holds money, hidden while empty.
        expect(reinvest.hasRow("Projected")).toBe(true);
        expect(spend.hasRow("Projected")).toBe(false);
      });
    });
  });
});
