/**
 * The page policy (src/proxy.ts) runs no inline script without the request's
 * nonce. Next stamps its own scripts; a `<script>` or `<Script>` written in
 * src/ must pass `nonce` itself, or the browser refuses it.
 */
import { describe, it, expect } from "vitest";
import * as fs from "fs";
import * as path from "path";
import ts from "typescript";

const SRC = path.resolve(__dirname, "../../src");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(full);
    return entry.name.endsWith(".tsx") ? [full] : [];
  });
}

type ScriptTag = { at: string; hasNonce: boolean };

/** Every `<script>` and `<Script>` element in a file. */
function scriptTags(file: string): ScriptTag[] {
  const text = fs.readFileSync(file, "utf8");
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const found: ScriptTag[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName.getText(source);
      if (name === "script" || name === "Script") {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        found.push({
          at: `${path.relative(SRC, file)}:${line + 1}`,
          hasNonce: node.attributes.properties.some(
            (p) => ts.isJsxAttribute(p) && p.name.getText(source) === "nonce",
          ),
        });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("inline scripts carry the nonce", () => {
  const tags = sourceFiles(SRC).flatMap(scriptTags);

  it("finds the root layout's theme script", () => {
    expect(tags.some((t) => t.at.startsWith("app/layout.tsx:"))).toBe(true);
  });

  it("every script element passes nonce", () => {
    expect(tags.filter((t) => !t.hasNonce).map((t) => t.at)).toEqual([]);
  });
});
