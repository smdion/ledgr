/**
 * The chat panel's intro names what the chat answers by topic (display-labels/chat.ts). Each
 * topic lists the tools that answer it, held here to the chat's tool registry both ways.
 */
import "../../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import { chatTools } from "@/server/tools";
import { CHAT_TOPICS } from "@/lib/config/display-labels/chat";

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
