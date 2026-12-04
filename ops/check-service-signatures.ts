// `arrmatura-support check-service-signatures <dirs>`, dirs comma-separated and relative to cwd: fail when a service's
// signature stub drifts from its class. A stub is `<Name>.xml` with `<Signature kind="service">` beside the class in
// `<Name>.ts`; it must sign, as `<Method id>`, exactly the class's own public methods (no constructor, no `__` hook,
// no getter or setter), and each `<Name>Service.ts` that declares `class <Name>Service extends` must have one. The
// catalog, the vibe tools and a chat's prompt read the stubs, so a method missing there is one nobody can call.
import { parseArgs } from "node:util";

const SERVICE_STUB = /<Signature\b[^>]*\bkind="service"/;
const METHOD_ID = /<Method\b[^>]*\bid="([^"]+)"/g;
const SERVICE_FILE = /(^|\/)(\w+Service)\.ts$/;

/** A class's own public methods: no constructor, no `__` hook, no getter or setter. */
const methodsOf = (type: { prototype: object }) =>
  Object.entries(Object.getOwnPropertyDescriptors(type.prototype))
    .filter(([name, { value }]) => typeof value === "function" && name !== "constructor" && !name.startsWith("__"))
    .map(([name]) => name);

const listed = (names: string[]) => names.sort().join(", ");

/** How the service stubs under `dir` drift from their classes, one line per finding; `[]` when none does. */
async function driftOf(dir: string): Promise<string[]> {
  const files = [...new Bun.Glob("**/*.{xml,ts}").scanSync({ cwd: dir })].filter((f) => !f.includes("node_modules"));
  files.sort();
  const drift: string[] = [];
  for (const file of files.filter((name) => name.endsWith(".xml"))) {
    const stub = await Bun.file(`${dir}/${file}`).text();
    if (!SERVICE_STUB.test(stub)) continue;
    const name = file.replace(/^.*\//, "").replace(/\.xml$/, "");
    const source = file.replace(/\.xml$/, ".ts");
    if (!files.includes(source)) {
      drift.push(`${file}: no ${source} beside it`);
      continue;
    }
    const module: Record<string, unknown> | Error = await import(`${dir}/${source}`).catch((error: unknown) =>
      error instanceof Error ? error : new Error(String(error))
    );
    if (module instanceof Error) {
      drift.push(`${source}: does not import under bun (${module.message}); move browser globals out of module scope`);
      continue;
    }
    const type = module[name] as { prototype: object } | undefined;
    if (typeof type !== "function") {
      drift.push(`${source}: exports no class ${name}`);
      continue;
    }
    const signed = [...stub.matchAll(METHOD_ID)].map((match) => match[1] as string);
    const own = methodsOf(type);
    const unsigned = own.filter((method) => !signed.includes(method));
    const gone = signed.filter((method) => !own.includes(method));
    if (unsigned.length) drift.push(`${file}: unsigned ${listed(unsigned)}`);
    if (gone.length) drift.push(`${file}: signs ${listed(gone)}, which ${name} lacks`);
  }
  for (const file of files) {
    const name = SERVICE_FILE.exec(file)?.[2];
    if (!name || file.includes("test/") || files.includes(file.replace(/\.ts$/, ".xml"))) continue;
    if (new RegExp(`class ${name} extends`).test(await Bun.file(`${dir}/${file}`).text())) {
      drift.push(`${file}: no signature stub ${name}.xml`);
    }
  }
  return drift;
}

const { positionals } = parseArgs({ allowPositionals: true });
const dirs = (positionals[0] ?? "").split(",").filter(Boolean);
if (!dirs.length) {
  console.error("❌ check-service-signatures: name the dirs to check, comma-separated: `check-service-signatures src`");
  process.exit(1);
}
const drift = (
  await Promise.all(dirs.map(async (dir) => (await driftOf(`${process.cwd()}/${dir}`)).map((line) => `${dir}/${line}`)))
).flat();
if (drift.length) {
  console.error(
    `❌ check-service-signatures: ${drift.length} stub(s) drift from their class:\n   ${drift.join("\n   ")}`
  );
  process.exit(1);
}
console.log(`✅ check-service-signatures: every service stub signs its class (${dirs.join(", ")})`);
