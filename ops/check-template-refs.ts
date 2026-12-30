// `arrmatura-support check-template-refs` fails when a template reads, writes or calls `@ref.name` and the service
// behind `ref` does not sign `name`: such a read is `null` with no error. It is one of the shared gates that `check`
// runs.
//
// The service is the tag that declares `Ref="ref"`: in the same component, else anywhere in the project, else in a
// template of a linked library. Its names are the ids of its signature stub (`check-service-signatures` keeps it equal
// to the class) and of its base classes' stubs. A `Ref` with no signed service behind it is left out: a `Fragment`, or
// one that only the app around a library declares. So is any name of a service that signs `<key>`, as `LocalStorage`.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listFiles } from "./impl/listFiles.ts";
import { signedOf } from "./impl/signedOf.ts";

const SKIPPED = /^server\/|(^|\/)(node_modules|dist|test)\//;
const COMMENT = /<!--[\s\S]*?-->/g;
const SIGNATURE = /<Signature\b(?:[^>]*\/>|[\s\S]*?<\/Signature>)/g;
const COMPONENT = /<Component\s[\s\S]*?<\/Component>/g;
const TAG = /<([A-Za-z][\w.-]*)((?:\s+[\w:.-]+(?:=(?:"[^"]*"|'[^']*'))?)*)\s*\/?>/g;
const READ = /@(\w+)\.(\w+)/g;

type Stub = { name: string; ids: string[]; base?: string };
/** The tags that declare each `Ref`. */
type Refs = Map<string, Set<string>>;

const project = readCml(".");
const libraries = linkedLibraries().map(readCml);
const stubs = [project, ...libraries].flatMap((cml) => cml.stubs);
const projectRefs = refsOf(project.templates.map(({ text }) => text));
const libraryRefs = refsOf(libraries.flatMap(({ templates }) => templates.map(({ text }) => text)));

const findings = project.templates.flatMap(({ file, text }) =>
  [...text.matchAll(COMPONENT)].flatMap(({ 0: body, index: start }) => {
    const ownRefs = refsOf([body]);
    return [...body.matchAll(READ)].flatMap(({ 0: read, 1: ref, 2: name, index }) => {
      const tags = [...(ownRefs.get(ref) ?? projectRefs.get(ref) ?? libraryRefs.get(ref) ?? [])];
      const services = tags.map((tag) => stubs.find((stub) => stub.name === tag));
      if (name === "This" || !tags.length || services.some((stub) => !stub || signs(stub, name))) return [];
      const line = text.slice(0, start + index).split("\n").length;
      return [`${file}:${line}: ${read} is not signed by ${tags.join(" or ")}`];
    });
  })
);
if (findings.length) {
  console.error(`❌ check-template-refs: ${findings.length} finding(s):\n   ${findings.join("\n   ")}`);
  process.exit(1);
}
console.log("✅ check-template-refs: every service signs what the templates read of it");

/** The checkouts linked in node_modules: the libraries whose CML an app mounts. */
function linkedLibraries(): string[] {
  if (!existsSync("node_modules")) return [];
  return readdirSync("node_modules", { withFileTypes: true })
    .filter((entry) => entry.isSymbolicLink())
    .map(({ name }) => join("node_modules", name));
}

/** The service stubs and the templates under `root`; a template's comments and signatures are blanked, its lines kept. */
function readCml(root: string) {
  const stubs: Stub[] = [];
  const templates: { file: string; text: string }[] = [];
  for (const file of listFiles(".", root).filter((path) => path.endsWith(".xml") && !SKIPPED.test(path))) {
    const text = readFileSync(join(root, file), "utf8");
    const ids = signedOf(text)?.map(({ id }) => id);
    if (ids) stubs.push({ ...classOf(join(root, file)), ids });
    else templates.push({ file, text: text.replace(COMMENT, blank).replace(SIGNATURE, blank) });
  }
  return { stubs, templates };
}

/** The class of the stub `file` and the one it extends, by the name its own module exports it under. */
function classOf(file: string): Pick<Stub, "name" | "base"> {
  const name = file.replace(/^.*\//, "").replace(/\.xml$/, "");
  const source = file.replace(/\.xml$/, ".ts");
  const code = existsSync(source) ? readFileSync(source, "utf8") : "";
  const base = new RegExp(`class ${name} extends (\\w+)`).exec(code)?.[1];
  return { name, base: new RegExp(`(\\w+) as ${base}\\b`).exec(code)?.[1] ?? base };
}

/** Whether `stub`, or the stub of a class it extends, signs `name`. */
function signs(stub: Stub, name: string): boolean {
  if (stub.ids.some((id) => (id.endsWith(">") ? isOfFamily(name, id.replace(/<.*/, "")) : id === name))) return true;
  const base = stubs.find((other) => other !== stub && other.name === stub.base);
  return base ? signs(base, name) : false;
}

function isOfFamily(name: string, prefix: string) {
  return name.startsWith(prefix) && name.length > prefix.length;
}

function refsOf(texts: string[]): Refs {
  const refs: Refs = new Map();
  for (const [, tag, attributes] of texts.flatMap((text) => [...text.matchAll(TAG)])) {
    const ref = /\sRef="(\w+)"/.exec(attributes)?.[1];
    if (ref) refs.set(ref, (refs.get(ref) ?? new Set()).add(tag));
  }
  return refs;
}

function blank(text: string) {
  return text.replace(/[^\n]/g, " ");
}
