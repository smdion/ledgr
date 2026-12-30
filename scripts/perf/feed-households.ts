/**
 * Households with bank feeds for the page timer: the e2e-d couple with ten accounts, each linked
 * to its own feed, and one balance and holdings report a day from every feed. The reports are
 * written by the sync's own writers, as an answer from SimpleFIN is; every name and amount is
 * invented. They are not recorded baseline households.
 */
import type { Db } from "@/lib/db";
import type { SimplefinAccount } from "@/lib/simplefin/client";
import { ingestInvestmentData } from "@/server/services/sync/simplefin/ingest";
import { upsertSimplefinAccounts } from "@/server/services/sync/simplefin/accounts";
import { heldAccount } from "../../tests/baseline/household-parts";
import { HOUSEHOLDS } from "../../tests/baseline/households";
import {
  seedHousehold,
  type Caller,
  type Household,
} from "../../tests/baseline/seed";

const FEEDS = 10;
const SHARES = 100;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

type FeedHousehold = { key: string; reports: number };

/** By how many reports each feed has sent. */
export const FEED_HOUSEHOLDS: FeedHousehold[] = [
  { key: "feeds-15", reports: 15 },
  { key: "feeds-120", reports: 120 },
];

const accountKey = (feed: number) => `FEED${feed}`;
const feedNumbers = Array.from({ length: FEEDS }, (_, i) => i);

function household(key: string): Household {
  const couple = HOUSEHOLDS.find((h) => h.key === "e2e-d");
  if (!couple) throw new Error("feed-households: no household e2e-d");
  return {
    ...couple,
    key,
    source: "e2e-d with ten accounts, each linked to a bank feed",
    accounts: feedNumbers.map((feed) =>
      heldAccount(
        accountKey(feed),
        {
          institution: `Example Broker ${feed % 5}`,
          accountType: "brokerage",
          label: `Feed ${feed}`,
          owner: null,
          ownershipType: "joint",
          parentCategory: "Retirement",
        },
        [{ owner: null, taxType: "afterTax", amount: `${100_000 + feed}` }],
      ),
    ),
  };
}

/** What each feed answers with `daysAgo` days before `now`. The hour moves from day to day, so
 *  reports land on both sides of midnight and of the 4 pm close. */
function answers(now: Date, daysAgo: number): SimplefinAccount[] {
  return feedNumbers.map((feed) => {
    const hoursEarlier = (daysAgo * 5 + feed) % 24;
    const price = 1_000 + feed - daysAgo * 0.37;
    const value = Math.round(SHARES * price * 100) / 100;
    return {
      id: `feed-${feed}`,
      name: `Feed ${feed}`,
      orgName: `Example Broker ${feed % 5}`,
      balance: value,
      balanceDate: new Date(
        now.getTime() - daysAgo * DAY_MS - hoursEarlier * HOUR_MS,
      ),
      holdings: [
        {
          symbol: "",
          description: `Example Fund ${feed}`,
          shares: SHARES,
          marketValue: value,
          costBasisPerShare: null,
        },
      ],
      transactions: [],
    };
  });
}

/** Seeds the household, links its feeds and stores their reports, the last ones dated `now`. */
export async function seedFeedHousehold(
  call: Caller,
  db: Db,
  { key, reports }: FeedHousehold,
  now: Date,
): Promise<void> {
  const ids = await seedHousehold(call, household(key));
  const { written } = await upsertSimplefinAccounts(
    db,
    { accounts: answers(now, 0), accountIdsWithUntrustedBalance: [] },
    now,
  );
  const registry = new Map<
    string,
    { id: number; linkedPerformanceAccountId: number }
  >();
  for (const feed of feedNumbers) {
    const externalId = `feed-${feed}`;
    const row = written.find((r) => r.externalAccountId === externalId);
    const performanceAccountId = ids.perf[accountKey(feed)];
    if (!row || performanceAccountId === undefined)
      throw new Error(`feed-households: ${externalId} was not stored`);
    await call.simplefin.setAccountMapping({
      id: row.id,
      performanceAccountId,
    });
    registry.set(externalId, {
      id: row.id,
      linkedPerformanceAccountId: performanceAccountId,
    });
  }
  for (let daysAgo = reports - 1; daysAgo >= 0; daysAgo--)
    await ingestInvestmentData(db, {
      accounts: answers(now, daysAgo),
      registry,
      windowStart: now,
      accountIdsWithErrors: new Set(),
      accountIdsWithUntrustedBalance: new Set(),
      now,
    });
}
