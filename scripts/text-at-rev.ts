/**
 * A file's text as a git rev holds it, and a rev as a report shows it, for
 * the scripts that compare a rev with another.
 */
import type { Git } from "./check-commit";

/** A file's text at `rev`, or null when the rev has no such file. `cat-file`, not `show`:
 *  `show` reads a missing `rev:path` with brackets as a pathspec and prints nothing. */
export function textAtRev(git: Git, rev: string, file: string): string | null {
  try {
    return git("cat-file", "blob", `${rev}:${file}`);
  } catch {
    return null;
  }
}

/** A rev as a report prints it: a full sha shortened to 12 characters, and
 *  a name such as `origin/v0.12-dev` or `HEAD~2` kept whole. */
export function shownRev(rev: string): string {
  return /^[0-9a-f]{13,}$/i.test(rev) ? rev.slice(0, 12) : rev;
}
