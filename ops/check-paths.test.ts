import { describe, expect, test } from "bun:test";
import { basename, dirname, join } from "node:path";
import { tempTree } from "./impl/tempTree.ts";

/** The folder that holds `libs/`: the path no file may name. */
const WORKSPACE = join(import.meta.dir, "../../..");
const NAME = basename(WORKSPACE);
const env = { ...process.env, HOME: dirname(WORKSPACE) };

/** Runs the check, with the workspace right under HOME, in a new git repo of `files`. */
function checkPaths(files: Record<string, string>, ...args: string[]) {
  const cwd = tempTree(files);
  Bun.spawnSync(["git", "init", "-q"], { cwd });
  const { exitCode, stdout, stderr } = Bun.spawnSync([join(import.meta.dir, "check-paths.sh"), ...args], { cwd, env });
  return { code: exitCode, output: `${stdout}${stderr}` };
}

describe("check-paths", () => {
  test.each([WORKSPACE, `~/${NAME}`, `$HOME/${NAME}`, `\${HOME}/${NAME}`])(
    "fails a file that names %s, with its line",
    (path) => {
      const { code, output } = checkPaths({ "docs/a.md": `# A\nsee \`${path}\`\n`, "b.md": `${path}/libs/x` });
      expect(code).toBe(1);
      expect(output).toContain("docs/a.md:2:");
      expect(output).toContain("b.md:1:");
    }
  );

  test("passes a relative path, another home and a longer folder name", () => {
    const text = `../../libs/x /Users/me/${NAME}-x/app ~/${NAME}2 ~/other/${NAME}`;
    expect(checkPaths({ "a.md": text })).toEqual({ code: 0, output: "" });
  });

  test("skips an ignored file and an excluded pathspec", () => {
    const files = { ".gitignore": "local.json", "local.json": WORKSPACE, "data/log.json": WORKSPACE };
    expect(checkPaths(files).code).toBe(1);
    expect(checkPaths(files, ":!data/log.json").code).toBe(0);
  });

  test("fails where git cannot search", () => {
    const run = Bun.spawnSync([join(import.meta.dir, "check-paths.sh")], { cwd: tempTree({ "a.md": "" }), env });
    expect(run.exitCode).toBe(1);
  });
});
