/**
 * The tax_buckets envelope carries the Tax Buckets "Now" view's figures: the latest snapshot's
 * breakdown, grouped (buildBuckets) as the page shows it, with its sentence and its notes.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import { buildBuckets } from "@/lib/pure/accounts/tax-buckets/accessible-buckets";
import { taxBucketsReadingOf } from "@/lib/pure/accounts/tax-buckets/now-reading";
import { formatCurrency } from "@/lib/utils/format";
import { taxBucketBreakdown } from "@/server/services/tax/tax-bucket-breakdown";
import { NOW_SAYS } from "@/lib/config/display-labels/tax-buckets";
import { createTestCaller } from "../routers/setup-app";
import { seedHousehold } from "../baseline/seed";
import { HOUSEHOLDS } from "../baseline/households";
import { BASELINE_NOW } from "../baseline/router-suite";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { shapedBy } from "./contract";

const tool = readingTool("taxBuckets");

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: BASELINE_NOW });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled"))),
  );
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("tax_buckets meets the reading contract", () => {
  it("serves the latest snapshot's breakdown, grouped as the page groups it", async () => {
    const household = HOUSEHOLDS.find((h) => h.key === "el-h1")!;
    const { caller, rawDb, cleanup } = await createTestCaller();
    try {
      await seedHousehold(caller, household);
      const reading = await caller.projection.readings.getTaxBuckets();
      if (reading.leads !== "recorded") throw new Error(reading.leads);
      // The "now" breakdown, grouped by buildBuckets (as a client reads it: JSON).
      const now: Awaited<ReturnType<typeof taxBucketBreakdown>> = JSON.parse(
        JSON.stringify(await taxBucketBreakdown(rawDb, new Date())),
      );
      const grouped = buildBuckets(now.accounts);
      expect(reading.accounts).toEqual(now.accounts);
      expect(reading.household).toEqual({
        balance: grouped.householdTotal,
        accessible: grouped.householdAccessible,
        locked: grouped.householdLocked,
        excluded: grouped.householdExcluded,
      });
      expect(reading.buckets.length).toBeGreaterThan(0);
      for (const b of reading.buckets)
        expect(b.amounts.balance).toBe(grouped.buckets.get(b.key)!.balance);

      const envelope = (await shapedBy(tool, reading)) as Envelope;
      expect(envelope.pageSays?.text).toBe(reading.sentence);
      expect(envelope.answers.map((a) => [a.basis, a.leads])).toEqual([
        ["recorded", true],
      ]);
      expect(
        envelope.figures.find((f) => f.key === "taxBuckets.total")?.display,
      ).toBe(formatCurrency(grouped.householdTotal));
      expect(unexplainedFigures(envelope)).toEqual([]);
    } finally {
      await cleanup();
    }
  }, 120_000);

  it("sends each note as untrusted, in the page's order", async () => {
    const reading = taxBucketsReadingOf(
      {
        accounts: [],
        unknownTypeNotes: ["An unknown type row"],
        ownerNotes: ["Example Roth IRA names a gone owner"],
        basisNotes: ["Example Roth IRA has no basis"],
      },
      true,
    );
    const envelope = (await shapedBy(tool, reading)) as Envelope;
    expect(envelope.notes).toEqual([
      { untrusted: "An unknown type row" },
      { untrusted: "Example Roth IRA names a gone owner" },
      { untrusted: "Example Roth IRA has no basis" },
    ]);
    expect(
      envelope.figures.find((f) => f.key === "taxBuckets.total")?.display,
    ).toBe(formatCurrency(0));
  });

  it("says no snapshot is saved, with no figures", async () => {
    const { caller, cleanup } = await createTestCaller();
    try {
      const reading = await caller.projection.readings.getTaxBuckets();
      expect([reading.leads, reading.verdict.kind]).toEqual([
        "none",
        "noSnapshot",
      ]);
      // The page shows its header line with or without a snapshot.
      expect(reading.sentence).toBe(NOW_SAYS);
      const envelope = (await shapedBy(tool, reading)) as Envelope;
      expect(envelope.pageSays?.text).toBe(reading.sentence);
      expect(envelope.answers).toEqual([]);
      expect(envelope.figures).toEqual([]);
      expect(envelope.missing).toMatchObject([
        { key: "snapshot", status: "notEntered" },
      ]);
    } finally {
      await cleanup();
    }
  }, 120_000);
});
