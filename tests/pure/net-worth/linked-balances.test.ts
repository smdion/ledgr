/**
 * A past day's balances worked back from a budget app's stored transactions
 * (lib/pure/net-worth/linked-balances.ts). Invented households; each expected
 * figure is added by hand. Last sync March 7, 2026.
 */
import { describe, expect, it } from "vitest";
import {
  balanceOnDay,
  linkedBalancesOn,
  type LinkedAccounts,
} from "@/lib/pure/net-worth/linked-balances";

type Row = Parameters<typeof linkedBalancesOn>[2];
type Inputs = Parameters<typeof linkedBalancesOn>[1];
type Loan = Inputs["mortgageLoans"][number];
type Balances = NonNullable<ReturnType<typeof linkedBalancesOn>>;

const entry = (accountId: string, date: string, amount: number) => ({
  accountId,
  date,
  amount,
  deleted: false,
});

const history = (
  balances: Record<string, number>,
  transactions: ReturnType<typeof entry>[],
): LinkedAccounts["history"] => ({
  balances: new Map(Object.entries(balances)),
  transactions,
  fetchedOn: "2026-03-07",
  coversFrom: "2025-01-01",
});

const accounts = (over: Partial<LinkedAccounts> = {}): LinkedAccounts => ({
  history: history({ checking: 30_000 }, []),
  cash: ["checking"],
  creditCards: [],
  debts: new Map(),
  loans: new Map(),
  home: null,
  assets: new Map(),
  debtRows: [],
  typedLiabilities: 0,
  loansFedBySimplefin: new Set(),
  assetItems: [],
  closedOn: new Map(),
  ...over,
});

const inputs = (over: Partial<Inputs> = {}): Inputs => ({
  home: null,
  mortgageLoans: [],
  extraPayments: [],
  todayOtherAssets: 0,
  today: "2026-03-07",
  ...over,
});

const row = (over: Partial<Row> = {}): Row => ({
  yearEndDate: "2024-12-31",
  houseValue: "0",
  otherAssets: "0",
  otherLiabilities: "0",
  mortgageBalance: "0",
  ...over,
});

const DAY = "2025-06-30";

// Interest-free, so each month's payment is all principal.
const loan: Loan = {
  id: 1,
  name: "Home loan",
  isActive: true,
  refinancedFromId: null,
  paidOffDate: null,
  principalAndInterest: "1000",
  interestRate: "0",
  termYears: 30,
  originalLoanAmount: "360000",
  firstPaymentDate: "2020-01-01",
  apiBalance: null,
  apiBalanceDate: null,
};
const home = { purchasePrice: "400000", estimatedValue: "500000" };
const homeRow = row({ houseValue: "450000", mortgageBalance: "300000" });

describe("balanceOnDay", () => {
  const on = (day: string, transactions: ReturnType<typeof entry>[]) =>
    balanceOnDay(history({ a: 1_000 }, transactions), "a", day);

  it("takes off what is dated after the day, and not what is on it", () => {
    const own = [
      entry("a", "2025-05-01", 500),
      entry("a", DAY, 40),
      entry("a", "2025-07-01", 300.1),
      entry("other", "2025-07-01", 9_000),
    ];
    expect(on(DAY, own)).toBe(699.9);
  });

  it("skips a deleted transaction, and one dated after the sync", () => {
    expect(
      on(DAY, [
        { ...entry("a", "2025-08-01", 300), deleted: true },
        entry("a", "2026-04-01", 700),
      ]),
    ).toBe(1_000);
  });

  it("an account with no transaction kept its balance", () => {
    expect(on(DAY, [])).toBe(1_000);
  });

  it("covers the day before the first stored day, and no earlier or later day than it can", () => {
    expect(on("2024-12-31", [entry("a", "2025-01-01", 200)])).toBe(800);
    expect(on("2024-12-30", [])).toBeNull();
    expect(on("2026-03-08", [])).toBeNull();
    expect(balanceOnDay(history({}, []), "a", DAY)).toBeNull();
  });

  it("doesn't read an account that starts later as $0: it can have been added late", () => {
    expect(on(DAY, [entry("a", "2025-08-01", 1_000)])).toBeNull();
  });
});

describe("linkedBalancesOn", () => {
  const cashOnDay = (over: Partial<LinkedAccounts>, r = row()) =>
    linkedBalancesOn(accounts(over), inputs(), r, DAY);

  it("works cash back, so money moved into investments counts once", () => {
    const moved = history({ checking: 30_000 }, [
      entry("checking", "2025-03-10", -20_000),
      entry("checking", "2025-09-01", 4_000),
    ]);
    expect(cashOnDay({ history: moved })).toMatchObject({
      cash: 26_000,
      otherLiabilities: 0,
      yearEndParts: [],
    });
  });

  it("typed cash is known on no past day", () => {
    expect(cashOnDay({ cash: null })).toBeNull();
  });

  describe("debts", () => {
    const debt = {
      id: 7,
      balance: "20000",
      openedDate: "2023-01-01",
      paidOffDate: null as string | null,
    };
    const owing = row({ otherLiabilities: "20000" });

    it("an open debt with no link leaves every balance at the year-end", () => {
      expect(cashOnDay({ debtRows: [debt] }, owing)).toBeNull();
    });

    it("an unlinked debt paid from linked cash counts once: $0 after, unknown before", () => {
      const paid = {
        debtRows: [{ ...debt, paidOffDate: "2025-04-01" }],
        history: history({ checking: 30_000 }, [
          entry("checking", "2025-04-01", -20_000),
        ]),
      };
      expect(cashOnDay(paid, owing)).toMatchObject({
        cash: 30_000,
        otherLiabilities: 0,
      });
      expect(
        linkedBalancesOn(accounts(paid), inputs(), owing, "2025-02-28"),
      ).toBeNull();
    });

    it("a linked debt paid from cash is read on the same day as the cash", () => {
      const paid = accounts({
        debts: new Map([[7, "car"]]),
        debtRows: [debt],
        history: history({ checking: 30_000, car: 0 }, [
          entry("checking", "2025-04-01", -20_000),
          entry("car", "2025-04-01", 20_000),
        ]),
      });
      const on = (day: string) => {
        const { cash, otherLiabilities } = linkedBalancesOn(
          paid,
          inputs(),
          owing,
          day,
        ) as Balances;
        return [cash, otherLiabilities];
      };
      expect(on("2025-02-28")).toEqual([50_000, 20_000]);
      expect(on(DAY)).toEqual([30_000, 0]);
    });

    it("a typed debt, today's or one cleared since, leaves them at the year-end", () => {
      expect(cashOnDay({ typedLiabilities: 100 })).toBeNull();
      // The card explains $500 of the year-end's $20,000.
      const card = {
        creditCards: ["card"],
        history: history({ checking: 30_000, card: -500 }, []),
      };
      expect(cashOnDay(card, owing)).toBeNull();
      expect(cashOnDay(card, row({ otherLiabilities: "500" }))).toMatchObject({
        otherLiabilities: 500,
      });
    });

    it("a year-end row can hold the card as it was on the day the year was closed", () => {
      const card = {
        creditCards: ["card"],
        history: history({ checking: 30_000, card: -900 }, [
          entry("card", "2025-01-08", -400),
        ]),
      };
      const closing = row({ otherLiabilities: "900" });
      expect(cashOnDay(card, closing)).toBeNull();
      expect(
        cashOnDay(
          { ...card, closedOn: new Map([[2024, "2025-01-10"]]) },
          closing,
        ),
      ).toMatchObject({ otherLiabilities: 900 });
    });
  });

  describe("the mortgage", () => {
    const withHome = (
      loans: Loan[],
      over: Partial<LinkedAccounts> = {},
      extraPayments: Inputs["extraPayments"] = [],
      day = DAY,
    ) =>
      linkedBalancesOn(
        accounts(over),
        inputs({ home, mortgageLoans: loans, extraPayments }),
        homeRow,
        day,
      );

    it("an unlinked loan follows its schedule, its payment that day included", () => {
      // 66 payments of 1,000 from January 2020 to June 2025.
      expect(withHome([loan])).toMatchObject({ mortgageBalance: 294_000 });
      expect(withHome([loan], {}, [], "2025-06-01")).toMatchObject({
        mortgageBalance: 294_000,
      });
    });

    it("a linked loan is worked back from its own account", () => {
      const linked = {
        loans: new Map([[1, "mortgage"]]),
        history: history({ checking: 30_000, mortgage: -280_000 }, [
          entry("mortgage", "2025-08-01", 6_000),
        ]),
      };
      expect(withHome([loan], linked)).toMatchObject({
        mortgageBalance: 286_000,
      });
      // Its schedule, not its account, gives a refinanced loan's balance.
      const refinanced = [
        { ...loan, isActive: false },
        { ...loan, id: 2, refinancedFromId: 1, firstPaymentDate: "2025-10-01" },
      ];
      expect(withHome(refinanced, linked)).toBeNull();
    });

    it("a loan SimpleFIN feeds is known only when the budget app has it too", () => {
      const fed = { loansFedBySimplefin: new Set([1]) };
      expect(withHome([loan], fed)).toBeNull();
      expect(
        withHome([loan], {
          ...fed,
          loans: new Map([[1, "mortgage"]]),
          history: history({ checking: 30_000, mortgage: -280_000 }, []),
        }),
      ).toMatchObject({ mortgageBalance: 280_000 });
    });

    it("an extra payment the schedule counts on another side of the day leaves them at the year-end", () => {
      const extra = (paymentDate: string) => [
        {
          loanId: 1,
          paymentDate,
          startDate: null,
          endDate: null,
          amount: "50000",
        },
      ];
      const on = (day: string) =>
        withHome([loan], {}, extra("2025-06-20"), day)?.mortgageBalance;
      expect(on("2025-06-10")).toBeUndefined();
      expect(on("2025-06-25")).toBe(244_000);
      expect(on("2025-05-10")).toBe(295_000);
    });

    it("a year-end mortgage no loan explains leaves them there", () => {
      expect(linkedBalancesOn(accounts(), inputs(), homeRow, DAY)).toBeNull();
    });
  });

  describe("the home", () => {
    it("an unlinked home bought since the year-end leaves every balance there", () => {
      const bought = inputs({
        home,
        mortgageLoans: [{ ...loan, firstPaymentDate: "2025-04-01" }],
      });
      expect(linkedBalancesOn(accounts(), bought, row(), DAY)).toBeNull();
    });

    it("one bought in December, its first payment in February, was already there", () => {
      const bought = inputs({
        home,
        mortgageLoans: [{ ...loan, firstPaymentDate: "2025-02-01" }],
      });
      const atYearEnd = row({
        houseValue: "450000",
        mortgageBalance: "360000",
      });
      // Five payments of 1,000 by June 30.
      expect(
        linkedBalancesOn(accounts(), bought, atYearEnd, DAY),
      ).toMatchObject({ mortgageBalance: 355_000, home: { value: 450_000 } });
    });

    it("so does one bought, or sold, without a mortgage", () => {
      const held = row({ houseValue: "450000" });
      const on = (now: typeof home | null, before: Row) =>
        linkedBalancesOn(accounts(), inputs({ home: now }), before, DAY);
      expect(on(home, row())).toBeNull();
      expect(on(null, held)).toBeNull();
      expect(on(home, held)?.home.value).toBe(450_000);
    });

    it("keeps the year-end's value unlinked, and names it; linked, reads that day's", () => {
      const loans = inputs({ home, mortgageLoans: [loan] });
      expect(linkedBalancesOn(accounts(), loans, homeRow, DAY)).toMatchObject({
        home: { value: 450_000, isLinked: false },
        yearEndParts: ["homeValue"],
      });
      const linked = accounts({
        home: "house",
        history: history({ checking: 30_000, house: 500_000 }, [
          entry("house", "2025-12-01", 20_000),
        ]),
      });
      expect(linkedBalancesOn(linked, loans, homeRow, DAY)).toMatchObject({
        home: { value: 480_000, isLinked: true },
        yearEndParts: [],
      });
    });
  });

  describe("other assets", () => {
    const item = (name: string, year: number, value: string) => ({
      name,
      year,
      value,
      note: null,
    });
    const linked = {
      assets: new Map([["Boat", "boat"]]),
      history: history({ checking: 30_000, boat: 12_000 }, [
        entry("boat", "2025-09-01", -3_000),
      ]),
    };

    it("moves the linked item to that day, and keeps the rest at the year-end", () => {
      const result = linkedBalancesOn(
        accounts({
          ...linked,
          assetItems: [
            item("Boat", 2024, "20000"),
            item("Car", 2024, "7000"),
            item("Boat", 2026, "12000"),
          ],
        }),
        inputs({ todayOtherAssets: 19_000 }),
        row({ otherAssets: "27000" }),
        DAY,
      );
      // 7,000 for the car and 15,000 for the boat
      expect(result).toMatchObject({
        otherAssets: 22_000,
        yearEndParts: ["otherAssets"],
      });
    });

    it("an unlinked item bought or sold since the year-end leaves every balance there", () => {
      const on = (atYearEnd: string, todayOtherAssets: number) =>
        linkedBalancesOn(
          accounts(),
          inputs({ todayOtherAssets }),
          row({ otherAssets: atYearEnd }),
          DAY,
        );
      expect(on("0", 30_000)).toBeNull();
      expect(on("30000", 0)).toBeNull();
      expect(on("0", 0)?.yearEndParts).toEqual([]);
    });

    it("an unlinked item linked since the year-end isn't counted twice", () => {
      const result = linkedBalancesOn(
        accounts({ ...linked, assetItems: [item("Boat", 2026, "12000")] }),
        inputs({ todayOtherAssets: 12_000 }),
        row({ otherAssets: "15000" }),
        DAY,
      );
      expect(result).toBeNull();
    });
  });
});
