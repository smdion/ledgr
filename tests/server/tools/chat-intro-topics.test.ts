/**
 * The chat panel's intro names what the chat answers by topic (display-labels/chat.ts), and
 * Help's "Is the chat secure?" lists what each lookup sends (display-labels/chat-lookups.ts).
 * Each names the chat's tools, held here to the chat's tool registry both ways.
 */
import "../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { chatTools } from "@/server/tools";
import docs from "@/server/tools/generated/chat-docs.json";
import { CHAT_TOPICS } from "@/lib/config/display-labels/chat";
import { CHAT_LOOKUPS_SEND } from "@/lib/config/display-labels/chat-lookups";

const listed = CHAT_TOPICS.flatMap((topic) => [...topic.tools]);
const registered = chatTools.definitions.map((tool) => tool.name);

describe("the chat intro's topics", () => {
  it("name only tools the chat has", () => {
    expect(registered).toEqual(expect.arrayContaining(listed));
  });

  it("cover every tool the chat has, each once", () => {
    expect([...listed].sort()).toEqual([...registered].sort());
  });
});

describe("Is the chat secure?", () => {
  it("says what every tool the chat has sends, and names no other tool", () => {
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
