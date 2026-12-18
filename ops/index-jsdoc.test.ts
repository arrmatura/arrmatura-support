import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { exportsIndex } from "./impl/exportsIndex.ts";

/** A lib named `demo` whose one module `src/a` holds `code`. */
const lib = (code: string): string => {
  const root = mkdtempSync(join(tmpdir(), "index-jsdoc-"));
  mkdirSync(join(root, "src/a"), { recursive: true });
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "demo" }));
  writeFileSync(join(root, "index.ts"), 'export * from "./src/a";\n');
  writeFileSync(
    join(root, "src/a/index.ts"),
    '/**\n * @module Alpha\n * The first module.\n */\nexport * from "./a";\n'
  );
  writeFileSync(join(root, "src/a/a.ts"), code);
  return root;
};

describe("exportsIndex", () => {
  const { text, exports, modules } = exportsIndex(
    lib(`/**
 * Runs a task, e.g. a fetch, then waits.
 *
 * @example
 * run(task) // done
 */
export async function run(task: () => void, onDone: (x: number) => string) {}

/** Keeps the default. */
export const keep = (a: string, b = 1) => a;

/** One line, closed on its own line */
export type Name = string;
`),
    ["run", "keep"]
  );

  it("titles the index after the package and imports the names given", () => {
    expect(text).toContain("# Demo — index of exports");
    expect(text).toContain('`import { run, keep } from "demo";`');
    expect([exports, modules]).toEqual([3, 1]);
  });

  it("lists an async function, and reads only a default as optional", () => {
    expect(text).toContain("- `run(task, onDone)` — Runs a task, e.g. a fetch, then waits\n");
    expect(text).toContain("- `keep(a, b?)` — Keeps the default\n");
  });

  it("drops a closing `*/` from a one-line block", () => {
    expect(text).toContain("- `Name` _(type)_ — One line, closed on its own line\n");
  });
});
