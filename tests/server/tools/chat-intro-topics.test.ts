/**
 * The chat panel's intro names what the chat answers by topic (display-labels/chat.ts), and
 * Help's "Is the chat secure?" lists what each lookup sends (display-labels/chat-lookups.ts).
 * Each names the chat's lookups, held here both ways to the `page` tool's topics and the other
 * tools.
 */
import "../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { chatTools } from "@/server/tools";
import { pageInput, pageTool } from "@/server/tools/page";
import docs from "@/server/tools/generated/chat-docs.json";
import { CHAT_TOPICS } from "@/lib/config/display-labels/chat";
import { CHAT_LOOKUPS_SEND } from "@/lib/config/display-labels/chat-lookups";

const listed = CHAT_TOPICS.flatMap((topic) => [...topic.tools]);
const registered = [
  ...pageInput.shape.topic.options,
  ...chatTools.definitions
    .map((tool) => tool.name)
    .filter((name) => name !== pageTool.name),
];

describe("the chat intro's topics", () => {
  it("cover every lookup the chat has, each once, and no other", () => {
    expect([...listed].sort()).toEqual([...registered].sort());
  });
});

describe("Is the chat secure?", () => {
  it("says what every lookup the chat has sends, and names no other", () => {
    const sending = new Set(CHAT_LOOKUPS_SEND.flatMap((l) => [...l.tools]));
    expect([...sending].sort()).toEqual([...registered].sort());
  });

  it("gives the chat each lookup's line", () => {
    const page = docs.security.flatMap((part) => part.text);
    expect(page).toEqual(
      expect.arrayContaining(
        CHAT_LOOKUPS_SEND.map(({ lookup, sends }) => `- ${lookup}: ${sends}`),
      ),
    );
  });
});
