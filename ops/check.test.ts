import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { runOp } from "./impl/runOp.ts";
import { tempTree } from "./impl/tempTree.ts";

/** The folder that holds `libs/`: the path `check-paths` lets no file name. */
const WORKSPACE = join(import.meta.dir, "../../..");

/** Runs `check` in a new git repo of `files`. */
function check(files: Record<string, string | object>, ...args: string[]) {
  const cwd = tempTree(files);
  Bun.spawnSync(["git", "init", "-q"], { cwd });
  return runOp("check", cwd, ...args);
}

/** An import line of `spec`, built so this file's own text holds no path for `check-imports` to read. */
const imp = (spec: string) => `import { x } from "${spec}";\n`;
const PKG = { name: "app", imports: { "#*": "./*" } };

/** One violation per shared gate. */
const VIOLATIONS: Record<string, Record<string, string | object>> = {
  "check-deps": { "src/index.ts": `import { isEmpty } from "${"ultimus"}";\n` },
  "check-folder-structure": {
    "src/index.ts": 'export * from "./a";\n',
    "src/a.ts": 'import { b } from "./b";\nexport const a = () => b();\n',
    "src/c.ts": 'import { b } from "./b";\nexport const c = () => b();\n',
    "src/b.ts": "export const b = () => 1;\n",
  },
  "check-imports": { "client/a.ts": imp("../server/b"), "server/b.ts": "export const x = 1;\n" },
  "check-paths": { "docs/a.md": WORKSPACE },
  "check-app-root": { "www/index.html": '<body></body><script src="/dist/index.js" type="module"></script>' },
  "check-service-signatures": { "client/CartService.ts": "export class CartService extends Object {}\n" },
  "check-template-refs": {
    "src/Cart.ts": "export class Cart {}\n",
    "src/Cart.xml": '<Component id="Cart"><Signature kind="service" /></Component>',
    "src/index.ts": 'export { Cart } from "./Cart";\n',
    "cml/App.xml": '<Component id="App"><Cart Ref="cart" />{@cart.items}</Component>',
  },
};

describe("check", () => {
  test("passes a project with no violation", async () => {
    const { code, stdout } = await check({ "package.json": PKG, "src/index.ts": "export const x = 1;\n" });
    expect(stdout).toContain("all 7 shared gates pass");
    expect(code).toBe(0);
  });

  test.each(Object.keys(VIOLATIONS))("fails on a violation of %s alone", async (gate) => {
    const { code, stderr } = await check({ "package.json": PKG, ...VIOLATIONS[gate] });
    expect(stderr).toContain(`1 of 7 shared gates failed: ${gate}\n`);
    expect(code).toBe(1);
  });

  test("runs every gate when one fails", async () => {
    const files = { "package.json": PKG, ...VIOLATIONS["check-paths"], ...VIOLATIONS["check-app-root"] };
    expect((await check(files)).stderr).toContain("2 of 7 shared gates failed: check-paths, check-app-root\n");
  });

  test("--except leaves a file out of check-paths, --tooling lets a package import its project", async () => {
    const files = {
      "package.json": PKG,
      ...VIOLATIONS["check-paths"],
      "server/b.ts": "export const x = 1;\n",
      "seed/package.json": { name: "seed" },
      "seed/a.ts": imp("../server/b.ts"),
    };
    expect((await check(files)).stderr).toContain("failed: check-imports, check-paths\n");
    expect((await check(files, "--tooling", "seed", "--except", "docs/a.md")).code).toBe(0);
  });

  test("refuses an unknown option", async () => {
    expect((await check({ "package.json": PKG }, "--skip")).code).not.toBe(0);
  });
});
