import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFileContent } from "arrmatura-host/files";
import { localSpecifier } from "./impl/localSpecifier.ts";

const SCRIPT = `${import.meta.dir}/check-imports.ts`;
const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A project in a temp git repo: path → content, a package.json given as an object. */
function tree(files: Record<string, string | object>) {
  const dir = mkdtempSync(join(tmpdir(), "arrmatura-support-check-imports-"));
  dirs.push(dir);
  for (const [path, content] of Object.entries(files)) {
    writeFileContent(join(dir, path), typeof content === "string" ? content : JSON.stringify(content));
  }
  Bun.spawnSync(["git", "init", "-q"], { cwd: dir });
  return dir;
}

/** Runs the script as `arrmatura-support check-imports` does, in `cwd`. */
async function check(cwd: string, ...args: string[]) {
  const child = Bun.spawn([process.execPath, SCRIPT, ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { code, stdout, stderr };
}

/** An import line of `spec`, built so this file's own text holds no path for the check to read. */
const imp = (spec: string) => `import { x } from "${spec}";\n`;
const MAP = { "#*": "./*" };

describe("localSpecifier", () => {
  test("stays relative inside the top folder, goes through # across folders", () => {
    expect(localSpecifier("client/bom/a.ts", "client/bom/b.ts")).toBe("./b.ts");
    expect(localSpecifier("client/bom/a.ts", "client/cml/B.xml")).toBe("../cml/B.xml");
    expect(localSpecifier("./client/index.cml.ts", "cml/B.xml")).toBe("#cml/B.xml");
    expect(localSpecifier("server/a.ts", "utils/index.ts")).toBe("#utils/index.ts");
    expect(localSpecifier("index.ts", "client/a.ts")).toBe("./client/a.ts");
  });

  test("names a target in node_modules by its package", () => {
    expect(localSpecifier("src/index-cml.ts", "node_modules/lib/modules/A.demo.xml")).toBe("lib/modules/A.demo.xml");
    expect(localSpecifier("src/a.ts", "node_modules/@scope/lib/b.ts")).toBe("@scope/lib/b.ts");
  });

  test("keeps a target outside the package relative", () => {
    expect(localSpecifier("src/index-cml.ts", "../modules/A.xml")).toBe("../../modules/A.xml");
  });
});

describe("check-imports", () => {
  test("passes on relative imports inside a top folder and # imports across them", async () => {
    const dir = tree({
      "package.json": { name: "app", imports: MAP },
      "client/bom/a.ts": imp("../cml/b") + imp("#server/c.ts") + imp("./d"),
      "client/cml/b.ts": "",
      "client/bom/d.ts": "",
      "server/c.ts": "",
      "bin/run.ts": `#!/usr/bin/env bun\n${imp("./c")}`,
      "bin/c.ts": "",
    });
    const { code, stdout } = await check(dir);
    expect(code).toBe(0);
    expect(stdout).toContain("every relative import names a file in its top folder");
  });

  test("fails on a relative import that leaves its top folder, and --fix rewrites it with the map", async () => {
    const dir = tree({
      "package.json": { name: "app", type: "module", scripts: {} },
      "client/a.ts": `${imp("../server/c")}vi.mock("../utils");\n`,
      "server/c.ts": "",
      "utils/index.ts": "",
    });
    const failed = await check(dir);
    expect(failed.code).toBe(1);
    expect(failed.stderr).toContain("client/a.ts:1 ../server/c → #server/c.ts (leaves its top folder)");
    expect(failed.stderr).toContain("client/a.ts:2 ../utils → #utils/index.ts");

    expect((await check(dir, "--fix")).code).toBe(0);
    expect(readFileSync(join(dir, "client/a.ts"), "utf8")).toBe(
      `${imp("#server/c.ts")}vi.mock("${"#"}utils/index.ts");\n`
    );
    const pkg = readFileSync(join(dir, "package.json"), "utf8");
    expect(Object.keys(JSON.parse(pkg))).toEqual(["name", "type", "imports", "scripts"]);
    expect((await check(dir)).code).toBe(0);
  });

  test("fails on a # import that names no file", async () => {
    const dir = tree({
      "package.json": { name: "app", imports: MAP },
      "client/index.cml.ts": imp("#cml/Gone.xml"),
    });
    const { code, stderr } = await check(dir, "--fix");
    expect(code).toBe(1);
    expect(stderr).toContain("client/index.cml.ts:1 #cml/Gone.xml (names no file)");
  });

  test("fails on a relative import that names no file, and reads a path with a query without it", async () => {
    const dir = tree({
      "package.json": { name: "app", imports: MAP },
      "client/a.ts": `${imp("./gone") + imp("../server/moved") + imp("./b.css?raw") + imp("./lost.css?raw")}const fixture = 'import "./fixture";';
// import "./comment";
`,
      "client/b.css": "",
    });
    const { code, stderr } = await check(dir, "--fix");
    expect(code).toBe(1);
    expect(stderr).toContain("client/a.ts:1 ./gone (names no file)");
    expect(stderr).toContain("client/a.ts:2 ../server/moved (names no file)");
    expect(stderr).not.toContain("client/a.ts:3");
    expect(stderr).toContain("client/a.ts:4 ./lost.css?raw (names no file)");
    expect(stderr).not.toContain("fixture");
    expect(stderr).not.toContain("comment");
  });

  test("fails on a relative import that leaves its package, which --fix cannot rewrite", async () => {
    const dir = tree({
      "package.json": { name: "app" },
      "server/api.ts": "",
      "functions/package.json": { name: "functions" },
      "functions/index.ts": imp("../server/api"),
    });
    const { code, stderr } = await check(dir, "--fix");
    expect(code).toBe(1);
    expect(stderr).toContain("functions/index.ts:1 ../server/api (leaves the package: import it by name)");
  });

  test("fails on a relative import into node_modules, which --fix cannot rewrite", async () => {
    const dir = tree({
      "package.json": { name: "app" },
      "node_modules/lib/core.js": "",
      "client/a.ts": imp("../node_modules/lib/core.js"),
    });
    const { code, stderr } = await check(dir, "--fix");
    expect(code).toBe(1);
    expect(stderr).toContain("client/a.ts:1 ../node_modules/lib/core.js (leaves the package: import it by name)");
  });

  test("fails on an imports map other than #*, and --fix replaces it", async () => {
    const dir = tree({
      "package.json": { name: "app", imports: { "#utils": "./utils/index.ts" } },
      "utils/index.ts": "",
    });
    expect((await check(dir)).stderr).toContain('package.json:1 {"#utils":"./utils/index.ts"} → {"#*":"./*"}');
    expect((await check(dir, "--fix")).code).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).imports).toEqual(MAP);
  });
});
