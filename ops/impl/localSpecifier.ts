import { posix } from "node:path";

/** The top folder of a package-relative path: `client` for `client/bom/x.ts`, `""` for a root file. */
const topOf = (path: string) => (path.includes("/") ? path.split("/")[0] : "");

/**
 * The specifier `from` imports `target` with, both paths relative to their package root: relative
 * (`./x`, `../x`) while it stays inside `from`'s top folder, else `#<target>` through the package's
 * `"imports": { "#*": "./*" }` map. A target in `node_modules/<pkg>/` goes by the package's name (`<pkg>/…`);
 * one outside the package stays relative: `#` cannot reach it.
 * A `#` target must be the exact file, extension included: tsc and esbuild probe no extension and no
 * folder `index` for it.
 */
export function localSpecifier(from: string, target: string): string {
  const [source, goal] = [posix.normalize(from), posix.normalize(target)];
  const installed = goal.match(/(?:^|\/)node_modules\/((?:@[^/]+\/)?[^/]+\/.+)$/);
  if (installed) return installed[1];
  const rel = posix.relative(posix.dirname(source), goal);
  if (!rel.startsWith("../")) return `./${rel}`;
  if (goal.startsWith("../")) return rel;
  return topOf(source) && topOf(source) === topOf(goal) ? rel : `#${goal}`;
}
