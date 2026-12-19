import { describe, expect, test } from "bun:test";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { runOp } from "./impl/runOp.ts";
import { tempTree } from "./impl/tempTree.ts";

const checkDeps = (cwd: string) => runOp("check-deps", cwd);

describe("check-deps", () => {
  test("fails on a library import the package does not list", async () => {
    const dir = tempTree({ "package.json": { name: "app" }, "src/a.ts": `import { isRecord } from "ultimus";` });
    const { code, stderr } = await checkDeps(dir);
    expect(code).toBe(1);
    expect(stderr).toContain(".: ultimus (src/a.ts)");
  });

  test("fails on a library an npm script runs from node_modules", async () => {
    const dir = tempTree({ "package.json": { name: "app", scripts: { vibe: "bun node_modules/vibetron/x.ts" } } });
    expect((await checkDeps(dir)).stderr).toContain("vibetron (package.json)");
  });

  test("passes when the package lists it, and ignores node_modules and non-library imports", async () => {
    const dir = tempTree({
      "package.json": { name: "app", devDependencies: { ultimus: "file://../ultimus" } },
      "src/a.ts": `import { isRecord } from "ultimus/x"; import { z } from "zod";`,
      "node_modules/dep/index.ts": `import { App } from "arrmatura";`,
    });
    expect((await checkDeps(dir)).code).toBe(0);
  });

  test("a workspace package sees its root's dependencies, and is checked on its own", async () => {
    const dir = tempTree({
      "package.json": { name: "root", workspaces: ["packages/*"], devDependencies: { ultimus: "*" } },
      "packages/web/package.json": { name: "web" },
      "packages/web/src/a.ts": `import { isRecord } from "ultimus"; import { App } from "arrmatura";`,
    });
    const { code, stderr } = await checkDeps(dir);
    expect(code).toBe(1);
    expect(stderr).toContain("packages/web: arrmatura (src/a.ts)");
    expect(stderr).not.toContain("ultimus");
  });

  test("fails on a listed library installed as a copy, not a link", async () => {
    const dir = tempTree({
      "package.json": { name: "app", devDependencies: { ultimus: "*", arrmatura: "*" } },
      "node_modules/ultimus/package.json": { name: "ultimus" },
    });
    mkdirSync(join(dir, "elsewhere"));
    symlinkSync(join(dir, "elsewhere"), join(dir, "node_modules/arrmatura"));
    const { code, stderr } = await checkDeps(dir);
    expect(code).toBe(1);
    expect(stderr).toContain(".: ultimus");
    expect(stderr).not.toContain("arrmatura");
  });

  test("fails on a lock key of a library the package does not list", async () => {
    const lock = { packages: { "": {}, "../libs/ultimus": {}, "../libs/arrmatura": {}, "node_modules/zod": {} } };
    const dir = tempTree({
      "package.json": { name: "app", devDependencies: { ultimus: "file://../libs/ultimus" } },
      "package-lock.json": lock,
    });
    const { code, stderr } = await checkDeps(dir);
    expect(code).toBe(1);
    expect(stderr).toContain(".: ../libs/arrmatura");
    expect(stderr).not.toContain("ultimus");
  });
});
