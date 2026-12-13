/** The chat's directions: spending at a merchant goes to its tool, and the only page offered
 *  for a merchant search is Expenses, which has one (Raw Data is the database). */
import "../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { INSTRUCTIONS } from "@/server/tools/chat-prompt";
import { chatTools } from "@/server/tools";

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
});
