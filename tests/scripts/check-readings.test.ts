/**
 * `pnpm check:readings`: a reading with no chat tool fails unless listed, and
 * a listed gap a tool now serves fails too.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  contractTestOf,
  readingProblems,
  registeredToolQueries,
  topicOf,
} from "../../scripts/check-readings";

const reading = "projection.readings.getCoastFire";
const gap = { topic: "coastFire", page: "Retirement", headline: "Coast FIRE" };

const problems = (
  input: Partial<Parameters<typeof readingProblems>[0]> = {},
): string[] =>
  readingProblems({
    procedures: [reading, "budget.computeActiveSummary"],
    toolQueries: [],
    gaps: [],
    otherQueries: [],
    readTest: () => 'import { contractBreaks } from "./contract";',
    ...input,
  });

describe("topicOf", () => {
  it("names a reading's topic and nothing else's", () => {
    expect(topicOf(reading)).toBe("coastFire");
    // A name outside the verb rule is still a reading, never skipped.
    expect(topicOf("projection.readings.planVerdict")).toBe("planVerdict");
    expect(topicOf("projection.computeCoastFire")).toBeUndefined();
    expect(topicOf("utilityBills.listReadings")).toBeUndefined();
    expect(contractTestOf("coastFire")).toBe(
      "tests/readings/coast-fire.test.ts",
    );
  });
});

describe("readingProblems", () => {
  it("fails a reading with no chat tool and no listed gap", () => {
    expect(problems()).toEqual([
      expect.stringContaining("no chat tool calls this reading"),
    ]);
    expect(problems({ gaps: [gap] })).toEqual([]);
  });

  it("fails a gap a tool now serves, and one listed twice", () => {
    expect(problems({ gaps: [gap], toolQueries: [reading] })).toEqual([
      expect.stringContaining("delete its entry"),
    ]);
    expect(problems({ gaps: [gap, gap] })).toEqual([
      expect.stringContaining("listed twice"),
    ]);
  });

  it("fails a served reading with no contract test, or one without the harness", () => {
    for (const readTest of [() => null, () => "it('passes')"])
      expect(problems({ toolQueries: [reading], readTest })).toEqual([
        expect.stringContaining("tests/readings/coast-fire.test.ts"),
      ]);
  });

  it("holds a tool to a reading or the shrinking list; a tool with no query passes", () => {
    const other = "budget.computeActiveSummary";
    const rest = { gaps: [gap] };
    expect(problems({ ...rest, toolQueries: [other, null] })).toEqual([
      expect.stringContaining("a new tool calls a reading"),
    ]);
    expect(
      problems({ ...rest, toolQueries: [other], otherQueries: [other] }),
    ).toEqual([]);
    expect(problems({ ...rest, otherQueries: [other] })).toEqual([
      expect.stringContaining("delete it from otherQueries"),
    ]);
  });
});

describe("registeredToolQueries", () => {
  it("reads each registered tool's procedure, null for none", () => {
    const files: Record<string, string> = {
      "tools/index.ts": `import { a, b } from "./one";
        export const tools = createToolRegistry([a, b]);`,
      "tools/one.ts": `export const a = defineTool({ procedure: "x.listY" });
        export const b: ChatTool = { procedure: null };
        export const unregistered = defineTool({ procedure: "x.getZ" });`,
    };
    expect(registeredToolQueries((f) => files[f]!, "tools/index.ts")).toEqual([
      "x.listY",
      null,
    ]);
  });

  it("leaves out the readings registry's generated tools", () => {
    const files: Record<string, string> = {
      "tools/index.ts": `import { a } from "./one";
        import { readingTools } from "./reading-tools";
        export const tools = createToolRegistry([...readingTools, a]);`,
      "tools/one.ts": `export const a = defineTool({ procedure: "x.listY" });`,
    };
    expect(registeredToolQueries((f) => files[f]!, "tools/index.ts")).toEqual([
      "x.listY",
    ]);
  });

  it("reads the real registry", () => {
    expect(registeredToolQueries((f) => readFileSync(f, "utf8"))).toEqual([
      null,
      "projection.readings.getPlanWhatIf",
    ]);
  });
});
