import { afterAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFileContent } from "arrmatura-host/files";

const SCRIPT = `${import.meta.dir}/check-app-root.ts`;
const dirs: string[] = [];
afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A project in a temp folder: path → content. */
function tree(files: Record<string, string>) {
  const dir = mkdtempSync(join(tmpdir(), "arrmatura-support-check-app-root-"));
  dirs.push(dir);
  for (const [path, content] of Object.entries(files)) writeFileContent(join(dir, path), content);
  return dir;
}

/** Runs the script as `arrmatura-support check-app-root` does, in `cwd`. */
async function checkAppRoot(cwd: string) {
  const child = Bun.spawn([process.execPath, SCRIPT], { cwd, stdout: "pipe", stderr: "pipe" });
  const [code, stderr] = await Promise.all([child.exited, new Response(child.stderr).text()]);
  return { code, stderr };
}

const BUNDLE = '<script src="/dist/index.js" type="module"></script>';

describe("check-app-root", () => {
  test("passes a page that loads the bundle into #app", async () => {
    const dir = tree({ "www/index.html": `<body><div id="app" class="flex"></div></body>${BUNDLE}` });
    expect(await checkAppRoot(dir)).toEqual({ code: 0, stderr: "" });
  });

  test("fails a page that loads the bundle with no #app, naming it", async () => {
    const dir = tree({ "www/app.html": `<body class="flex"></body>${BUNDLE}`, "www/index.html": "<body></body>" });
    const { code, stderr } = await checkAppRoot(dir);
    expect(code).toBe(1);
    expect(stderr).toContain("www/app.html");
    expect(stderr).not.toContain("www/index.html");
  });

  test("passes a project with no www pages", async () => {
    expect((await checkAppRoot(tree({ "README.md": "# none" }))).code).toBe(0);
  });
});
