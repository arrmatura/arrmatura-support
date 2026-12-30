// `arrmatura-support check-service-signatures` fails when a service's signature stub drifts from its class. It is one of
// the shared gates that `check` runs.
//
// A stub is `<Name>.xml` with `<Signature kind="service">` beside the class in `<Name>.ts`. It must sign each of the
// class's own public methods, arrow-function fields included: as `<Method id>`; a hook the template supplies, as
// `<Prop id>`; a `get<Name>()` the engine reads as a property, as `<State id="name">`. It may sign an inherited method
// too, but none the class lacks. Private, protected, `#` and `__` methods, getters and setters are left out. Each
// `<Name>Service.ts` that declares `class <Name>Service extends` must have a stub, but for an abstract class, which no
// template mounts, and the workers of a top-level `server/`. The catalog, the vibe tools and a chat's prompt read the
// stubs, so a method missing there is one nobody can call. Each stubbed class must also be imported by some other module
// of the project (tests aside), as an app's services barrel does: `reindex` registers only the stub, a shell with no
// methods, so an unexported class fails only in the browser.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { listFiles } from "./impl/listFiles.ts";

const SERVICE_STUB = /<Signature\b[^>]*\bkind="service"/;
const SIGNED = /<(Method|Prop|State)\b[^>]*\bid="([^"]+)"/g;
const SERVICE_FILE = /(^|\/)(\w+Service)\.ts$/;
const SKIPPED = /^server\/|(^|\/)(node_modules|dist|test)\/|\.test\.ts$/;
/** A class member's modifiers and name, at the class body's indent. */
const HIDDEN = /^ {2}(?:private|protected) (?:(?:static|abstract|override|readonly|async) )*(\w+)/gm;
const ARROW_FIELD = /^ {2}(?:(?:public|override|readonly) )*(\w+) = (?:async )?(?:\([^)]*\)(?:: [^=]+)?|\w+) =>/gm;

const files = listFiles(".").filter((file) => /\.(ts|xml)$/.test(file) && !SKIPPED.test(file));
const texts = new Map(files.sort().map((file) => [file, readFileSync(file, "utf8")]));
const modules = [...texts].filter(([file]) => file.endsWith(".ts"));

const drift = (await Promise.all([...texts].map(([file, text]) => driftOf(file, text)))).flat();
if (drift.length) {
  console.error(`❌ check-service-signatures: ${drift.length} finding(s):\n   ${drift.join("\n   ")}`);
  process.exit(1);
}
console.log("✅ check-service-signatures: every service stub signs its class");

/** How the service of `file`, a stub or a class, drifts: one line per finding, `[]` when it does not. */
async function driftOf(file: string, text: string): Promise<string[]> {
  if (file.endsWith(".xml")) return SERVICE_STUB.test(text) ? stubDriftOf(file, text) : [];
  const name = SERVICE_FILE.exec(file)?.[2];
  if (!name || texts.has(file.replace(/\.ts$/, ".xml"))) return [];
  return new RegExp(`(?<!abstract )class ${name} extends`).test(text) ? [`${file}: no signature stub ${name}.xml`] : [];
}

async function stubDriftOf(file: string, stub: string): Promise<string[]> {
  const name = file.replace(/^.*\//, "").replace(/\.xml$/, "");
  const source = file.replace(/\.xml$/, ".ts");
  const code = texts.get(source);
  if (code === undefined) return [`${file}: no ${source} beside it`];

  const module: Record<string, unknown> | Error = await import(resolve(source)).catch((error: unknown) =>
    error instanceof Error ? error : new Error(String(error))
  );
  if (module instanceof Error) {
    return [`${source}: does not import under bun (${module.message}); move browser globals out of module scope`];
  }
  const type = module[name] as (new () => object) | undefined;
  if (typeof type !== "function") return [`${source}: exports no class ${name}`];

  const signed = [...stub.matchAll(SIGNED)].map(([, tag, id]) => ({ tag, id }));
  const own = methodsOf(type, code);
  const isSigned = (method: string) =>
    signed.some(({ tag, id }) => (tag === "State" ? `get${id[0]?.toUpperCase()}${id.slice(1)}` : id) === method);
  const unsigned = own.filter((method) => !isSigned(method));
  const gone = signed
    .filter(({ tag, id }) => tag === "Method" && !own.includes(id) && !(id in type.prototype))
    .map(({ id }) => id);
  const specifier = new RegExp(`from\\s+["'][^"']*/${name}(\\.ts)?["']`);
  const isImported = modules.some(([path, text]) => path !== source && specifier.test(text));
  return [
    ...(unsigned.length ? [`${file}: unsigned ${listed(unsigned)}`] : []),
    ...(gone.length ? [`${file}: signs ${listed(gone)}, which ${name} lacks`] : []),
    ...(isImported
      ? []
      : [`${source}: no module imports it, so only the stub registers; export ${name} from the services barrel`]),
  ];
}

/** A class's own public methods, by its prototype and its source `code`: only the source tells a private one. */
function methodsOf(type: { prototype: object }, code: string): string[] {
  const hidden = new Set([...code.matchAll(HIDDEN)].map((match) => match[1]));
  const declared = Object.entries(Object.getOwnPropertyDescriptors(type.prototype))
    .filter(([name, { value }]) => typeof value === "function" && name !== "constructor")
    .map(([name]) => name);
  const arrows = [...code.matchAll(ARROW_FIELD)].map((match) => match[1]);
  return [...declared, ...arrows].filter((name) => !name.startsWith("__") && !hidden.has(name));
}

function listed(names: string[]) {
  return names.sort().join(", ");
}
