/**
 * The portfolio_balances envelope carries the Account Balances card's figures: the latest
 * snapshot's total and its groups, from the card's own breakdowns, the typed names as untrusted
 * rows. With no snapshot it says so, with no figures.
 */
import "../routers/setup-mocks";
import { afterEach, describe, expect, it } from "vitest";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import { portfolioBreakdowns } from "@/lib/pure/net-worth/portfolio-breakdowns";
import { portfolioReadingOf } from "@/lib/pure/net-worth/portfolio-reading";
import {
  seedPerformanceAccount,
  seedPerson,
  seedSnapshot,
  viewerSession,
} from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { shapedBy } from "./contract";

const portfolioBalances = readingTool("portfolio");

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

async function household() {
  const { caller, db, cleanup } = await createTestCaller(viewerSession);
  cleanups.push(cleanup);
  const alex = await seedPerson(db, "Alex Example");
  const workplace = seedPerformanceAccount(db, {
    institution: "Harbor Funds",
    ownerPersonId: alex,
  });
  const brokerage = seedPerformanceAccount(db, {
    institution: "Lighthouse Brokerage",
    accountType: "brokerage",
    accountLabel: "Lighthouse Brokerage Account",
    parentCategory: "Portfolio",
    ownershipType: "joint",
  });
  seedSnapshot(db, "2026-11-30", [
    {
      performanceAccountId: workplace,
      amount: "120000.00",
      taxType: "preTax",
      institution: "Harbor Funds",
      accountType: "401k",
      ownerPersonId: alex,
    },
    {
      performanceAccountId: workplace,
      amount: "30000.00",
      taxType: "taxFree",
      institution: "Harbor Funds",
      accountType: "401k",
      ownerPersonId: alex,
    },
    {
      performanceAccountId: brokerage,
      amount: "50000.00",
      taxType: "afterTax",
      institution: "Lighthouse Brokerage",
      accountType: "brokerage",
      ownerPersonId: null,
    },
  ]);
  return caller;
}

describe("portfolio_balances meets the reading contract", () => {
  it("serves the card's own breakdowns, and sends each group with its typed name as untrusted", async () => {
    const caller = await household();
    const reading = await caller.projection.readings.getPortfolio();
    // The card's path: its three queries into the same breakdowns.
    const latest = await caller.netWorth.portfolioSnapshots.getLatest();
    const accounts = await caller.performance.performanceAccounts.list();
    const people = await caller.people.list();
    const card = portfolioBreakdowns(
      latest!.accounts,
      accounts,
      new Map(people.map((p) => [p.id, p.name])),
    )!;
    expect(reading.total).toBe(card.portfolioTotal);
    expect(reading.byAccountType).toEqual(card.accountTypeRows);
    expect(reading.byInstitution).toEqual(card.institutionRows);
    expect(reading.byPerson).toEqual(card.personRows);
    expect(reading.byPersonAndTaxType).toEqual(card.personDetailRows);
    expect(reading.byTaxBucket).toEqual(card.taxRows);
    expect(reading.byAccount.map((a) => a.amount)).toEqual([150000, 50000]);

    const envelope = (await shapedBy(portfolioBalances, reading)) as Envelope;
    expect(envelope.answers.map((a) => a.leads)).toEqual([true]);
    expect(envelope.pageSays?.text).toBe(reading.sentence);
    expect(envelope.pageSays?.text).toContain("2026-11-30");
    const institution = envelope.figures.find(
      (f) => f.key === "portfolio.byInstitution",
    );
    expect(institution?.row).toEqual({ untrusted: "Harbor Funds" });
    expect(
      envelope.figures.find((f) => f.key === "portfolio.total"),
    ).toMatchObject({
      display: "$200,000.00",
      dollars: { recordedOn: "2026-11-30" },
    });
    // Every balance is as recorded on the snapshot's day.
    expect(envelope.figures.map((f) => f.dollars)).toEqual(
      envelope.figures.map(() => ({ recordedOn: "2026-11-30" })),
    );
    expect(unexplainedFigures(envelope)).toEqual([]);
  });

  it("says the latest snapshot holds no money, with no figures and nothing to enter", async () => {
    const reading = portfolioReadingOf(
      {
        snapshotDate: "2026-11-30",
        rows: [
          {
            taxType: "afterTax",
            subType: null,
            label: null,
            performanceAccountId: null,
            ownerPersonId: null,
            accountType: "brokerage",
            institution: "Lighthouse Brokerage",
            amount: "0.00",
          },
        ],
      },
      [],
      new Map(),
    );
    expect(reading.verdict.kind).toBe("noMoney");
    expect(reading.total).toBeNull();
    const envelope = (await shapedBy(portfolioBalances, reading)) as Envelope;
    expect(envelope.pageSays?.text).toContain("2026-11-30");
    expect(envelope.figures).toEqual([]);
    expect(envelope.missing).toEqual([]);
  });

  it("says no snapshot is saved, with no figures", async () => {
    const { caller, cleanup } = await createTestCaller(viewerSession);
    cleanups.push(cleanup);
    const reading = await caller.projection.readings.getPortfolio();
    expect(reading.verdict.kind).toBe("noSnapshot");
    const envelope = (await shapedBy(portfolioBalances, reading)) as Envelope;
    expect(envelope.pageSays?.text).toBe(reading.sentence);
    expect(envelope.figures).toEqual([]);
    expect(envelope.missing).toMatchObject([
      { key: "snapshot", status: "notEntered" },
    ]);
  });
});
