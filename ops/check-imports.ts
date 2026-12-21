/// <reference types="node" />
// `arrmatura-support check-imports [--fix]` fails when a relative import leaves its top folder:
//
//   "check:imports": "arrmatura-support check-imports"
//
// Inside a top folder (`client/`, `server/`) code imports by relative path; across them by `#<path>`, through
// the package's `"imports": { "#*": "./*" }` map, the exact file with its extension (`#server/actions/index.ts`).
// A relative import that leaves its package or enters `node_modules` (`../../libs/x`, `../node_modules/x`) fails:
// import the package by name. A nested tooling package that runs only in place, never shipped alone
// (`check-imports --tooling seed`), may import its enclosing package by relative path, since `#` cannot reach up.
// A `#` or relative import must name an existing file, since a `declare module "*.xml"`
// hides a wrong one from tsc, and a moved file breaks the relative imports inside it. Bun's parser tells a real relative
// import from one in a string (a test fixture, a generator's template) or a comment; a type-only import is tsc's to check.
// A query (`?raw`) is not part of the path, and a specifier with one keeps its relative form.
// `--fix` rewrites each leaving import to its `#` form and sets the map in the package.json.

import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { posix } from "node:path";
import { parseArgs } from "node:util";
import { listFiles } from "./impl/listFiles.ts";
import { localSpecifier } from "./impl/localSpecifier.ts";

const SOURCE = /\.(ts|tsx|js|mjs|cjs|jsx)$/;
/** A module specifier: the quoted path after `from`, `import`, `import(`, `require(` or `.mock(`. */
const SPECIFIER = /(\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\.mock\s*\(\s*)(["'])([^"'\n]+)\2/g;
/** The endings a bundler tries for a relative path, in its order. */
const ENDINGS = ["", ".ts", ".tsx", ".js", ".mjs", ".jsx", ".json", "/index.ts", "/index.tsx", "/index.js"];
const MAP = { "#*": "./*" };

const { values } = parseArgs({
  options: { fix: { type: "boolean" }, tooling: { type: "string", multiple: true } },
});
const tooling = new Set((values.tooling ?? []).map((dir) => posix.normalize(dir)));

const isFile = (path: string) => existsSync(path) && statSync(path).isFile();
/** The specifiers of the real imports in `text`, as Bun's parser sees them. */
const importsOf = (file: string, text: string) => {
  const loader = file.endsWith(".tsx") ? "tsx" : file.endsWith(".jsx") ? "jsx" : "ts";
  const code = text.replace(/^#!.*/, ""); // the parser refuses a shebang line
  return new Set(new Bun.Transpiler({ loader }).scanImports(code).map((found) => found.path));
};
const files = listFiles(".").map((file) => posix.normalize(file));
const roots = files
  .filter((file) => posix.basename(file) === "package.json")
  .map(posix.dirname)
  .sort((a, b) => b.length - a.length);
/** The folder of the nearest package.json: `#` resolves through its map. */
const rootOf = (file: string) => roots.find((root) => root === "." || file.startsWith(`${root}/`)) ?? ".";

type Finding = { file: string; line: number; spec: string; fix?: string; why: string };
const findings: Finding[] = [];
const edits = new Map<string, string>();
const mapped = new Set<string>();

for (const file of files.filter((path) => SOURCE.test(path))) {
  const text = readFileSync(file, "utf8");
  const root = rootOf(file);
  const imports = importsOf(file, text);
  const lineOf = (index: number) => text.slice(0, index).split("\n").length;
  const fixed = text.replace(SPECIFIER, (whole, lead: string, quote: string, spec: string, index: number) => {
    const at = { file, line: lineOf(index), spec };
    if (spec.startsWith("#")) {
      mapped.add(root);
      if (!isFile(posix.join(root, spec.slice(1)))) findings.push({ ...at, why: "names no file" });
      return whole;
    }
    if (!spec.startsWith("./") && !spec.startsWith("../")) return whole;
    const [path, query] = spec.split("?");
    const base = posix.join(posix.dirname(file), path);
    const ending = ENDINGS.find((end) => isFile(base + end));
    if (ending === undefined) {
      if (imports.has(spec)) findings.push({ ...at, why: "names no file" });
      return whole;
    }
    if (!spec.startsWith("../") || query !== undefined) return whole;
    const target = posix.relative(root, base + ending);
    const enclosed = tooling.has(root) && !(base + ending).startsWith("../");
    if ((target.startsWith("../") && !enclosed) || target.split("/").includes("node_modules")) {
      findings.push({ ...at, why: "leaves the package: import it by name" });
      return whole;
    }
    const want = localSpecifier(posix.relative(root, file), target);
    if (!want.startsWith("#")) return whole;
    findings.push({ ...at, fix: want, why: "leaves its top folder" });
    mapped.add(root);
    return `${lead}${quote}${want}${quote}`;
  });
  if (fixed !== text) edits.set(file, fixed);
}

/** The package.json of each root that uses `#` and lacks the map, with the map set after `type`, `version` or `name`. */
const manifests = new Map<string, string>();
for (const root of roots) {
  const path = posix.join(root, "package.json");
  const pkg = JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>;
  if (!pkg.imports && !mapped.has(root)) continue;
  if (JSON.stringify(pkg.imports) === JSON.stringify(MAP)) continue;
  findings.push({
    file: path,
    line: 1,
    spec: JSON.stringify(pkg.imports ?? null),
    fix: JSON.stringify(MAP),
    why: "imports map",
  });
  const after = ["type", "version", "name"].find((key) => key in pkg);
  const entries = Object.entries(pkg).filter(([key]) => key !== "imports");
  const at = after ? entries.findIndex(([key]) => key === after) + 1 : 0;
  entries.splice(at, 0, ["imports", MAP]);
  manifests.set(path, `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`);
}

const fixable = findings.filter((finding) => finding.fix);
const list = (items: Finding[]) =>
  items
    .map(({ file, line, spec, fix, why }) => `   ${file}:${line} ${spec}${fix ? ` → ${fix}` : ""} (${why})`)
    .join("\n");

if (values.fix) {
  for (const [file, text] of [...edits, ...manifests]) writeFileSync(file, text);
  if (fixable.length) console.log(`✅ check-imports: fixed ${fixable.length}:\n${list(fixable)}`);
}
const left = values.fix ? findings.filter((finding) => !finding.fix) : findings;
if (left.length) {
  const hint = left.some((finding) => finding.fix) ? " (--fix rewrites those with →)" : "";
  console.error(`❌ check-imports: ${left.length} import(s) to fix${hint}:\n${list(left)}`);
  process.exit(1);
}
console.log(`✅ check-imports: every relative import names a file in its top folder (${files.length} files)`);
