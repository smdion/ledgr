/** The chat's directions: spending at a merchant goes to its tool, and the only page offered
 *  for a merchant search is Expenses, which has one (Raw Data is the database). The page list
 *  and the registry's tool descriptions. */
import "../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { INSTRUCTIONS, pageList } from "@/server/tools/chat-prompt";
import { chatTools } from "@/server/tools";
import { PAGE_CONTENTS } from "@/lib/config/page-contents";
import { READINGS } from "@/server/readings/registry";
import { readingTool } from "@/server/tools/reading-tools";

describe("the chat's directions", () => {
  it("send spending at a merchant to a registered tool", () => {
    expect(INSTRUCTIONS).toContain("call merchant_spending");
    expect(chatTools.definitions.map((d) => d.name)).toContain(
      "merchant_spending",
    );
  });

  it("ask for a view when one is asked for, grounded in Ledgr's figures", () => {
    expect(INSTRUCTIONS).not.toMatch(/Don't add your own judgment/);
    expect(INSTRUCTIONS).toMatch(/Never refuse to give a view\./);
    expect(INSTRUCTIONS).toMatch(/on-track verdict says nothing about them/);
  });

  it("check what two figures assume before calling an earlier answer wrong", () => {
    expect(INSTRUCTIONS).toMatch(
      /Before you say an earlier answer was wrong, check whether the two figures assume different things/,
    );
  });

  it("write amounts one way, and add nothing the question didn't ask for", () => {
    expect(INSTRUCTIONS).toMatch(/the same way in every answer/);
    expect(INSTRUCTIONS).toMatch(
      /Add no figure or caveat the question didn't ask for/,
    );
  });

  it("say what Expenses shows, and never send anyone to Raw Data for spending", () => {
    expect(INSTRUCTIONS).toMatch(/Expenses page shows [^.]*by category\./);
    expect(INSTRUCTIONS).toContain(
      "Expenses page has the same merchant search",
    );
    expect(INSTRUCTIONS).toMatch(
      /Raw Data is [^:]*: never send anyone there to look up spending/,
    );
  });

  it("leave Raw Data out of the page list the chat names, and Help keeps it", () => {
    expect(pageList([]).split("\n")[0]).not.toContain("Raw Data");
    expect(PAGE_CONTENTS.map(({ page }) => page)).toContain("Raw Data");
  });

  it("list what the chat can't read under each page that shows it, the report last", () => {
    const list = pageList([
      { page: "printed report", headline: "Year table" },
      { page: "Liabilities", alsoOn: ["House"], headline: "Payoff figures" },
      { page: "House", headline: "Property Taxes" },
    ]);
    expect(list.split("\n").slice(2)).toEqual([
      "- House: Payoff figures; Property Taxes",
      "- Liabilities: Payoff figures",
      "- printed report: Year table",
    ]);
    expect(list).toMatch(/^Ledgr's pages: Dashboard, Paycheck,/);
    expect(INSTRUCTIONS).toContain("- Retirement: Lifetime Income Stability");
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
});
