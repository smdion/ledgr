/** The chat names only pages the sidebar has: its page list is the
 *  sidebar's labels, Help included. */
import { describe, it, expect } from "vitest";
import { navStructure } from "@/components/layout/sidebar";
import { LEDGR_PAGES } from "@/server/tools/chat-prompt";

describe("the chat's page list", () => {
  it("is the sidebar's pages and Help", () => {
    const labels = navStructure.flatMap((entry) =>
      "items" in entry ? entry.items.map((i) => i.label) : [entry.label],
    );
    expect([...LEDGR_PAGES]).toEqual([...labels, "Help"]);
  });
});
