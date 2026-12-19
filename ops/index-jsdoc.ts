/// <reference types="node" />
/**
 * `arrmatura-support index-jsdoc <out.md> <name>…` writes a lib's index of exports from the JSDoc in `src/**`, run in
 * the lib as its `npm run build:index`; the names make the index's import example. An `<out.json>` takes no names and
 * writes the same exports as JSON (`{ package, exports: [{ name, kind, signature, doc, module, file }] }`), for a tool
 * such as `arrmatura-mcp`'s `FindHelper` to read:
 *
 *   "build:index": "arrmatura-support index-jsdoc docs/exports.md launch"
 *   "build:index": "arrmatura-support index-jsdoc index.md arrayGroupBy && arrmatura-support index-jsdoc index.json"
 *
 * Every exported symbol reachable from `index.ts` is listed with its parameter list
 * and the first sentence of its JSDoc, grouped by module. Undocumented exports are
 * listed too, marked so the gap is visible rather than silently missing.
 *
 * Inline doc tags configure it:
 * - `@module <Title>` in each `src/<dir>/index.ts` that exports anything: the section
 *   title; the untagged text of that block is its one-line blurb. Sections sort by title.
 *   Files right in `src/` make one section named after the package.
 */
import { writeFileSync } from "node:fs";
import { exportsIndex } from "./impl/exportsIndex.ts";

const [out, ...example] = process.argv.slice(2);
const asJson = out?.endsWith(".json");
if (!out || (!asJson && !example.length)) {
  console.error("Usage: arrmatura-support index-jsdoc <out.md> <name>… | <out.json>");
  process.exit(1);
}
const { text, exports, modules, json } = exportsIndex(process.cwd(), example);
writeFileSync(out, asJson ? `${JSON.stringify(json, null, 2)}\n` : text);
console.log(`${out} — ${exports} exports across ${modules} modules`);
