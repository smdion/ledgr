import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { tmpdir } from "node:os";

/** A new git repository in a temp folder, on branch main, with a committer
 *  set. Returns the folder; the test deletes it. */
export function initGitRepo(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(tmpdir(), prefix));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, stdio: "pipe" });
  git("init", "-q", "-b", "main");
  git("config", "user.email", "t@example.invalid");
  git("config", "user.name", "Test");
  return dir;
}
