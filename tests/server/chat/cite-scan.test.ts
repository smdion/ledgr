/** The answer check's reading of plain text (src/server/chat/cite-scan.ts): Markdown
 *  stripped, numbers found, and where streamed text is safe to judge. */
import { describe, it, expect } from "vitest";
import {
  isListMarker,
  numberTokens,
  sameNumber,
  streamCut,
  stripMarkdown,
} from "@/server/chat/cite-scan";

const texts = (text: string) => numberTokens(text).map((t) => t.text);

describe("numberTokens", () => {
  it("finds amounts, percents, years and scale words, each whole", () => {
    expect(
      texts("$1,240,000, then $1.2 million, 18%, 2033 and 5 percent."),
    ).toEqual(["$1,240,000", "$1.2 million", "18%", "2033", "5 percent"]);
    expect(numberTokens("$1.2 million")[0]).toMatchObject({
      value: 1_200_000,
      percent: false,
    });
  });

  it("finds number words above three, and any with a scale or percent", () => {
    expect(
      texts("one, two or three; four; five thousand; ten percent"),
    ).toEqual(["four", "five thousand", "ten percent"]);
    expect(texts("someone often pays tenants")).toEqual([]);
  });

  it("reads account-type names and the tax terms as words, not numbers", () => {
    expect(texts("Your 401(k), 401k, 403(b), 403B and a W-2.")).toEqual([]);
    expect(texts("The W-4 and the rule at 59½, before 59½.")).toEqual([]);
    expect(texts("A 457(b) and a 529 plan")).toEqual(["457", "529"]);
  });

  it("reads the Simulation range's percentile row names as words, not numbers", () => {
    expect(
      texts("The 95th, 75th, 25th and 5th percentile rows, then 95th again."),
    ).toEqual([]);
    expect(texts("A 95% chance, and 15 or 105 of them")).toEqual([
      "95%",
      "15",
      "105",
    ]);
  });

  it("reads the Simulation's band names as words, and only those names", () => {
    expect(
      texts("Middle 50% of runs, middle 80% of runs and Middle 90% of runs."),
    ).toEqual([]);
    expect(texts("The middle 60% of runs, and 50% of runs alone")).toEqual([
      "60%",
      "50%",
    ]);
  });

  it("reads k and m as a scale only when attached", () => {
    expect(texts("$5k, $2m, 10 m away")).toEqual(["$5k", "$2m", "10"]);
  });
});

describe("sameNumber", () => {
  it("compares digits by value and percent, words by phrase", () => {
    const [a, b, c] = numberTokens("$5,000 and 5000 and 5000%");
    expect(a && b && sameNumber(a, b)).toBe(true);
    expect(a && c && sameNumber(a, c)).toBe(false);
    const [w, v] = numberTokens("five thousand, Five-Thousand");
    expect(w && v && sameNumber(w, v)).toBe(true);
  });
});

describe("isListMarker", () => {
  it("is a small number opening its line before . or )", () => {
    const text = "Steps:\n1. Save\n  2) Spend\nThen 3. more";
    const markers = numberTokens(text).map((t) => isListMarker(text, t));
    expect(markers).toEqual([true, true, false]);
  });
});

describe("stripMarkdown", () => {
  it("drops bold, headings and table rules, and joins table cells", () => {
    expect(
      stripMarkdown(
        "# Title\n**Yes** and __no__\n| a | b |\n|---|---|\n| c | d |",
        true,
      ),
    ).toBe("Title\nYes and no\na, b\nc, d");
    expect(stripMarkdown("a | b\n---|---\nc", true)).toBe("a | b\nc");
  });

  it("holds back a last line that may become a heading or row, and a trailing star", () => {
    expect(stripMarkdown("Done.\n# Tit", false)).toBe("Done.\n");
    expect(stripMarkdown("Done.\n| a", false)).toBe("Done.\n");
    expect(stripMarkdown("Done.\n  ", false)).toBe("Done.\n");
    expect(stripMarkdown("Yes **bo", false)).toBe("Yes bo");
    expect(stripMarkdown("Yes *", false)).toBe("Yes ");
  });
});

describe("streamCut", () => {
  it("cuts before the last, unfinished word", () => {
    expect(streamCut("Stop in the Simu")).toBe("Stop in the ".length);
  });

  it("also cuts before digits and number words just before it", () => {
    expect(streamCut("You have $1.2 mil")).toBe("You have ".length);
    expect(streamCut("about five thousand ")).toBe("about ".length);
    expect(streamCut("in {f3}. Then")).toBe("in ".length);
  });

  it("keeps everything when the text ends after a plain word", () => {
    expect(streamCut("Stop now ")).toBe("Stop now ".length);
  });
});
