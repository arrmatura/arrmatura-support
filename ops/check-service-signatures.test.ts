import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { writeFileContent } from "arrmatura-host/files";
import { tempTree } from "./impl/tempTree.ts";

const SCRIPT = `${import.meta.dir}/check-service-signatures.ts`;

/** A new git repo of `files`: the check reads the files git knows. */
function repo(files: Record<string, string>) {
  const cwd = tempTree(files);
  Bun.spawnSync(["git", "init", "-q"], { cwd });
  return cwd;
}

/** Runs the check in `cwd`: its exit code and its output. */
function run(cwd: string) {
  const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, SCRIPT], { cwd });
  return { exitCode, out: `${stdout}${stderr}` };
}

const stub = (name: string, ...methods: string[]) =>
  `<Component id="${name}">\n  <Signature kind="service" purpose="p">\n${methods
    .map((id) => `    <Method id="${id}" args="x" description="d" />`)
    .join("\n")}\n  </Signature>\n</Component>\n`;

describe("check-service-signatures", () => {
  test("passes stubs that sign exactly their class's own public methods", () => {
    const dir = repo({
      "src/CartService.ts":
        "export class CartService {\n  #x = 1;\n  __init() {}\n  get total() { return 1; }\n  add() {}\n  async clear() {}\n}\n",
      "src/CartService.xml": stub("CartService", "add", "clear"),
      "src/services/index.ts": 'export { CartService } from "../CartService";\n',
      "src/cartTotal.ts": "export const cartTotal = () => 0;\n",
      "src/Card.xml": '<Component id="Card"><Signature purpose="a template" /></Component>\n',
    });
    expect(run(dir)).toMatchObject({ exitCode: 0 });
  });

  test("fails on an unsigned or gone method, a stub without its class and a service without a stub", () => {
    const dir = repo({
      "client/shop/CartService.ts": "export class CartService {\n  add() {}\n  remove() {}\n}\n",
      "client/shop/CartService.xml": stub("CartService", "add", "empty"),
      "client/UserService.ts": "export class UserService extends Object {\n  load() {}\n}\n",
      "client/Lost.xml": stub("Lost", "go"),
      "client/MapService.ts": 'const motion = matchMedia("x");\nexport class MapService {}\n',
      "client/MapService.xml": stub("MapService"),
    });
    const { exitCode, out } = run(dir);
    expect(exitCode).toBe(1);
    for (const line of [
      "client/Lost.xml: no client/Lost.ts beside it",
      "client/shop/CartService.xml: unsigned remove",
      "client/shop/CartService.xml: signs empty, which CartService lacks",
      "client/UserService.ts: no signature stub UserService.xml",
      "client/MapService.ts: does not import under bun (",
    ]) {
      expect(out).toContain(line);
    }
  });

  test("fails on a stubbed class no module imports, a test's import aside", () => {
    const dir = repo({
      "src/services/BlendService.ts": "export class BlendService {\n  blend() {}\n}\n",
      "src/services/BlendService.xml": stub("BlendService", "blend"),
      "src/index.cml.ts": 'import BlendService from "./services/BlendService.xml";\nexport default { BlendService };\n',
      "src/test/blend.test.ts": 'import { BlendService } from "../services/BlendService";\n',
    });
    const failed = run(dir);
    expect(failed.exitCode).toBe(1);
    expect(failed.out).toContain("src/services/BlendService.ts: no module imports it");
    writeFileContent(join(dir, "src/services/index.ts"), 'export { BlendService } from "./BlendService.ts";\n');
    expect(run(dir)).toMatchObject({ exitCode: 0 });
  });

  test("leaves out private methods, abstract classes and server workers", () => {
    const dir = repo({
      "src/CartService.ts":
        "export class CartService {\n  add() {}\n  private async sum() {}\n  protected override tax() {}\n}\n",
      "src/CartService.xml": stub("CartService", "add"),
      "src/BaseService.ts": "export abstract class BaseService extends Object {\n  load() {}\n}\n",
      "server/MailService.ts": "export class MailService extends Object {\n  send() {}\n}\n",
      "src/index.ts": 'export { CartService } from "./CartService";\n',
    });
    expect(run(dir)).toMatchObject({ exitCode: 0 });
  });

  test("takes a hook signed as a prop, a `get<Name>` signed as a state and an inherited method", () => {
    const dir = repo({
      "src/Shop.ts": "export class Shop {\n  open() {}\n}\n",
      "src/CartService.ts":
        'import { Shop } from "./Shop";\nexport class CartService extends Shop {\n  onPay = () => {};\n  getTotal() {}\n}\n',
      "src/CartService.xml": stub("CartService", "open").replace(
        "  </Signature>",
        '    <Prop id="onPay" type="action" />\n    <State id="total" type="number" />\n  </Signature>'
      ),
      "src/index.ts": 'export { CartService } from "./CartService";\n',
    });
    expect(run(dir)).toMatchObject({ exitCode: 0 });
    writeFileContent(join(dir, "src/CartService.xml"), stub("CartService", "open"));
    expect(run(dir).out).toContain("src/CartService.xml: unsigned getTotal, onPay");
  });

  test("takes `<key>` from a class that answers any name, and from no other", () => {
    const open = "export class Store {\n  __getStateProperty(name: string) { return name; }\n}\n";
    const files = { "src/Store.xml": stub("Store", "x").replace('Method id="x"', 'State id="&lt;key&gt;"') };
    const index = { "src/index.ts": 'export { Store } from "./Store";\n' };
    expect(run(repo({ ...files, ...index, "src/Store.ts": open }))).toMatchObject({ exitCode: 0 });
    const closed = repo({ ...files, ...index, "src/Store.ts": "export class Store {}\n" });
    expect(run(closed).out).toContain("src/Store.xml: signs <key>, which Store lacks");
  });

  test("fails on a signed prop or state neither the class nor a base has", () => {
    const signed = (...ids: string[]) =>
      stub("CartService").replace(
        "  </Signature>",
        `${ids.map((id) => `    <State id="${id}" />\n`).join("")}  </Signature>`
      );
    const dir = repo({
      "src/Shop.ts": 'export class Shop {\n  declare city: string;\n  open = true;\n  town = "";\n}\n',
      "src/CartService.ts": `import { Shop } from "./Shop";
/** Once had an \`oldTotal\`. */
export class CartService extends Shop {
  declare items: string[];
  coupon?: string;
  constructor() {
    super();
    this.define({ "total(items,rate)": (list: string[], limit: number, step: number) => list.length * limit * step });
    for (const store of ["Food"]) this.define({ [\`all\${store}\`]: 1 });
  }
  protected define(_: object) {}
  protected up(_: object) {}
  get size() { return 1; }
  set filter(_: string) { const error = ""; this.up({ busy: true, error }); }
}
`,
      "src/CartService.xml": signed(
        ...["items", "coupon", "total", "rate", "size", "filter", "busy", "error", "all&lt;Store&gt;", "city", "open"]
      ),
      "src/index.ts": 'export { CartService } from "./CartService";\n',
    });
    expect(run(dir)).toMatchObject({ exitCode: 0 });
    writeFileContent(
      join(dir, "src/CartService.xml"),
      signed("items", "oldTotal", "limit", "any&lt;Store&gt;").replace(
        "<State",
        '<Prop id="gone" description="of ?id=" />\n    <State'
      )
    );
    expect(run(dir).out).toContain(
      "src/CartService.xml: signs any<Store>, gone, limit, oldTotal, which CartService lacks\n"
    );
  });
});
