import { describe, expect, test } from "bun:test";
import { chmodSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { runOp } from "./impl/runOp.ts";
import { tempTree } from "./impl/tempTree.ts";

const APP = '<Component id="App"><p>hi</p></Component>';

/** A project whose tools are stand-ins: the bundler writes its entry and a closing tag, Tailwind echoes its input. */
const projectOf = (files: Record<string, string>) => {
  const tools = {
    "node_modules/.bin/arrmatura-web": `#!/bin/sh\nmkdir dist && { cat index.ts; echo '"</script>"'; } > dist/index.js\n`,
    "node_modules/.bin/tailwindcss": "#!/bin/sh\ncat\n",
  };
  const dir = tempTree({
    "www/index.html": '<link rel="stylesheet" href="https://x/lucide.css" />',
    ...tools,
    ...files,
  });
  for (const tool of Object.keys(tools)) chmodSync(join(dir, tool), 0o755);
  return dir;
};

describe("build-snippet", () => {
  test("writes one page with the project's stylesheet, icon font and the bundle, its closing tags escaped", async () => {
    const dir = projectOf({ "a.xml": APP });
    expect(await runOp("build-snippet", dir, "a.xml")).toMatchObject({ code: 0, stderr: "" });
    const html = readFileSync(join(dir, "a.html"), "utf8");
    expect(html).toContain("lucide.css");
    expect(html).toContain('/index.css";');
    expect(html).toContain('/a.xml";');
    expect(html).not.toContain("a.ts");
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });

  test("takes the launch options of the .ts beside the file, and the stylesheet of --css", async () => {
    const dir = projectOf({ "a.xml": APP, "a.ts": "export const resources = {};" });
    expect((await runOp("build-snippet", dir, "a.xml", "out.html", "--css=night.css")).code).toBe(0);
    const html = readFileSync(join(dir, "out.html"), "utf8");
    expect(html).toContain("import * as module from");
    expect(html).toContain('/a.ts";');
    expect(html).toContain('/night.css";');
  });

  test("fails, and says why, on a file with no App, a file that is no .xml, and a failed tool", async () => {
    const dir = projectOf({ "b.xml": '<Component id="B" />', "a.html": APP, "a.xml": APP });
    expect((await runOp("build-snippet", dir, "b.xml")).stderr).toContain('no <Component id="App">');
    expect((await runOp("build-snippet", dir, "a.html")).stderr).toContain("not an .xml file");
    chmodSync(join(dir, "node_modules/.bin/tailwindcss"), 0o644);
    expect(await runOp("build-snippet", dir, "a.xml")).toMatchObject({ code: 1 });
  });
});
