import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFileContent } from "arrmatura-host/files";

const SCRIPT = `${import.meta.dir}/check-service-signatures.ts`;
const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A project in a temp dir: path → content. */
function tree(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "arrmatura-support-check-service-signatures-"));
  dirs.push(dir);
  for (const [path, content] of Object.entries(files)) writeFileContent(join(dir, path), content);
  return dir;
}

/** Runs the check in `cwd` on `arg`: its exit code and its output. */
function run(cwd: string, arg: string) {
  const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, SCRIPT, arg], { cwd });
  return { exitCode, out: `${stdout}${stderr}` };
}

const stub = (name: string, ...methods: string[]) =>
  `<Component id="${name}">\n  <Signature kind="service" purpose="p">\n${methods
    .map((id) => `    <Method id="${id}" args="x" description="d" />`)
    .join("\n")}\n  </Signature>\n</Component>\n`;

describe("check-service-signatures", () => {
  test("passes stubs that sign exactly their class's own public methods", () => {
    const dir = tree({
      "src/CartService.ts":
        "export class CartService {\n  #x = 1;\n  __init() {}\n  get total() { return 1; }\n  add() {}\n  async clear() {}\n}\n",
      "src/CartService.xml": stub("CartService", "add", "clear"),
      "src/services/index.ts": 'export { CartService } from "../CartService";\n',
      "src/cartTotal.ts": "export const cartTotal = () => 0;\n",
      "src/Card.xml": '<Component id="Card"><Signature purpose="a template" /></Component>\n',
    });
    expect(run(dir, "src")).toMatchObject({ exitCode: 0 });
  });

  test("fails on an unsigned or gone method, a stub without its class and a service without a stub", () => {
    const dir = tree({
      "client/shop/CartService.ts": "export class CartService {\n  add() {}\n  remove() {}\n}\n",
      "client/shop/CartService.xml": stub("CartService", "add", "empty"),
      "client/UserService.ts": "export class UserService extends Object {\n  load() {}\n}\n",
      "client/Lost.xml": stub("Lost", "go"),
      "client/MapService.ts": 'const motion = matchMedia("x");\nexport class MapService {}\n',
      "client/MapService.xml": stub("MapService"),
      "cml/App.xml": '<Component id="App"><Signature kind="service" purpose="p" /></Component>\n',
    });
    const { exitCode, out } = run(dir, "client");
    expect(exitCode).toBe(1);
    for (const line of [
      "client/Lost.xml: no Lost.ts beside it",
      "client/shop/CartService.xml: unsigned remove",
      "client/shop/CartService.xml: signs empty, which CartService lacks",
      "client/UserService.ts: no signature stub UserService.xml",
      "client/MapService.ts: does not import under bun (",
    ]) {
      expect(out).toContain(line);
    }
    expect(out).not.toContain("App");
  });

  test("fails on a stubbed class no module imports, a test's import aside", () => {
    const dir = tree({
      "src/services/BlendService.ts": "export class BlendService {\n  blend() {}\n}\n",
      "src/services/BlendService.xml": stub("BlendService", "blend"),
      "src/index.cml.ts": 'import BlendService from "./services/BlendService.xml";\nexport default { BlendService };\n',
      "src/test/blend.test.ts": 'import { BlendService } from "../services/BlendService";\n',
    });
    const failed = run(dir, "src");
    expect(failed.exitCode).toBe(1);
    expect(failed.out).toContain("src/services/BlendService.ts: no module imports it");
    writeFileContent(join(dir, "src/services/index.ts"), 'export { BlendService } from "./BlendService.ts";\n');
    expect(run(dir, "src")).toMatchObject({ exitCode: 0 });
  });

  test("asks for its dirs", () => {
    expect(run(tree({}), "")).toMatchObject({ exitCode: 1 });
  });
});
