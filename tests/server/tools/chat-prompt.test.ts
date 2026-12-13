/** The chat's directions: spending at a merchant goes to its tool, and no page is offered as
 *  a merchant search it doesn't have (Expenses has category totals, Raw Data the database). */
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

  it("say what Expenses shows, and never send anyone to Raw Data for spending", () => {
    expect(INSTRUCTIONS).toMatch(/Expenses page shows [^.]*by category\./);
    expect(INSTRUCTIONS).toMatch(
      /Raw Data is [^:]*: never send anyone there to look up spending/,
    );
  });
});
