import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";
import { mapDirectoryFiles } from "arrmatura-host/files";
import { strEscapeRegExp } from "ultimus";
import type { Source } from "../types.ts";

/** `../cml/Foo.xml` — a specifier relative to the generated file, always explicitly relative. */
const importSpecifier = (indexFile: string, sourceFile: string) => {
  const rel = posix.relative(posix.dirname(indexFile), sourceFile);
  return rel.startsWith(".") ? rel : `./${rel}`;
};

/** Compiles a file-name glob (`*` only) into an anchored matcher over the basename. */
const globMatcher = (glob: string) => new RegExp(`^${glob.split("*").map(strEscapeRegExp).join(".*")}$`);

/**
 * A `<Name>.demo.xml` gallery page sits beside the `<Name>.xml` it demos but ships in a different
 * kit, so it is excluded unless a `filter` asks for it by name.
 */
const isDemoFile = (fileName: string) => fileName.endsWith(".demo.xml");

/** The ids a CML file registers — `<Component>` and `<Subcomponent>` alike. */
const componentIds = (file: string) =>
  [...readFileSync(file, "utf8").matchAll(/<(?:Sub)?Component\s+id="([^"]+)"/g)].map(([, id]) => id);

/**
 * Scans directories for `.xml` components, pairing each with its sibling `.ts` implementation.
 *
 * @param sourceDirs One or more directories to scan recursively. Several are needed when a kit's
 *   components are spread over sibling folders (`cml/`, `src/`, …) whose only common parent is the
 *   package root — scanning that root would sweep in `dist/` and other kits' CML.
 * @param indexFile Destination module. Import paths are computed relative to it, so the generated
 *   file may live anywhere: beside the sources, one level up, or in a separate `src/`.
 * @param filter File-name glob (`*` only), matched against the basename: `*.demo.xml` indexes the
 *   gallery pages and nothing else. Without it every `.xml` is indexed **except** `*.demo.xml` —
 *   the two sets are disjoint by default, so a demo page can never leak into a component index.
 */
export function collectSources({
  sourceDirs,
  indexFile,
  filter,
}: {
  sourceDirs: string[];
  indexFile: string;
  filter?: string;
}): Source[] {
  const matches = filter ? globMatcher(filter) : null;
  const sources: Source[] = [];

  for (const sourceDir of sourceDirs) {
    mapDirectoryFiles(posix.resolve(sourceDir), (file, dir) => {
      const chunks = file.name.split(".");
      const ext = chunks.pop();
      if (ext !== "xml") return;
      if (matches ? !matches.test(file.name) : isDemoFile(file.name)) return;

      const base = chunks.join(".");
      const sourceFile = posix.join(sourceDir, dir, file.name);
      const serviceFile = `${posix.join(sourceDir, dir, base)}.ts`;
      const hasService = existsSync(serviceFile);
      sources.push({
        key: chunks.join("_"),
        name: file.name,
        xml: importSpecifier(indexFile, sourceFile),
        service: hasService ? importSpecifier(indexFile, `${sourceFile.slice(0, -4)}`) : undefined,
        stubOnly: hasService && componentIds(sourceFile).join() === base,
      });
    });
  }

  // One flat registry keyed by basename, so a name reused across source dirs would silently
  // shadow its twin. Fail loudly instead — the collision is a source bug, not an index bug.
  const seen = new Map<string, string>();
  for (const { key, xml } of sources) {
    const previous = seen.get(key);
    if (previous) throw new Error(`Duplicate CML component "${key}": ${previous} and ${xml}`);
    seen.set(key, xml);
  }

  // Sorted by file name (not key), matching the order a single recursive scan produced.
  return sources.sort((left, right) => left.name.localeCompare(right.name));
}
