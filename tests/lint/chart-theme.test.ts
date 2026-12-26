/**
 * Every Recharts chart reads its colours from chartTheme(dark)
 * (lib/utils/chart-theme.ts), so a chart looks right in both modes.
 * NOT_YET lists the charts that don't yet; the list only shrinks.
 */
import { describe, expect, it } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";

const ROOT = path.resolve(__dirname, "../..");

const NOT_YET = new Set([
  "src/components/charts/chart-frame.tsx",
  "src/components/charts/location-pie.tsx",
  "src/components/investments/comparison-section.tsx",
  "src/components/investments/glide-path-chart.tsx",
  "src/components/retirement-projection/retirement-year-line.tsx",
  "src/components/retirement-projection/withdrawal-comparison-chart.tsx",
  "src/components/savings/fund-mini-chart.tsx",
  "src/components/upkeep/cost-trend-chart.tsx",
]);

function* sourceFiles(dir: string): Generator<string> {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* sourceFiles(full);
    else if (/\.tsx?$/.test(e.name)) yield full;
  }
}

const isChart = (text: string) => /from "recharts"/.test(text);

const charts = [...sourceFiles(path.join(ROOT, "src"))]
  .map((f) => ({
    file: path.relative(ROOT, f),
    text: fs.readFileSync(f, "utf8"),
  }))
  .filter(({ text }) => isChart(text));

const readsTheme = (text: string) =>
  /from "@\/lib\/utils\/chart-theme"/.test(text);

/** A Recharts chart that doesn't read chartTheme. */
const unthemedChart = (text: string) => isChart(text) && !readsTheme(text);

describe("charts read chartTheme", () => {
  it("every Recharts chart reads chartTheme, or is on the NOT_YET list", () => {
    const missing = charts
      .filter((c) => unthemedChart(c.text) && !NOT_YET.has(c.file))
      .map((c) => c.file);
    expect(missing, "read chartTheme(dark) for the chart's colours").toEqual(
      [],
    );
  });

  it("the NOT_YET list only shrinks: drop a chart that reads chartTheme or is gone", () => {
    const stale = [...NOT_YET].filter((file) => {
      const chart = charts.find((c) => c.file === file);
      return !chart || readsTheme(chart.text);
    });
    expect(stale).toEqual([]);
  });

  it("the finder flags a planted chart with no chartTheme", () => {
    const chart = 'import { LineChart } from "recharts";\n';
    expect(unthemedChart(chart)).toBe(true);
    expect(
      unthemedChart(
        `${chart}import { chartTheme } from "@/lib/utils/chart-theme";\n`,
      ),
    ).toBe(false);
    expect(unthemedChart('import { Card } from "@/components/ui";\n')).toBe(
      false,
    );
  });
});
