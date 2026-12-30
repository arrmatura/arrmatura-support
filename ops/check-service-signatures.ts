// `arrmatura-support check-service-signatures` fails when a service's signature stub drifts from its class. It is one of
// the shared gates that `check` runs.
//
// A stub is `<Name>.xml` with `<Signature kind="service">` beside the class in `<Name>.ts`. It must sign each of the
// class's own public methods, arrow-function fields included: as `<Method id>`; a hook the template supplies, as
// `<Prop id>`; a `get<Name>()` the engine reads as a property, as `<State id="name">`. It may sign an inherited method
// too. A signed method, prop or state must be one the class or a base has: a member, a `declare`d field, a calculated
// property or what it depends on, or a key the class writes, as in `up({ busy })`. Private, protected, `#` and `__` methods, getters and setters are left out. Each
// `<Name>Service.ts` that declares `class <Name>Service extends` must have a stub, but for an abstract class, which no
// template mounts, and the workers of a top-level `server/`. The catalog, the vibe tools and a chat's prompt read the
// stubs, so a method missing there is one nobody can call. Each stubbed class must also be imported by some other module
// of the project (tests aside), as an app's services barrel does: `reindex` registers only the stub, a shell with no
// methods, so an unexported class fails only in the browser.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { listFiles } from "./impl/listFiles.ts";

const SERVICE_STUB = /<Signature\b[^>]*\bkind="service"/;
const SIGNED = /<(Method|Prop|State)\s[^>]*?\bid="([^"]+)"/g;
const SERVICE_FILE = /(^|\/)(\w+Service)\.ts$/;
const SKIPPED = /^server\/|(^|\/)(node_modules|dist|test)\/|\.test\.ts$/;
/** A class member's modifiers and name, at the class body's indent. */
const HIDDEN = /^ {2}(?:private|protected) (?:(?:static|abstract|override|readonly|async) )*(\w+)/gm;
const FIELD = /^ {2}(?:(?:public|private|protected|static|override|readonly|declare) )*(\w+)[?!]?(?::|;| =)/gm;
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

  const signed = [...stub.matchAll(SIGNED)].map(([, tag, id]) => ({
    tag,
    id: id.replaceAll("&lt;", "<").replaceAll("&gt;", ">"),
  }));
  const own = methodsOf(type, code);
  const isSigned = (method: string) => signed.some(({ tag, id }) => (tag === "State" ? getterOf(id) : id) === method);
  const unsigned = own.filter((method) => !isSigned(method));
  const names = namesOf(type);
  const hasMethod = (id: string) => own.includes(id) || id in type.prototype;
  const hasState = (id: string) => names.has(id.replace(/<\w+>$/, "<>")) || names.has(getterOf(id));
  const gone = signed.filter(({ tag, id }) => !(tag === "Method" ? hasMethod(id) : hasState(id))).map(({ id }) => id);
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

/**
 * The names a class and its bases can hold state under; `all<>` stands for each name an `all${store}` template makes.
 * A class prints as the code that runs, so no comment or type counts; the `declare`d fields that drops come from the
 * project's source.
 */
function namesOf(type: new () => object): Set<string> {
  const names = new Set<string>();
  const add = (text: string, pattern: RegExp) => {
    for (const [, name = "", dependencies = ""] of text.matchAll(pattern)) {
      for (const each of [name, ...dependencies.split(",")]) names.add(each.trim());
    }
  };
  for (let base = type; base !== Function.prototype; base = Object.getPrototypeOf(base)) {
    const code = String(base);
    for (const name of Object.getOwnPropertyNames(base.prototype)) names.add(name);
    add(code, /^ {2}(\w+)(?: =|;)/gm);
    add(code, /\bthis\.(\w+)/g);
    add(code, /\b(\w+): /g);
    for (const [literal] of code.matchAll(/\{[^{}()]*\}/g)) add(literal, /[{,]\s*(\w+)(?=\s*[,}])/g);
    add(code, /["'`]([\w$]+)\(([\w$, ]*)\)["'`]/g);
    add(code, /__define\w+\(\s*["'`](\w+)["'`]/g);
    for (const [, prefix] of code.matchAll(/`(\w+)\$\{\w+\}`/g)) names.add(`${prefix}<>`);
    add(modules.find(([, text]) => new RegExp(`\\bclass ${base.name}\\b`).test(text))?.[1] ?? "", FIELD);
  }
  return names;
}

/** The method the engine reads as the property `id`. */
function getterOf(id: string) {
  return `get${id[0]?.toUpperCase()}${id.slice(1)}`;
}

function listed(names: string[]) {
  return names.sort().join(", ");
}
