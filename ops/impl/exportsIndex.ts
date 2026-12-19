/// <reference types="node" />
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const DOC_BLOCK = /\/\*\*([\s\S]*?)\*\//g;

/**
 * The first doc block of `file` that carries `tag`: the tag's value, and the block's
 * untagged text joined into one line. null when no block carries it.
 */
const tagged = (file: string, tag: string): { value: string; text: string } | null => {
  if (!existsSync(file)) return null;
  for (const [, body] of readFileSync(file, "utf8").matchAll(DOC_BLOCK)) {
    const lines = body
      .split("\n")
      .map((line) => line.replace(/^\s*\*\s?/, "").trim())
      .filter(Boolean);
    const value = lines
      .find((line) => line.startsWith(`${tag} `))
      ?.slice(tag.length)
      .trim();
    if (value) return { value, text: lines.filter((line) => !line.startsWith("@")).join(" ") };
  }
  return null;
};

/** Title and blurb of the `src/<dir>` module, from the `@module <Title>` doc block of its `index.ts`. */
const moduleDoc = (src: string, dir: string): { dir: string; title: string; blurb: string } => {
  const doc = tagged(join(src, dir, "index.ts"), "@module");
  if (!doc?.text) throw new Error(`src/${dir}/index.ts needs a doc block with \`@module <Title>\` and a blurb`);
  return { dir, title: doc.value, blurb: doc.text };
};

type Entry = {
  name: string;
  params: string;
  kind: "fn" | "const" | "type" | "class";
  doc: string;
  file: string;
};

/** Everything a file re-exports: `*` (all of it) or the explicit list of names. */
type Exposed = "*" | Set<string>;

const RE_EXPORT = /export\s+(?:type\s+)?(\*|\{([^}]*)\})\s*from\s*["']([^"']+)["']/g;

const resolveModule = (fromFile: string, spec: string): string | null =>
  [`${join(dirname(fromFile), spec)}.ts`, join(dirname(fromFile), spec, "index.ts")].find(existsSync) ?? null;

/**
 * The package's public surface: every file reachable from the entry via `export … from`,
 * mapped to the names it exposes. Files under `src/` that nothing re-exports are private
 * and stay out of the index.
 */
const publicSurface = (entry: string): Map<string, Exposed> => {
  const surface = new Map<string, Exposed>();
  const walked = new Set<string>();

  const visit = (file: string, exposed: Exposed) => {
    const known = surface.get(file);
    if (known === "*" && walked.has(file)) return;
    surface.set(file, exposed === "*" || known === "*" ? "*" : new Set([...(known ?? []), ...exposed]));
    if (walked.has(file)) return;
    walked.add(file);

    for (const [, star, named = "", spec] of readFileSync(file, "utf8").matchAll(RE_EXPORT)) {
      const target = resolveModule(file, spec);
      if (!target) continue;
      const names =
        star === "*"
          ? ("*" as const)
          : new Set(
              named
                // A multi-line export list may carry `//` comments between names.
                .replace(/\/\/[^\n]*/g, "")
                .split(",")
                .map((part) =>
                  part
                    .trim()
                    .split(/\s+as\s+/)[0]
                    .replace(/^type\s+/, "")
                    .trim()
                )
                .filter(Boolean)
            );
      visit(target, names);
    }
  };

  visit(entry, "*");
  return surface;
};

/** The `@deprecated` note of a JSDoc block, if it carries one. */
const deprecation = (block: string): string => {
  const tag = block.match(/@deprecated\s*([^\n*]*)/);
  return tag ? `**Deprecated.** ${tag[1].trim()}`.trim() : "";
};

/** First sentence of a JSDoc block, flattened to one line; "" when there is none. */
const firstSentence = (block: string): string => {
  const lines = block.split("\n").map((line) =>
    line
      .replace(/^\s*\/?\*+\/?/, "")
      .replace(/\*\/$/, "")
      .trim()
  );
  // The summary ends at the first tag: the lines under `@param` or `@example` are not part of it.
  const tag = lines.findIndex((line) => line.startsWith("@"));
  const text = (tag === -1 ? lines : lines.slice(0, tag))
    // Lint directives are not the summary.
    .filter((line) => line && !line.includes("biome-ignore"))
    .join(" ")
    .trim();
  if (!text) return "";
  // A sentence ends at a single `.` before a space and a non-lowercase character, so `e.g. x` and `...` do not cut it.
  const stop = text.search(/(?<!\.)\.(\s+(?![a-z])|$)/);
  const sentence = stop === -1 ? text : text.slice(0, stop + 1);
  return sentence.replace(/\s+/g, " ").replace(/\.$/, "");
};

/** Consumes a balanced `<…>` / `(…)` group at the start of `code`; "" when it does not open one. */
const balanced = (code: string, open: string, close: string): string => {
  if (code[0] !== open) return "";
  let depth = 0;
  for (let i = 0; i < code.length; i++) {
    if (code[i] === open) depth++;
    else if (code[i] === close && !--depth) return code.slice(0, i + 1);
  }
  return "";
};

/**
 * The parameter list of a declaration, or "" when it declares no function.
 *
 * Only a `(` that directly follows the name (or its `=`, `async`, and generics) counts —
 * scanning for the next `(` anywhere would give an alias like `export const min = Math.min`
 * the parameters of whatever function happens to follow it.
 */
const paramsAt = (code: string, from: number): string => {
  let rest = code
    .slice(from)
    .replace(/^\s*=\s*/, "")
    .replace(/^async\s+/, "");
  rest = rest.slice(balanced(rest, "<", ">").length).trimStart();
  return balanced(rest, "(", ")").replace(/\s+/g, " ");
};

/**
 * Splits a parameter list on top-level commas, ignoring those inside brackets or quotes.
 * The `>` of an arrow `=>` closes no bracket.
 */
const splitParams = (inner: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (const char of inner) {
    if (quote) {
      if (char === quote) quote = "";
    } else if (`"'\``.includes(char)) quote = char;
    else if ("([{<".includes(char)) depth++;
    else if (")]}>".includes(char) && !(char === ">" && current.endsWith("="))) depth--;
    else if (char === "," && !depth) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  return [...parts, current].map((part) => part.trim()).filter(Boolean);
};

/** Drops TS type annotations and defaults, keeping just the parameter names. */
const paramNames = (params: string): string => {
  const inner = params.slice(1, -1);
  if (!inner.trim()) return "()";
  const names = splitParams(inner).map((part) => {
    // A default (`= x`) makes it optional; the `=` of an arrow type (`() => T`) does not.
    const optional = /\?\s*:/.test(part) || /=(?!>)/.test(part);
    // A destructured parameter keeps its shape: `{ a, b }` reads better than a mangled name.
    if (part.startsWith("{"))
      return `{ ${splitParams(part.slice(1, part.indexOf("}")))
        .map(keyOf)
        .join(", ")} }`;
    const name = keyOf(part);
    return optional && !name.startsWith("...") ? `${name}?` : name;
  });
  return `(${names.join(", ")})`;
};

/** The bare identifier of a parameter or destructured key, without type or default. */
function keyOf(part: string): string {
  return part.split(/[:=]/)[0].trim().replace(/\?$/, "");
}

// The JSDoc group forbids an inner `*/` and must sit on the line directly above the
// declaration — otherwise backtracking lets a file-header comment swallow the real one.
const DECLARATION =
  /(?:^|\n)((?:\/\*\*(?:(?!\*\/)[\s\S])*\*\/)[ \t]*\n(?:[ \t]*\/\/[^\n]*\n)*)?export\s+(?:declare\s+)?(?:async\s+)?(const|function|type|class|interface)\s+([A-Za-z_$][\w$]*)/g;

const parseFile = (root: string, path: string, exposed: Exposed): Entry[] => {
  const code = readFileSync(path, "utf8");
  const entries: Entry[] = [];
  for (const match of code.matchAll(DECLARATION)) {
    const [, jsdoc = "", keyword, name] = match;
    if (exposed !== "*" && !exposed.has(name)) continue;
    const declarationStart = match.index + match[0].length;
    const kind = keyword === "type" || keyword === "interface" ? "type" : keyword === "class" ? "class" : "const";
    const params = kind === "const" ? paramsAt(code, declarationStart) : "";
    entries.push({
      name,
      params: params ? paramNames(params) : "",
      kind: params ? "fn" : kind,
      doc: deprecation(jsdoc) || firstSentence(jsdoc),
      file: relative(root, path),
    });
  }
  return entries;
};

const line = (entry: Entry) => {
  const signature = entry.kind === "fn" ? `${entry.name}${entry.params}` : entry.name;
  const doc = entry.doc || "_(undocumented)_";
  return `- \`${signature}\`${entry.kind === "type" ? " _(type)_" : ""} — ${doc}`;
};

const byTitle = (entries: Entry[]) => entries.sort((a, b) => a.name.localeCompare(b.name)).map(line);

const section = (title: string, blurb: string, entries: Entry[]) =>
  [`### ${title}`, "", blurb, "", ...byTitle(entries), ""].join("\n");

/** One export in the JSON index: its signature (the name, with the parameter list of a function) and its module. */
export type IndexEntry = {
  name: string;
  kind: Entry["kind"];
  signature: string;
  doc: string;
  module: string;
  file: string;
};

/**
 * The index of exports of the lib at `root`, titled after its package name, whose import example names `example`;
 * with the counts it reports, and as `json` the same exports for a tool to read. A file right in `src/` belongs to one
 * module named after the package, its blurb the package's `description`.
 */
export function exportsIndex(
  root: string,
  example: string[]
): { text: string; exports: number; modules: number; json: { package: string; exports: IndexEntry[] } } {
  const src = join(root, "src");
  const { name, description = "" } = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
    name: string;
    description?: string;
  };
  const title = name[0].toUpperCase() + name.slice(1);

  const surface = publicSurface(join(root, "index.ts"));
  const all = [...surface].flatMap(([file, exposed]) => (file.startsWith(src) ? parseFile(root, file, exposed) : []));
  const byName = new Map<string, Entry>();
  for (const entry of all) if (!byName.has(entry.name)) byName.set(entry.name, entry);

  const moduleOf = (file: string) => {
    const path = file.replace(/^src\//, "");
    return path.includes("/") ? path.split("/")[0] : "";
  };
  const grouped = new Map<string, Entry[]>();
  for (const entry of byName.values()) {
    const key = entry.file.endsWith("types.ts") ? "types" : moduleOf(entry.file);
    grouped.set(key, [...(grouped.get(key) ?? []), entry]);
  }

  const modules = [...grouped.keys()]
    .filter((key) => key !== "types")
    .map((dir) => (dir ? moduleDoc(src, dir) : { dir, title, blurb: description }))
    .sort((a, b) => a.title.localeCompare(b.title));
  const toc = modules.map(({ title }) => `- [${title}](#${title.toLowerCase()})`).join("\n");
  const body = modules.map(({ dir, title, blurb }) => section(title, blurb, grouped.get(dir) ?? [])).join("\n");

  const text = `<!-- GENERATED. Do not edit by hand. -->
# ${title} — index of exports

Every symbol exported from ${title}, grouped by module. 

Import all of them from the package root: 

\`import { ${example.join(", ")} } from "${name}";\`

**Check this list before writing a helper.** Descriptions come from each symbol's JSDoc —
hover it in the editor for the full text, parameter notes and examples.

${toc}
- [Types](#types)

---

${body}

### Types

Shared type aliases.

${byTitle(grouped.get("types") ?? []).join("\n")}

---

_${byName.size} exports across ${modules.length} modules._
`;
  const titleOf = new Map([...modules.map(({ dir, title }) => [dir, title] as const), ["types", "Types"]]);
  const json = {
    package: name,
    exports: [...grouped].flatMap(([dir, entries]) =>
      entries.map(({ name, kind, params, doc, file }) => ({
        name,
        kind,
        signature: kind === "fn" ? `${name}${params}` : name,
        doc,
        module: titleOf.get(dir) ?? dir,
        file,
      }))
    ),
  };
  return { text, exports: byName.size, modules: modules.length, json };
}
