import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * The files under `dir` of the repo at `root`, relative to `root`, as they stand in the working tree, minus what git ignores. `-z` keeps a
 * non-ASCII path verbatim; without it git quotes the path and `existsSync` drops the file.
 */
export function listFiles(dir: string, root = "."): string[] {
  const args = ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", dir];
  return execFileSync("git", args, { cwd: root, encoding: "utf8" })
    .split("\0")
    .filter((path) => path && existsSync(join(root, path)));
}
