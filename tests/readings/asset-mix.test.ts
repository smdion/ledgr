/**
 * The asset mix reading is what Benchmarks' "Your mix vs your target" card shows (the card words
 * the overview's `mix`), and the asset_mix tool carries its lead, verdict and sentence, with the
 * page's shares, targets and drift as they stand.
 */
import "../routers/setup-mocks";
import { describe, it, expect, afterEach } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { SK_CURRENT_GLIDE_PATH } from "@/lib/constants/settings-keys";
import { eq } from "drizzle-orm";
import { chatTools } from "@/server/tools";
import { assetMix } from "@/server/tools/asset-mix-tool";
import {
  createViewerSessionWithPermissions,
  viewerSession,
} from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import { investor } from "../server/tools/chat-eval/households";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { contractBreaks, shapedBy } from "./contract";

const session = createViewerSessionWithPermissions(["portfolio"]);
let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

async function investorPages() {
  const opened = await createTestCaller(session);
  cleanups.push(opened.cleanup);
  await investor(opened.db);
  return opened;
}

describe("asset_mix meets the reading contract", () => {
  it("serves the reading the page shows, off target, with the rebalance step", async () => {
    const { caller } = await investorPages();
    const reading = await caller.projection.readings.getAssetMix();
    const page = await caller.investments.getHoldingsOverview();
    expect(reading).toEqual(page.mix);
    expect(reading).toMatchObject({
      leads: "current",
      verdict: { kind: "outsideBands" },
      totals: { known: 100_000, unknown: 0, knownShare: 1 },
      suggestion: expect.stringMatching(/sell Example Stocks; buy .*Bonds/),
    });
    const stocks = reading.lines.find(
      (l) => l.kind === "category" && l.bucket === "us_equity",
    );
    expect(stocks).toMatchObject({ share: 0.9, targetPct: 0.6 });
    expect(stocks?.drift).toBeCloseTo(0.3, 10);

    const shaped = await shapedBy(assetMix, reading);
    expect(contractBreaks(reading, shaped)).toEqual([]);
    expect(unexplainedFigures(shaped)).toEqual([]);
    expect(shaped).toMatchObject({
      suggestion: reading.suggestion,
      target: { source: { value: "current" } },
      accounts: { counted: { rows: [{ total: 100_000 }] } },
    });
  });

  it("with no target anywhere, says so rather than a drift", async () => {
    const { caller, db } = await investorPages();
    db.delete(schema.appSettings)
      .where(eq(schema.appSettings.key, SK_CURRENT_GLIDE_PATH))
      .run();
    db.delete(schema.glidePathAllocations).run();
    const reading = await caller.projection.readings.getAssetMix();
    expect(reading).toMatchObject({
      leads: "none",
      verdict: { kind: "noTarget" },
      sentence: "No target allocation set",
      suggestion: null,
    });
    expect(reading.lines.every((l) => l.drift === null)).toBe(true);
    const shaped = await shapedBy(assetMix, reading);
    expect(contractBreaks(reading, shaped)).toEqual([]);
  });

  it("is refused to a viewer who can't see Benchmarks", async () => {
    const { rawDb, cleanup } = await createTestCaller(viewerSession);
    cleanups.push(cleanup);
    const [outcome] = await chatTools.run(
      { db: rawDb, session: viewerSession, demoSchema: null },
      [{ name: "asset_mix", input: {} }],
    );
    expect(outcome).toMatchObject({ ok: false });
  });
});
