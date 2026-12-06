import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

/**
 * The files under `dir` as they stand in the working tree, minus what git ignores. `-z` keeps a
 * non-ASCII path verbatim; without it git quotes the path and `existsSync` drops the file.
 */
export function listFiles(dir: string): string[] {
  const args = ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", dir];
  return execFileSync("git", args, { encoding: "utf8" })
    .split("\0")
    .filter((path) => path && existsSync(path));
}
