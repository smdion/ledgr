/** `pnpm check:file-size` names long files and functions; it only prints. */
import { describe, expect, it } from "vitest";
import { longParts } from "../../scripts/check-size-baseline";

const filler = (n: number) =>
  Array.from({ length: n }, (_, i) => `  const v${i} = ${i};`).join("\n");

describe("longParts", () => {
  it("passes a file and a function at their limits", () => {
    expect(longParts("src/a.ts", `${"\n".repeat(400)}`)).toEqual([]);
    expect(
      longParts("src/a.ts", `function f() {\n${filler(148)}\n}\n`),
    ).toEqual([]);
  });

  it("names a file over 400 lines and a function over 150, where it starts", () => {
    expect(longParts("src/a.ts", "\n".repeat(401))).toEqual([
      "src/a.ts: 401 lines",
    ]);
    expect(
      longParts("src/a.tsx", `\nconst F = () => {\n${filler(149)}\n};\n`),
    ).toEqual(["src/a.tsx:2: a function of 151 lines"]);
  });
});
