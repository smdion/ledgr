/**
 * The tax_buckets_at_retirement envelope carries the Tax Buckets "At Retirement" view's figures:
 * the "now" breakdown carried over computeProjection's run (taxBucketsAtRetirement), grouped by
 * buildBuckets and put in Today's $ by viewDeflator. With no transition, or no Projection, it
 * says so with no figures.
 */
import "../routers/setup-mocks";
import "../baseline/mocks";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import { buildBuckets } from "@/lib/pure/accounts/tax-buckets/accessible-buckets";
import { taxBucketsAtRetirementReadingOf } from "@/lib/pure/accounts/tax-buckets/at-retirement-reading";
import { viewDeflator } from "@/lib/pure/simulation/dollars";
import { PROJECTION_NOT_CONFIGURED_MESSAGE } from "@/lib/pure/simulation/not-configured";
import { formatCurrency } from "@/lib/utils/format";
import { taxBucketBreakdown } from "@/server/services/tax/tax-bucket-breakdown";
import { taxBucketsAtRetirement } from "@/server/services/tax/tax-buckets-at-retirement";
import { createTestCaller } from "../routers/setup-app";
import { seedHousehold } from "../baseline/seed";
import { HOUSEHOLDS } from "../baseline/households";
import { BASELINE_NOW } from "../baseline/router-suite";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { envelopeBreaks, shapedBy } from "./contract";

const tool = readingTool("taxBucketsAtRetirement");

const asReceived = <T>(value: T): T => JSON.parse(JSON.stringify(value));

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

describe("tax_buckets_at_retirement meets the reading contract", () => {
  it("serves the view's projection, grouped and in Today's $", async () => {
    const household = HOUSEHOLDS.find((h) => h.key === "el-h1")!;
    const { caller, rawDb, cleanup } = await createTestCaller();
    try {
      const ids = await seedHousehold(caller, household);
      const selection = {
        contribution: ids.contributionProfile,
        salary: ids.salaryProfile,
      };
      const reading =
        await caller.projection.readings.getTaxBucketsAtRetirement({
          selection,
        });
      // The "now" breakdown over the projection query's run, grouped by buildBuckets
      // and deflated by viewDeflator.
      const now = asReceived(await taxBucketBreakdown(rawDb, new Date()));
      const run = asReceived(
        await caller.projection.computeProjection({ selection }),
      );
      const projection = asReceived(taxBucketsAtRetirement(now, run))!;
      if (!("settings" in run)) throw new Error("no projection run");
      const year = projection.transitionYear!;
      expect(projection.retirementStartsThisYear).toBe(false);
      const grouped = buildBuckets(projection.entries);
      const deflate = viewDeflator("real", {
        annualInflation: run.settings.annualInflation,
        planStart: run.settings.planStart,
      });
      const shown = (v: number) => deflate(v, year, "end");
      if (reading.leads !== "baseline") throw new Error(reading.leads);
      expect(reading.verdict.kind).toBe("projected");
      expect(reading.transition.year).toBe(year);
      expect(reading.household.today).toEqual({
        balance: shown(grouped.householdTotal),
        accessible: shown(grouped.householdAccessible),
        locked: shown(grouped.householdLocked),
        excluded: shown(grouped.householdExcluded),
      });
      expect(reading.household.nominal.balance).toBe(grouped.householdTotal);
      expect(reading.buckets.map((b) => b.today.balance)).toEqual(
        reading.buckets.map((b) => shown(grouped.buckets.get(b.key)!.balance)),
      );

      const envelope = (await shapedBy(tool, reading)) as Envelope;
      expect(envelopeBreaks(reading, envelope)).toEqual([]);
      expect(envelope.answers.map((a) => [a.basis, a.leads])).toEqual([
        ["fixedReturns", true],
      ]);
      const total = envelope.figures.find(
        (f) => f.key === "taxBucketsAtRetirement.total",
      );
      expect(total).toMatchObject({
        display: formatCurrency(shown(grouped.householdTotal)),
        dollars: { today: true },
      });
      expect(
        envelope.figures.find(
          (f) => f.key === "taxBucketsAtRetirement.totalNominal",
        )?.dollars,
      ).toEqual({ yearOf: year });
      const year0 = envelope.figures.find(
        (f) => f.key === "taxBucketsAtRetirement.transitionYear",
      );
      expect(year0?.ages?.length).toBeGreaterThan(0);
      expect(unexplainedFigures(envelope)).toEqual([]);
    } finally {
      await cleanup();
    }
  }, 120_000);

  it("sends only Today's $ when retirement starts this year: they are today's balances", async () => {
    const reading = taxBucketsAtRetirementReadingOf({
      projection: {
        transitionYear: 2026,
        retirementStartsThisYear: true,
        entries: [],
        unmatchedAccountNames: [],
        staleBasisAccountNames: ["Example Roth IRA"],
      },
      prices: {
        annualInflation: 0.03,
        planStart: { year: 2026, yearShareLeft: 1 },
      },
      notConfigured: null,
      hasSnapshot: true,
      people: [{ name: "Alex Example", birthYear: 1966 }],
      notes: [],
    });
    expect(reading.verdict.kind).toBe("startsThisYear");
    const envelope = (await shapedBy(tool, reading)) as Envelope;
    expect(envelopeBreaks(reading, envelope)).toEqual([]);
    expect(envelope.figures.some((f) => f.key.endsWith("Nominal"))).toBe(false);
    expect(envelope.notes).toEqual([
      { untrusted: expect.stringContaining("Example Roth IRA") },
    ]);
  });

  it("says there is no transition left, with no figures and nothing to set up", async () => {
    const reading = taxBucketsAtRetirementReadingOf({
      projection: {
        transitionYear: null,
        retirementStartsThisYear: false,
        entries: [],
        unmatchedAccountNames: [],
        staleBasisAccountNames: [],
      },
      prices: null,
      notConfigured: null,
      hasSnapshot: true,
      people: [],
      notes: [],
    });
    expect(reading.verdict.kind).toBe("noTransition");
    const envelope = (await shapedBy(tool, reading)) as Envelope;
    expect(envelope.pageSays?.text).toBe(reading.sentence);
    expect(envelope.figures).toEqual([]);
    expect(envelope.missing).toEqual([]);
  });

  it("says why it isn't set up, never that there is no year ahead", () => {
    const sentence = (notConfigured: "no_growth_choice" | null) =>
      taxBucketsAtRetirementReadingOf({
        projection: null,
        prices: null,
        notConfigured,
        hasSnapshot: true,
        people: [],
        notes: [],
      }).sentence;
    expect(sentence("no_growth_choice")).toBe(
      PROJECTION_NOT_CONFIGURED_MESSAGE.no_growth_choice,
    );
    expect(sentence(null)).toBe("No retirement data available.");
  });

  it("with a plan but no snapshot, names the snapshot and sends no figures", async () => {
    const reading = taxBucketsAtRetirementReadingOf({
      projection: {
        transitionYear: 2040,
        retirementStartsThisYear: false,
        entries: [],
        unmatchedAccountNames: [],
        staleBasisAccountNames: [],
      },
      prices: null,
      notConfigured: null,
      hasSnapshot: false,
      people: [],
      notes: [],
    });
    expect(reading.verdict.kind).toBe("noSnapshot");
    const envelope = (await shapedBy(tool, reading)) as Envelope;
    expect(envelope.figures).toEqual([]);
    expect(envelope.missing).toMatchObject([
      { key: "snapshot", status: "notEntered" },
    ]);
  });

  it("names the Projection as not set up when it has no run", async () => {
    const { caller, cleanup } = await createTestCaller();
    try {
      const reading =
        await caller.projection.readings.getTaxBucketsAtRetirement();
      expect(reading.verdict.kind).toBe("notSetUp");
      const envelope = (await shapedBy(tool, reading)) as Envelope;
      expect(envelope.figures).toEqual([]);
      expect(envelope.missing).toMatchObject([
        { key: "projection", status: "notSetUp" },
      ]);
    } finally {
      await cleanup();
    }
  });
});
