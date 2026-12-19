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
  const { text, exports, modules, json } = exportsIndex(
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

  it("gives the same exports as JSON, each with its signature and module", () => {
    expect(json.package).toBe("demo");
    expect(json.exports.find((entry) => entry.name === "run")).toEqual({
      name: "run",
      kind: "fn",
      signature: "run(task, onDone)",
      doc: "Runs a task, e.g. a fetch, then waits",
      module: "Alpha",
      file: "src/a/a.ts",
    });
  });
});

describe("exportsIndex of a flat src/", () => {
  const root = mkdtempSync(join(tmpdir(), "index-jsdoc-flat-"));
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "flat", description: "Flat helpers." }));
  writeFileSync(join(root, "index.ts"), 'export { ago } from "./src/ago";\n');
  writeFileSync(join(root, "src/ago.ts"), "/** Time since a moment. */\nexport const ago = (at: number) => at;\n");
  const { text, json } = exportsIndex(root, ["ago"]);

  it("puts the files right in src/ in one module named after the package", () => {
    expect(text).toContain("### Flat\n\nFlat helpers.\n\n- `ago(at)` — Time since a moment\n");
    expect(json.exports).toEqual([
      { name: "ago", kind: "fn", signature: "ago(at)", doc: "Time since a moment", module: "Flat", file: "src/ago.ts" },
    ]);
  });
});
