// `arrmatura-support check-template-refs` fails when a template reads, writes or calls `@ref.name` and the service
// behind `ref` does not sign `name`, or, in an app, when nothing declares `Ref="ref"`: such a read is `null`, and only
// an undeclared `Ref` logs it, at run time. It is one of the shared gates that `check` runs.
//
// The service is the tag that declares `Ref="ref"`: in the same component, else anywhere in the project, else in a
// template of a linked library. Its names are the ids of its signature stub (`check-service-signatures` keeps it equal
// to the class) and of its base classes' stubs. A `Ref` with no signed service behind it, as a `Fragment`, may hold any
// name, and so may a service that signs `<key>`, as `LocalStorage`. A project with a page in `www/` is an app; any
// other is a library, whose templates may read a `Ref` that the app around them declares.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { listFiles } from "./impl/listFiles.ts";
import { signedOf } from "./impl/signedOf.ts";

const SKIPPED = /^server\/|(^|\/)(node_modules|dist|test)\//;
const COMMENT = /<!--[\s\S]*?-->/g;
const SIGNATURE = /<Signature\b(?:[^>]*\/>|[\s\S]*?<\/Signature>)/g;
const COMPONENT = /<Component\s[\s\S]*?<\/Component>/g;
const TAG = /<([A-Za-z][\w.-]*)((?:\s+[\w:.-]+(?:=(?:"[^"]*"|'[^']*'))?)*)\s*\/?>/g;
/** `@ref.name` in an expression, or an attribute that is `@ref` alone: the service itself. `@this` is the element. */
const READ = /@(?![Tt]his\b)(?:(\w+)\.(\w+)|(?<==["']@)(\w+)(?=["']))/g;
/** An attribute with its value, or the text between two tags. */
const PIECE = /([\w:.-]+)=("[^"]*"|'[^']*')|>[^<]+/g;
/** The pieces the engine compiles as an expression (`compileAttribute` in arrmatura): any other is plain text. */
const COMPILED = /\{|^(?:[\w:.-]+=["']|>)\s*(?:@|->|-&gt;)|^(?:If|Each|Props|of|data-[\w-]+)=/;

type Stub = { name: string; ids: string[]; base?: string };
/** The tags that declare each `Ref`. */
type Refs = Map<string, Set<string>>;

const isApp = listFiles("www").some((file) => file.endsWith(".html"));
const project = readCml(".");
const libraries = linkedLibraries().map(readCml);
const stubs = [project, ...libraries].flatMap((cml) => cml.stubs);
const projectRefs = refsOf(project.templates.map(({ text }) => text));
const libraryRefs = refsOf(libraries.flatMap(({ templates }) => templates.map(({ text }) => text)));

const findings = project.templates.flatMap(({ file, text }) =>
  [...text.matchAll(COMPONENT)].flatMap(({ 0: body, index: start }) => {
    const ownRefs = refsOf([body]);
    return [...withoutPlainText(body).matchAll(READ)].flatMap(({ 0: read, 1: owner, 2: name, 3: bare, index }) => {
      const ref = owner ?? bare;
      const tags = [...(ownRefs.get(ref) ?? projectRefs.get(ref) ?? libraryRefs.get(ref) ?? [])];
      const at = `${file}:${text.slice(0, start + index).split("\n").length}: ${read}`;
      if (!tags.length) return isApp ? [`${at}: nothing declares Ref="${ref}"`] : [];
      const services = tags.map((tag) => stubs.find((stub) => stub.name === tag));
      if (bare || name === "This" || services.some((stub) => !stub || signs(stub, name))) return [];
      return [`${at} is not signed by ${tags.join(" or ")}`];
    });
  })
);
if (findings.length) {
  console.error(`❌ check-template-refs: ${findings.length} finding(s):\n   ${findings.join("\n   ")}`);
  process.exit(1);
}
console.log("✅ check-template-refs: every Ref the templates read is declared, and its service signs the name");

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

/** `body` with each piece the engine does not compile blanked: an email address there is no `Ref`. */
function withoutPlainText(body: string) {
  return body.replace(PIECE, (piece) => (COMPILED.test(piece) ? piece : blank(piece)));
}

function blank(text: string) {
  return text.replace(/[^\n]/g, " ");
}
