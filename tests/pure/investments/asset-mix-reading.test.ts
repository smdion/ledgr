/** The asset mix reading: Benchmarks' rows, their shares, drift and band, and the verdict. */
import { describe, it, expect } from "vitest";
import {
  assetMixReadingOf,
  type AssetMixOverview,
} from "@/lib/pure/investments/asset-mix-reading";

/** Stocks (US) and Bonds (US + intl bonds) at 60/40, holding `values`, $`unknown` mix unknown. */
function overview(
  values: { us: number; usBond: number; intlBond: number; other?: number },
  unknown = 0,
): AssetMixOverview {
  const known =
    values.us + values.usBond + values.intlBond + (values.other ?? 0);
  return {
    age: 40,
    targetGlidePath: {
      key: "default",
      label: "Moderate",
      mixIssue: "none",
      source: null,
      profile: { id: 1, name: "Example Profile" },
      pickNote: null,
    },
    allocation: {
      total: known + unknown,
      unknown,
      rows: [
        {
          assetClassId: 1,
          name: "Stocks",
          buckets: ["us_equity"],
          value: values.us,
          targetPct: 0.6,
        },
        {
          assetClassId: 2,
          name: "Bonds",
          buckets: ["us_bond", "intl_bond"],
          value: values.usBond + values.intlBond,
          targetPct: 0.4,
        },
      ],
      unmapped: values.other ? [{ bucket: "other", value: values.other }] : [],
      categories: [
        { bucket: "us_equity", value: values.us, assetClassId: 1 },
        { bucket: "us_bond", value: values.usBond, assetClassId: 2 },
        { bucket: "intl_bond", value: values.intlBond, assetClassId: 2 },
        { bucket: "cash", value: 0, assetClassId: null },
      ],
    },
    unlinkedAccounts: [],
    unvalued: [],
    cost: { expenseRatio: null, coveredShare: 0 },
    accounts: [
      {
        label: "Example IRA",
        total: known + unknown,
        accountType: "ira",
        holdings: [
          {
            securityId: 1,
            name: "A",
            symbol: null,
            value: 1,
            valuedOn: "2026-10-09",
            facts: { expenseRatio: null, composition: null },
          },
          {
            securityId: 2,
            name: "B",
            symbol: null,
            value: 1,
            valuedOn: "2026-10-02",
            facts: { expenseRatio: null, composition: null },
          },
        ],
      },
    ],
  };
}

describe("assetMixReadingOf", () => {
  it("rows each category, a shared class after its last one, with drift and band", () => {
    const r = assetMixReadingOf(overview({ us: 70, usBond: 20, intlBond: 10 }));
    expect(
      r.lines.map((l) => (l.kind === "class" ? l.className : l.bucket)),
    ).toEqual(["us_equity", "us_bond", "intl_bond", "Bonds", "cash"]);
    const [stocks, usBond, , bonds, cash] = r.lines;
    expect(stocks).toMatchObject({
      share: 0.7,
      targetPct: 0.6,
      outsideBand: true,
      targetNote: null,
    });
    expect(stocks!.drift).toBeCloseTo(0.1, 10);
    // A category its class shares carries no target; the class's row does.
    expect(usBond).toMatchObject({
      targetPct: null,
      drift: null,
      targetNote: "shared",
    });
    expect(bonds).toMatchObject({
      kind: "class",
      share: 0.3,
      targetPct: 0.4,
      outsideBand: true,
    });
    expect(cash).toMatchObject({
      targetNote: "none",
      targetPct: null,
      outsideBand: false,
    });
    expect(r).toMatchObject({
      leads: "glidePath",
      verdict: { kind: "outsideBands" },
      sentence: expect.stringContaining("outside the rebalancing band"),
      suggestion: expect.stringContaining("sell Stocks"),
      valuedBetween: { from: "2026-10-02", to: "2026-10-09" },
      accounts: { counted: [{ label: "Example IRA", total: 100 }] },
    });
    expect(r.moveTotal).toBeCloseTo(10, 10);
  });

  it("shares are of the known mix, and money in no class is summed", () => {
    const r = assetMixReadingOf(
      overview({ us: 57, usBond: 38, intlBond: 0, other: 5 }, 100),
    );
    expect(r.totals).toEqual({
      total: 200,
      known: 100,
      unknown: 100,
      knownShare: 0.5,
      inNoAssetClass: 5,
    });
    expect(r.lines[0]).toMatchObject({ share: 0.57, outsideBand: false });
    // Half the money's mix is unknown: too little to judge.
    expect(r.verdict.kind).toBe("notEnoughKnown");
  });

  it("within every band, nothing to move", () => {
    const r = assetMixReadingOf(overview({ us: 61, usBond: 39, intlBond: 0 }));
    expect(r).toMatchObject({
      verdict: { kind: "withinBands" },
      suggestion: null,
      moveTotal: null,
    });
  });

  it("nothing held, or no target, is said as such", () => {
    expect(
      assetMixReadingOf(overview({ us: 0, usBond: 0, intlBond: 0 })).verdict
        .kind,
    ).toBe("noHoldings");
    const o = overview({ us: 60, usBond: 40, intlBond: 0 });
    for (const row of o.allocation.rows) row.targetPct = null;
    expect(assetMixReadingOf(o)).toMatchObject({
      leads: "none",
      verdict: { kind: "noTarget" },
    });
  });

  it("words the sentence, step and note with no typed class name, and lists every class", () => {
    // Class names that match the sentence's own words, digits and a class no category reaches.
    const o = overview({ us: 90, usBond: 10, intlBond: 0 });
    o.allocation.rows[0]!.name = "over";
    o.allocation.rows[1]!.name = "1";
    o.allocation.rows.push({
      assetClassId: 3,
      name: "Cash",
      buckets: [],
      value: 0,
      targetPct: 0.1,
    });
    const r = assetMixReadingOf(o);
    expect(r.verdict.kind).toBe("outsideBands");
    const said = JSON.stringify(r.unnamed);
    expect(said).toContain("asset class 1");
    expect(said).toContain("asset class 3");
    expect(said).not.toContain("Cash");
    expect(r.classes.map((c) => [c.number, c.name, c.outsideBand])).toEqual([
      [1, "over", true],
      [2, "1", true],
      [3, "Cash", true],
    ]);
  });
});
