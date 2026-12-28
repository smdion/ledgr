import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** scripts/ci-branches.sh: which branches a scheduled workflow tests. */
describe("ci-branches.sh", () => {
  const script = path.resolve("scripts/ci-branches.sh");
  const run = (heads: string[], event = "schedule", ref = "main") => {
    const result = spawnSync("bash", [script], {
      input: heads.map((h) => `${"a".repeat(40)}\trefs/heads/${h}\n`).join(""),
      encoding: "utf8",
      env: {
        ...process.env,
        GITHUB_EVENT_NAME: event,
        GITHUB_REF_NAME: ref,
        GITHUB_OUTPUT: "",
      },
    });
    expect(result.status, result.stderr).toBe(0);
    return result.stdout.trim();
  };

  it("tests main and the newest version branch, by version order", () => {
    expect(
      run(["main", "v0.9-dev", "v0.12-dev", "v0.11.4-dev", "wt/v0.13-dev"]),
    ).toBe('list=["main","v0.12-dev"]');
  });

  it("tests main alone when no version branch exists", () => {
    expect(run(["main", "feature-x", "v0.12"])).toBe('list=["main"]');
  });

  it("a manual run tests only its own ref", () => {
    expect(run(["main", "v0.12-dev"], "workflow_dispatch", "v0.12-dev")).toBe(
      'list=["v0.12-dev"]',
    );
  });
});
