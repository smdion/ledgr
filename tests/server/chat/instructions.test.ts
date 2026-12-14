/** The chat's standing instructions (src/server/chat/instructions.ts): fixed text that
 *  names no figure and stays short. */
import { createHash } from "node:crypto";
import { describe, it, expect } from "vitest";
import { CHAT_INSTRUCTIONS } from "@/server/chat/instructions";

describe("CHAT_INSTRUCTIONS", () => {
  it("changes only on purpose: update this hash with the text", () => {
    const hash = createHash("sha256").update(CHAT_INSTRUCTIONS).digest("hex");
    expect(hash).toBe(
      "568d2f94723c6b8c6327c877c91e332ad7c30d94a2e1bee8a27b96f6a0d15be0",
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
      .replace("(rule 1)", "")
      .replaceAll("{f3}", "")
      .replace(/\bf3\b/, "")
      .replace("About 120 words", "")
      .replace("about 400 when", "");
    expect(rest).not.toMatch(/\d/);
  });

  it("allows an estimate only inside a marked suggestion", () => {
    expect(CHAT_INSTRUCTIONS).toContain(
      "An estimate is allowed only inside a suggestion, marked [estimate: …] and citing the figures it starts from, such as [estimate: about half of {f3}].",
    );
    expect(CHAT_INSTRUCTIONS).toContain(
      "Any number of your own must be a marked estimate (rule 1).",
    );
    expect(CHAT_INSTRUCTIONS).not.toMatch(/Don't put numbers of your own/);
  });

  it("stays under 450 words", () => {
    expect(CHAT_INSTRUCTIONS.split(/\s+/).filter(Boolean).length).toBeLessThan(
      450,
    );
  });
});
