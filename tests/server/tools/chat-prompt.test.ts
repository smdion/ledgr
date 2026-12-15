/** The chat's directions: spending at a merchant goes to its tool, and the only page offered
 *  for a merchant search is Expenses, which has one (Raw Data is never named). The page list
 *  and the registry's tool descriptions. */
import "../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { PAGE_LIST, pageList } from "@/server/tools/chat-prompt";
import { chatTools } from "@/server/tools";
import { PAGE_CONTENTS } from "@/lib/config/page-contents";
import { READINGS } from "@/server/readings/registry";
import { readingTool } from "@/server/tools/reading-tools";

describe("the chat's directions", () => {
  it("send spending at a merchant to a registered tool", () => {
    expect(chatTools.definitions.map((d) => d.name)).toContain(
      "merchant_spending",
    );
  });

  it("say what each page shows: Expenses has the merchant search", () => {
    expect(PAGE_LIST).toMatch(/^- Expenses: [^\n]*merchant/m);
  });

  it("leave Raw Data out of the page list the chat names, and Help keeps it", () => {
    expect(pageList([])).not.toContain("Raw Data");
    expect(PAGE_CONTENTS.map(({ page }) => page)).toContain("Raw Data");
  });

  it("list what the chat can't read under each page that shows it, the report last", () => {
    const list = pageList([
      { page: "printed report", headline: "Year table" },
      { page: "Liabilities", alsoOn: ["House"], headline: "Payoff figures" },
      { page: "House", headline: "Property Taxes" },
    ]);
    expect(list.split("\n").slice(-3)).toEqual([
      "- House: Payoff figures; Property Taxes",
      "- Liabilities: Payoff figures",
      "- printed report: Year table",
    ]);
    expect(list).toMatch(/^Ledgr's pages:\n- Dashboard: /);
    expect(PAGE_LIST).toContain("- Retirement: Lifetime Income Stability");
  });
});

describe("the readings registry's tools", () => {
  const names = new Set(chatTools.definitions.map((d) => d.name));

  it("name only registered tools in when to call them and when not", () => {
    for (const { tool } of READINGS)
      for (const named of `${tool.answers} ${tool.notFor}`.match(
        /\b[a-z]+(?:_[a-z]+)+\b/g,
      ) ?? [])
        expect(names, `${tool.name} names ${named}`).toContain(named);
  });

  it("say which page and card shows each", () => {
    for (const { key, shownOn } of READINGS)
      expect(readingTool(key).description).toContain(
        `The ${shownOn.page} page's ${shownOn.card} card shows it.`,
      );
  });

  it("say a plan year's cite writes every person's age that year", () => {
    for (const { key } of READINGS)
      expect(readingTool(key).description).toContain(
        "A plan year's cite also writes every person's age that year (`ages`).",
      );
  });
});
