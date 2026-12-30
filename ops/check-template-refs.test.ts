import { describe, expect, test } from "bun:test";
import { mkdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { runOp } from "./impl/runOp.ts";
import { tempTree } from "./impl/tempTree.ts";

/** A new git repo of `files`, with each of `libs`, a repo too, linked in its node_modules. */
function repo(files: Record<string, string>, libs: Record<string, string> = {}) {
  const cwd = tempTree(files);
  Bun.spawnSync(["git", "init", "-q"], { cwd });
  mkdirSync(join(cwd, "node_modules"));
  for (const [name, lib] of Object.entries(libs)) symlinkSync(lib, join(cwd, "node_modules", name));
  return cwd;
}

const stub = (name: string, ...ids: string[]) =>
  `<Component id="${name}">\n  <Signature kind="service" purpose="Read as @cart.gone">\n${ids
    .map((id) => `    <State id="${id}" description="of ?id=" />`)
    .join("\n")}\n  </Signature>\n</Component>\n`;

const template = (id: string, body: string) => `<Component id="${id}">\n${body}\n</Component>\n`;

describe("check-template-refs", () => {
  test("fails on each read, write and call of a name the service does not sign, with its line", async () => {
    const cwd = repo({
      "src/CartService.xml": stub("CartService", "items", "add"),
      "cml/App.xml": template("App", `  <CartService\n    Ref="cart"\n    label="a > b" />\n  <!-- @cart.old -->`),
      "cml/Page.xml": template(
        "Page",
        `  <Signature purpose="Shows @cart.gone" />\n  <Row data="{@cart.items}" click="-> @cart.add(it); @cart.open = true" />\n  <Row If="@cart.itmes" text="{@cart.This}" />`
      ),
    });
    const { code, stderr } = await runOp("check-template-refs", cwd);
    expect(stderr).toBe(
      "❌ check-template-refs: 2 finding(s):\n   cml/Page.xml:3: @cart.open is not signed by CartService\n   cml/Page.xml:4: @cart.itmes is not signed by CartService\n"
    );
    expect(code).toBe(1);
  });

  test("reads a library's stubs, its base's too, a family of names and an open store", async () => {
    const kit = repo({
      "src/DocsService.xml": stub("DocsService", "text"),
      "src/DbService.xml": stub("DbService", "all&lt;Store&gt;"),
      "src/Store.xml": stub("Store", "&lt;key&gt;"),
      "cml/Table.xml": template("Table", '  <DbService Ref="rows" />'),
    });
    const files = {
      "src/DocsService.ts":
        'import { DocsService as Base } from "kit";\nexport class DocsService extends Base {\n  declare views: number;\n}\n',
      "src/DocsService.xml": stub("DocsService", "views"),
      "cml/App.xml": template("App", '  <DocsService Ref="docs" />\n  <DbService Ref="db" />\n  <Store Ref="store" />'),
      "cml/Page.xml": template("Page", "  {@docs.text} {@docs.views} {@db.allFood} {@store.anyKey} {@rows.allFood}"),
    };
    expect(await runOp("check-template-refs", repo(files, { kit }))).toMatchObject({ code: 0 });
    const bad = { ...files, "cml/Page.xml": template("Page", "  {@docs.txt} {@db.food} {@db.all} {@rows.food}") };
    expect((await runOp("check-template-refs", repo(bad, { kit }))).stderr).toContain("4 finding(s)");
  });

  test("takes the service of the template's own Ref first, and leaves out what is no signed service", async () => {
    const cwd = repo({
      "src/AService.xml": stub("AService", "a"),
      "src/BService.xml": stub("BService", "b"),
      "cml/A.xml": template("A", '  <AService Ref="ctrl" />\n  {@ctrl.b}'),
      "cml/B.xml": template("B", '  <BService Ref="ctrl" />\n  {@ctrl.b}'),
      "cml/C.xml": template("C", '  {@ctrl.a} {@ctrl.b}\n  <Fragment Ref="open" />\n  {@open.data} {@host.any}'),
    });
    const { stderr } = await runOp("check-template-refs", cwd);
    expect(stderr).toContain("1 finding(s):\n   cml/A.xml:3: @ctrl.b is not signed by AService\n");
  });

  test("fails on a Ref nothing declares in an app, a bare one too, and not in a library", async () => {
    const files = {
      "cml/App.xml": template("App", '  <Fragment Ref="open" />\n  <!-- @old.data -->\n  {@open.data}'),
      "cml/Page.xml": template(
        "Page",
        `  <Row If="!@refs.items" db="@db" />\n  <Row click="-> @cart.add(it)" text="{@open.data}" />\n  {@rows.all} {@this.uid} {@gone.x}`
      ),
    };
    const kit = repo({ "cml/Table.xml": template("Table", '  <Fragment Ref="rows" />') });
    const app = await runOp("check-template-refs", repo({ ...files, "www/index.html": "<html></html>" }, { kit }));
    expect(app.stderr).toBe(
      [
        "❌ check-template-refs: 4 finding(s):",
        'cml/Page.xml:2: @refs.items: nothing declares Ref="refs"',
        'cml/Page.xml:2: @db: nothing declares Ref="db"',
        'cml/Page.xml:3: @cart.add: nothing declares Ref="cart"',
        'cml/Page.xml:4: @gone.x: nothing declares Ref="gone"\n',
      ].join("\n   ")
    );
    expect(app.code).toBe(1);
    expect(await runOp("check-template-refs", repo(files, { kit }))).toMatchObject({ code: 0 });
  });

  test("leaves out plain text, which the engine does not compile", async () => {
    const body = `  <Input placeholder="name@example.org" hint="Reads \`@cart.items\`" class="@container p-1" />\n  ada@example.org`;
    const cwd = repo({ "www/index.html": "<html></html>", "cml/App.xml": template("App", body) });
    expect(await runOp("check-template-refs", cwd)).toMatchObject({ code: 0 });
  });
});
