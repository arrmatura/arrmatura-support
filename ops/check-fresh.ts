/// <reference types="node" />
// `arrmatura-support check-fresh <npm script> [file or glob]…` fails when running the script changes any of
// the files: the generated files in the tree were stale. With no file, it watches every file under the working
// directory that git does not ignore. A gate runs it first, so a stale index or catalog is reported instead of
// committed:
//
//   "check:fresh": "arrmatura-support check-fresh codegen:meta"
//   "check:fresh": "arrmatura-support check-fresh codegen catalog.json 'modules/*/registry.ts'"
//
// The script's own result is left in place, so the fix is to commit it.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, globSync, readFileSync } from "node:fs";

const [script, ...patterns] = process.argv.slice(2);

if (!script) {
  console.error("Usage: arrmatura-support check-fresh <npm script> [file or glob]…");
  process.exit(1);
}

/**
 * The files to compare: the matched ones, else those git lists as changed or untracked. A clean file the script
 * rewrites shows up only after, so it still counts.
 */
const watched = () =>
  patterns.length
    ? patterns.flatMap((pattern) => globSync(pattern))
    : spawnSync("git", ["ls-files", "-z", "--modified", "--others", "--exclude-standard"], { encoding: "utf8" })
        .stdout.split("\0")
        .filter(Boolean);

/** Every watched file with a hash of its content: a file that appears or goes away counts as a change. */
const snapshot = () => {
  const files = [...new Set(watched())].sort();
  const hash = (file: string) =>
    existsSync(file) ? createHash("sha1").update(readFileSync(file)).digest("hex") : "deleted";
  return new Map(files.map((file) => [file, hash(file)]));
};

const before = snapshot();
const run = spawnSync("npm", ["run", "--silent", script], { stdio: ["ignore", "ignore", "inherit"] });

if (run.status !== 0) {
  console.error(`❌ check-fresh: "npm run ${script}" failed`);
  process.exit(run.status ?? 1);
}

const after = snapshot();
const names = new Set([...before.keys(), ...after.keys()]);
const stale = [...names].filter((file) => before.get(file) !== after.get(file));

if (stale.length) {
  console.error(`❌ check-fresh: "npm run ${script}" changed ${stale.length} stale file(s) — commit the result:`);
  for (const file of stale) console.error(`   ${file}`);
  process.exit(1);
}

console.log(`✅ check-fresh: "npm run ${script}" changes nothing (${after.size} files)`);
