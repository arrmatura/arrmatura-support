import { describe, expect, test } from "bun:test";
import { runOp } from "./impl/runOp.ts";
import { tempTree } from "./impl/tempTree.ts";

const checkAppRoot = (cwd: string) => runOp("check-app-root", cwd);

const BUNDLE = '<script src="/dist/index.js" type="module"></script>';

describe("check-app-root", () => {
  test("passes a page that loads the bundle into #app", async () => {
    const dir = tempTree({ "www/index.html": `<body><div id="app" class="flex"></div></body>${BUNDLE}` });
    expect(await checkAppRoot(dir)).toMatchObject({ code: 0, stderr: "" });
  });

  test("fails a page that loads the bundle with no #app, naming it", async () => {
    const dir = tempTree({ "www/app.html": `<body class="flex"></body>${BUNDLE}`, "www/index.html": "<body></body>" });
    const { code, stderr } = await checkAppRoot(dir);
    expect(code).toBe(1);
    expect(stderr).toContain("www/app.html");
    expect(stderr).not.toContain("www/index.html");
  });

  test("passes a project with no www pages", async () => {
    expect((await checkAppRoot(tempTree({ "README.md": "# none" }))).code).toBe(0);
  });
});
