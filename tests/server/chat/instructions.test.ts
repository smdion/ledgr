/** The chat's standing instructions (src/server/chat/instructions.ts): fixed text that
 *  names no figure and stays short. */
import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";
import { CHAT_INSTRUCTIONS } from "@/server/chat/instructions";

describe("CHAT_INSTRUCTIONS", () => {
  it("changes only on purpose: update this hash with the text", () => {
    const hash = createHash("sha256").update(CHAT_INSTRUCTIONS).digest("hex");
    expect(hash).toBe(
      "d6f8f0085047c0cff99c6300c69eb8b9af9cb180320476eb151eb7f5efd73183",
    );
  });

  it("numbers its sixteen rules in order", () => {
    const numbers = [...CHAT_INSTRUCTIONS.matchAll(/^(\d+)\. /gm)].map((m) =>
      Number(m[1]),
    );
    expect(numbers).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
  });

  it("writes no digit but the rule numbers, the example id and the length guide", () => {
    const rest = CHAT_INSTRUCTIONS.replace(/^\d+\. /gm, "")
      .replaceAll("{f3}", "")
      .replace(/\bf3\b/, "")
      .replace("About 120 words", "")
      .replace("about 400 when", "");
    expect(rest).not.toMatch(/\d/);
  });

  it("stays under 450 words", () => {
    expect(CHAT_INSTRUCTIONS.split(/\s+/).filter(Boolean).length).toBeLessThan(
      450,
    );
  });
});
