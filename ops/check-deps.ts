/// <reference types="node" />
// `arrmatura-support check-deps` fails when a package under the current directory imports a library of the libs
// folder (the one holding arrmatura-support, ~/Projects/libs) that it does not list. Such an import builds only on a
// stale link in node_modules: the next `npm install` prunes it, and the build fails with `Could not resolve`.
//
//   "check:deps": "arrmatura-support check-deps"
//
// A file belongs to its nearest package.json. A package counts as listing what it names in `dependencies`,
// `devDependencies` or `peerDependencies`, and what every package around it does: a workspace package
// sees its root's. A library run from `node_modules/<lib>/` in an npm script counts as an import.
//
// It also fails when a listed library sits in node_modules as a copy, not a link to its checkout (`npm install`
// put a published copy there: run `npm run postinstall`), and when a package-lock.json key `../libs/<lib>` names
// a library no package lists (a dropped `file:` dependency: drop the key, then `npm install`).

import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Folders that hold no source of the package: installed, built, or another tool's. */
const SKIP = new Set(["node_modules", "dist", "www", ".git", ".tmp", "graphify-out", "coverage"]);
const SOURCE = /\.(ts|tsx|js|mjs)$/;

const libsDir = dirname(fileURLToPath(new URL("..", import.meta.url)));
const top = resolve(process.cwd());

type Package = { name?: string; scripts?: Record<string, string> } & Record<string, unknown>;
const readPackage = (dir: string): Package | undefined => {
  const file = join(dir, "package.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined;
};

const libs = readdirSync(libsDir)
  .map((dir) => readPackage(join(libsDir, dir))?.name)
  .filter((name): name is string => Boolean(name));
const names = libs.join("|");
const IMPORT = new RegExp(`(?:from\\s+|import\\(\\s*|require\\(\\s*)["'](${names})(?:/[^"']*)?["']`, "g");
const SCRIPT_PATH = new RegExp(`node_modules/(${names})/`, "g");

/** The libraries `dir`'s package may import: its own name, what it lists, and what the packages around it list. */
const listed = (dir: string): Set<string> => {
  const pkg = readPackage(dir) ?? {};
  const own = ["dependencies", "devDependencies", "peerDependencies"].flatMap((key) =>
    Object.keys((pkg[key] as Record<string, string> | undefined) ?? {})
  );
  const parent = dirname(dir);
  // Up to the projects folder: a package.json above it (in the home folder) is no project's.
  const outer = parent !== dir && [top, dirname(libsDir)].some((root) => parent.startsWith(root)) ? listed(parent) : [];
  return new Set([...(pkg.name ? [pkg.name] : []), ...own, ...outer]);
};

/** Each package under `top` with the libraries it uses, each with the first file that uses it. */
const uses = new Map<string, Map<string, string>>();
const use = (pkgDir: string, lib: string, where: string) => {
  const libsUsed = uses.get(pkgDir) ?? new Map<string, string>();
  if (!libsUsed.has(lib)) libsUsed.set(lib, where);
  uses.set(pkgDir, libsUsed);
};

/** Every package under `top`. */
const packages: string[] = [];

function walk(dir: string, pkgDir: string) {
  const pkg = readPackage(dir);
  const owner = pkg ? dir : pkgDir;
  if (pkg) packages.push(dir);
  for (const match of JSON.stringify(pkg?.scripts ?? {}).matchAll(SCRIPT_PATH)) use(owner, match[1], "package.json");
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) walk(path, owner);
    else if (entry.isFile() && SOURCE.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      for (const match of readFileSync(path, "utf8").matchAll(IMPORT)) use(owner, match[1], relative(owner, path));
    }
  }
}

walk(top, top);

const missing = [...uses].flatMap(([pkgDir, libsUsed]) => {
  const have = listed(pkgDir);
  return [...libsUsed].filter(([lib]) => !have.has(lib)).map(([lib, where]) => ({ pkgDir, lib, where }));
});

const copies = packages.flatMap((pkgDir) =>
  [...listed(pkgDir)]
    .filter((lib) => libs.includes(lib))
    .filter(
      (lib) => lstatSync(join(pkgDir, "node_modules", lib), { throwIfNoEntry: false })?.isSymbolicLink() === false
    )
    .map((lib) => ({ pkgDir, lib }))
);

const LOCK_KEY = /^(?:\.\.\/)+libs\/([^/]+)$/;
const orphans = packages.flatMap((pkgDir) => {
  const file = join(pkgDir, "package-lock.json");
  if (!existsSync(file)) return [];
  const lock: { packages?: Record<string, unknown> } = JSON.parse(readFileSync(file, "utf8"));
  const have = new Set(packages.filter((dir) => dir.startsWith(pkgDir)).flatMap((dir) => [...listed(dir)]));
  return Object.keys(lock.packages ?? {})
    .filter((key) => {
      const lib = LOCK_KEY.exec(key)?.[1];
      return lib !== undefined && !have.has(lib);
    })
    .map((key) => ({ pkgDir, key }));
});

const at = (pkgDir: string) => relative(top, pkgDir) || ".";
if (missing.length) {
  console.error(`❌ check-deps: ${missing.length} library import(s) not listed in package.json:`);
  for (const { pkgDir, lib, where } of missing) console.error(`   ${at(pkgDir)}: ${lib} (${where})`);
}
if (copies.length) {
  console.error(
    `❌ check-deps: ${copies.length} library(s) in node_modules are copies, not links: run npm run postinstall`
  );
  for (const { pkgDir, lib } of copies) console.error(`   ${at(pkgDir)}: ${lib}`);
}
if (orphans.length) {
  console.error(
    `❌ check-deps: ${orphans.length} package-lock.json key(s) name an unlisted library: drop them, then npm install`
  );
  for (const { pkgDir, key } of orphans) console.error(`   ${at(pkgDir)}: ${key}`);
}
if (missing.length || copies.length || orphans.length) process.exit(1);

console.log(
  `✅ check-deps: every library import is listed, linked and locked (${uses.size} package(s) import libraries)`
);
