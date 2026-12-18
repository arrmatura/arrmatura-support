/// <reference types="node" />
// `<command> <script> [args]` runs `<dir>/<script>.ts` under Bun, or `<dir>/<script>.sh`, in the current
// directory. A lib's `bin` calls it with its scripts folder, so a project's npm scripts name the script
// instead of its path:
//
//   "codegen:cml-catalog": "arrmatura-support generate-catalog cml"
//   "check:links": "git ls-files 'docs/*.md' | xargs arrmatura-books check-links"
//
// npm puts every `node_modules/.bin` up the tree on PATH, so a workspace package calls it the
// same way as its root. The script runs as its own process, not an import: some guard their
// entry with `import.meta.main`.

import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FORWARDED = ["SIGINT", "SIGTERM", "SIGHUP"] as const;
const SCRIPT = /\.(ts|sh)$/;

/**
 * Runs `bin` in place of the current process: same stdio, same exit code. A signal sent to this
 * process alone (a test runner or task manager stopping its server) is passed on, so the child
 * never outlives it; Ctrl+C in a terminal already reaches the whole group.
 */
function runCommand(bin: string, args: string[]) {
  const child = spawn(bin, args, { stdio: "inherit" });
  for (const signal of FORWARDED) process.on(signal, () => child.kill(signal));
  child.on("error", (err) => {
    console.error(`❌ ${bin}: ${err.message}`);
    process.exit(1);
  });
  child.on("exit", (code) => process.exit(code ?? 1));
}

/** Runs the script that `process.argv` names from `dir` (a folder URL ending in `/`), or lists them. */
export function runScripts(dir: URL, command: string) {
  const scripts = fileURLToPath(dir);
  const [name = "", ...args] = process.argv.slice(2);

  const ts = `${scripts}${name}.ts`;
  const sh = `${scripts}${name}.sh`;
  const found = existsSync(ts) ? [process.execPath, ts] : existsSync(sh) ? [sh] : undefined;

  if (!found) {
    const names = readdirSync(scripts)
      .filter((file) => SCRIPT.test(file))
      .map((file) => file.replace(SCRIPT, ""))
      .sort();
    console.error(`Usage: ${command} <script> [args]\nScripts: ${names.join(", ")}`);
    process.exit(1);
  }

  const [bin, ...prefix] = found;
  runCommand(bin, [...prefix, ...args]);
}
