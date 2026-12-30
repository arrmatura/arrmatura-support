/// <reference types="node" />
// `arrmatura-support check [--tooling <dir>]… [--except <path>]…` runs every gate the projects share, in parallel, and
// fails when one of them does:
//
//   "check:shared": "arrmatura-support check"
//
// Each gate prints its own findings, and all of them run even when one fails. A gate added to `GATES` runs in every
// project with no change there. `--tooling` goes to `check-imports`; `--except` leaves a file out of `check-paths`.
// A gate that needs a project's own arguments stays that project's script: `check-fresh`.

import { join } from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: { tooling: { type: "string", multiple: true }, except: { type: "string", multiple: true } },
});
const { tooling = [], except = [] } = values;

/** Each shared gate, a script of this folder, with its arguments. */
const GATES = [
  ["check-deps.ts"],
  ["check-folder-structure.ts"],
  ["check-imports.ts", ...tooling.flatMap((dir) => ["--tooling", dir])],
  ["check-paths.sh", ...except.map((path) => `:!${path}`)],
  ["check-app-root.ts"],
  ["check-service-signatures.ts"],
  ["check-template-refs.ts"],
];

const results = await Promise.all(GATES.map(([script, ...args]) => runGate(script, args)));
for (const { stdout, stderr } of results) {
  process.stdout.write(stdout);
  process.stderr.write(stderr);
}

const failed = results.filter(({ code }) => code !== 0).map(({ name }) => name);
if (failed.length) {
  console.error(`❌ check: ${failed.length} of ${GATES.length} shared gates failed: ${failed.join(", ")}`);
  process.exit(1);
}
console.log(`✅ check: all ${GATES.length} shared gates pass`);

/** Runs one gate in the current directory: its name, exit code and output, kept whole so gates never mix lines. */
async function runGate(script: string, args: string[]) {
  const path = join(import.meta.dir, script);
  const command = script.endsWith(".ts") ? [process.execPath, path] : [path];
  const child = Bun.spawn([...command, ...args], { stdout: "pipe", stderr: "pipe" });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { name: script.replace(/\.\w+$/, ""), code, stdout, stderr };
}
