/**
 * The asset mix reading is what Benchmarks' "Your Mix vs Your Target" card shows (the card words
 * the overview's `mix`), and the asset_mix envelope carries its verdict, sentence and rows, with
 * the page's shares, targets and drift as they stand. A typed asset class name never goes out
 * inside Ledgr's own words.
 */
import "../routers/setup-mocks";
import { describe, it, expect, afterEach } from "vitest";
import * as schema from "@/lib/db/schema-sqlite";
import { REBALANCE_BANDS } from "@/lib/config/milestones";
import { chatTools } from "@/server/tools";
import { readingTool } from "@/server/tools/reading-tools";
import type { Envelope } from "@/server/readings/envelope";
import {
  createViewerSessionWithPermissions,
  viewerSession,
} from "../routers/setup";
import { createTestCaller } from "../routers/setup-app";
import { investor } from "../fixtures/reading-households";
import { unexplainedFigures } from "../server/tools/figure-meanings";
import { shapedBy } from "./contract";

const assetMix = readingTool("assetMix");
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
      leads: "glidePath",
      target: {
        glidePath: { key: "custom", label: "Custom", mixIssue: "none" },
      },
      verdict: { kind: "outsideBands" },
      totals: { known: 100_000, unknown: 0, knownShare: 1 },
      suggestion: expect.stringMatching(/sell Example Stocks; buy .*Bonds/),
    });
    const envelope = (await shapedBy(assetMix, reading)) as Envelope;
    expect(envelope.topic).toBe("assetMix");
    // The class names are typed text: only the notes carry them, never Ledgr's own words.
    const ledgrWords = JSON.stringify([
      envelope.pageSays,
      envelope.answers,
      envelope.leavesOut,
      envelope.missing,
    ]);
    expect(ledgrWords).not.toContain("Example Stocks");
    expect(envelope.pageSays?.text).toMatch(/asset class \d/);
    expect(envelope.answers[0]?.verdict).toMatch(
      /sell asset class \d; buy .*asset class \d/,
    );
    expect(envelope.notes.map((n) => n.untrusted)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^asset class \d is named: Example Stocks$/),
      ]),
    );
    const display = (key: string) =>
      envelope.figures.filter((f) => f.key === key).map((f) => f.display);
    expect(display("assetMix.rowShare")).toContain("90.0%");
    expect(display("assetMix.rowTarget")).toContain("60%");
    expect(display("assetMix.rowDrift")).toContain("+30.0 pts");
    // The page's sentence cites its count, classes and gaps: it writes no number of its own,
    // and says the gap in the unit the rows use.
    const says = envelope.pageSays!;
    expect(says.figures.length).toBeGreaterThan(0);
    expect(says.template.replace(/\{[^}]+\}/g, "")).not.toMatch(/\d/);
    expect(says.text).toMatch(/\b30\.0 pts over target/);
    expect(display("assetMix.outsideGap")).toContain("30.0 pts");
    const answered = envelope.answers.flatMap((a) => a.figures);
    expect(says.figures.every((id) => answered.includes(id))).toBe(true);
    expect(unexplainedFigures(envelope)).toEqual([]);
  });

  it("writes the rebalancing band from REBALANCE_BANDS", async () => {
    const { caller } = await investorPages();
    const envelope = (await shapedBy(
      assetMix,
      await caller.projection.readings.getAssetMix(),
    )) as Envelope;
    const outside = envelope.figures.find(
      (f) => f.key === "assetMix.rowOutside",
    );
    expect(outside?.means).toContain(
      `${Math.round(REBALANCE_BANDS.absolute * 100)} points`,
    );
    expect(outside?.means).toContain(
      `${Math.round(REBALANCE_BANDS.relative * 100)}%`,
    );
  });

  it("with a profile glide path that can't be used, says the target is missing rather than a drift", async () => {
    const { caller, db } = await investorPages();
    db.delete(schema.retirementProfileGlidePaths).run();
    const reading = await caller.projection.readings.getAssetMix();
    expect(reading).toMatchObject({
      leads: "none",
      verdict: { kind: "noTarget" },
      target: { glidePath: { key: "custom", mixIssue: "no_rows" } },
    });
    const envelope = (await shapedBy(assetMix, reading)) as Envelope;
    expect(envelope.pageSays?.text).toBe("No target allocation set");
    expect(envelope.missing).toMatchObject([
      {
        key: "targetMix",
        status: "notSetUp",
        enterOn: { page: "Profiles", card: "Growth choice" },
      },
    ]);
    expect(envelope.figures.some((f) => f.key === "assetMix.rowDrift")).toBe(
      false,
    );
  });

  it("names the profile and a stored pick it can't read, in the notes only", async () => {
    const { caller, db } = await investorPages();
    const profile = db.select().from(schema.retirementProfiles).get()!;
    db.update(schema.retirementProfiles)
      .set({ growthChoice: "a-newer-path" as "default" })
      .run();
    const reading = await caller.projection.readings.getAssetMix();
    expect(reading.target.glidePath).toMatchObject({
      key: null,
      profile: { id: profile.id, name: profile.name },
      pickNote: expect.stringContaining(
        '"a-newer-path" is not one this version knows',
      ),
    });
    const envelope = (await shapedBy(assetMix, reading)) as Envelope;
    expect(envelope.notes.map((n) => n.untrusted)).toEqual(
      expect.arrayContaining([
        `The glide path is from the Retirement Profile named: ${profile.name}`,
        reading.target.glidePath.pickNote,
      ]),
    );
    const ledgrWords = JSON.stringify([
      envelope.pageSays,
      envelope.answers,
      envelope.missing,
    ]);
    expect(ledgrWords).not.toContain(profile.name);
  });

  it("with no primary person, says the age is missing and where to mark one", async () => {
    const { caller, db } = await investorPages();
    db.update(schema.people).set({ isPrimaryUser: false }).run();
    const reading = await caller.projection.readings.getAssetMix();
    expect(reading).toMatchObject({
      verdict: { kind: "noTarget" },
      target: { age: null },
    });
    const envelope = (await shapedBy(assetMix, reading)) as Envelope;
    expect(envelope.missing).toMatchObject([
      {
        key: "primaryPerson",
        status: "notEntered",
        enterOn: { page: "Settings", card: "General", field: "People" },
      },
    ]);
  });

  it("is refused to a viewer who can't see Benchmarks", async () => {
    const { rawDb, cleanup } = await createTestCaller(viewerSession);
    cleanups.push(cleanup);
    const [outcome] = await chatTools.run(
      { db: rawDb, session: viewerSession, source: { kind: "household" } },
      [{ name: "page", input: { topic: "asset_mix" } }],
    );
    expect(outcome).toMatchObject({ ok: false });
  });
});
