/** check:readings' half on where readings are shown: registry cards, their markers, gap pages. */
import { describe, it, expect } from "vitest";
import {
  coverageProblems,
  markersIn,
  readMarkers,
  type Entry,
} from "../../scripts/reading-coverage";
import { PAGE_CONTENTS, REPORT_PAGE } from "@/lib/config/page-contents";
import { READINGS } from "@/server/readings/registry";
import readingGaps from "../../readings-gaps.json";

const pages = [
  { page: "Retirement", cards: ["Coast FIRE", "Investment Survival"] },
];
const coast: Entry = {
  key: "coastFire",
  shownOn: { page: "Retirement", card: "Coast FIRE" },
};
const marked = { file: "card.tsx", key: "coastFire", label: "Coast FIRE" };
const problems = (input: Partial<Parameters<typeof coverageProblems>[0]>) =>
  coverageProblems({
    entries: [coast],
    pages,
    markers: [marked],
    gaps: [],
    ...input,
  });

describe("markersIn", () => {
  it("reads reading and data-reading literals with the element's literal label or name", () => {
    const text = `const a = <FigureTile name="Coast FIRE" reading="coastFire" />;
      const b = <div data-reading="planVerdict" />;
      const c = <FigureTile name={name} reading={key} />;
      const d = <Card label="Nest Egg" reading="nestEgg" />;`;
    expect(markersIn("x.tsx", text)).toEqual([
      { file: "x.tsx", key: "coastFire", label: "Coast FIRE" },
      { file: "x.tsx", key: "planVerdict" },
      { file: "x.tsx", key: "nestEgg", label: "Nest Egg" },
    ]);
  });
});

describe("coverageProblems", () => {
  it("passes an entry on its listed card with its marker", () => {
    expect(problems({})).toEqual([]);
  });

  it("fails a card PAGE_CONTENTS doesn't list", () => {
    const entry = { ...coast, shownOn: { page: "Retirement", card: "Coast" } };
    expect(problems({ entries: [entry] }).join()).toMatch(
      /isn't a page and card in PAGE_CONTENTS/,
    );
  });

  it("fails a figure whose own card PAGE_CONTENTS doesn't list", () => {
    const shownOn = { page: "Retirement", card: "Nowhere" };
    const entry = { ...coast, figures: { stopYear: { shownOn }, other: {} } };
    expect(problems({ entries: [entry] })).toEqual([
      'coastFire.stopYear: "Retirement" › "Nowhere" isn\'t a page and card in PAGE_CONTENTS',
    ]);
  });

  it("passes a figure shown only in the printed report", () => {
    const shownOn = { page: REPORT_PAGE, card: "Executive Summary" };
    const entry = { ...coast, figures: { stopYear: { shownOn } } };
    expect(problems({ entries: [entry] })).toEqual([]);
  });

  it("fails an entry without a marker, and a marker naming no entry", () => {
    expect(problems({ markers: [] })).toEqual([
      'coastFire: no card carries reading="coastFire"; mark the Coast FIRE card',
    ]);
    expect(
      problems({ markers: [marked, { file: "y.tsx", key: "gone" }] }),
    ).toEqual(['y.tsx: reading="gone" names no registry entry']);
  });

  it("fails a marker on another card", () => {
    const wrong = { ...marked, label: "Investment Survival" };
    expect(problems({ markers: [wrong] }).join()).toMatch(
      /is on the "Investment Survival" card/,
    );
  });

  it("fails a gap on a page that doesn't exist, the printed report aside", () => {
    const gaps = [
      { topic: "a", page: "printed report" },
      { topic: "b", page: "Retirement", alsoOn: ["Mortgage"] },
    ];
    expect(problems({ gaps })).toEqual([
      'readings-gaps.json: "b" names "Mortgage", not a page',
    ]);
  });

  it("passes the real registry, pages, markers and gaps", () => {
    expect(
      coverageProblems({
        entries: READINGS,
        pages: PAGE_CONTENTS,
        markers: readMarkers(process.cwd()),
        gaps: readingGaps.gaps,
      }),
    ).toEqual([]);
  });
});
