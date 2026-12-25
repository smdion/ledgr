import { describe, expect, it } from "vitest";
import { gitIn } from "../../scripts/check-commit";
import { shownRev, textAtRev } from "../../scripts/text-at-rev";

const git = gitIn();
const named = "projection.computeRothConversionWhatIf[explicit].json";

describe("textAtRev", () => {
  it("reads a stored file at a rev, brackets in its name included", () => {
    const stored = `tests/baseline/__baseline__/e2e-b/${named}`;
    expect(JSON.parse(textAtRev(git, "HEAD", stored) ?? "null")).toBeTypeOf(
      "object",
    );
  });

  it("reads a file the rev lacks as null, brackets in its name included", () => {
    expect(
      textAtRev(
        git,
        "HEAD",
        `tests/baseline/__baseline__/no-such-household/${named}`,
      ),
    ).toBeNull();
    expect(textAtRev(git, "HEAD", "no-such-dir/no-such-file.json")).toBeNull();
  });
});

describe("shownRev", () => {
  it("shortens a full sha to 12 characters", () => {
    const sha = "d28c846e9".padEnd(40, "0");
    expect(shownRev(sha)).toBe("d28c846e9000");
  });

  it("keeps a branch name whole, past 12 characters too", () => {
    expect(shownRev("origin/v0.12-dev")).toBe("origin/v0.12-dev");
    expect(shownRev("HEAD~2")).toBe("HEAD~2");
  });

  it("keeps a short sha as given", () => {
    expect(shownRev("d28c846e9")).toBe("d28c846e9");
  });
});
