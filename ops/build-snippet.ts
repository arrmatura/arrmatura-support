/// <reference types="node" />
// `arrmatura-support build-snippet <file.xml> [out.html] [--css=<file>]` builds one CML file into one HTML page that
// holds all it needs: the platform, the styles and the snippet. It runs in the project whose look the page takes:
//
//   "snippet": "arrmatura-support build-snippet --css=snippet.css"
//
// The project gives its stylesheet (`index.css` by default), the icon font link of its `www/index.html`, and the
// `arrmatura-web` and `tailwindcss` it installs. The file may lie anywhere. It declares `<Component id="App">`, beside
// any other component it needs. What CML cannot say goes in `<file>.ts` next to it, whose exports are launch options:
// `resources`, `functions`, `components`. The page works from disk and as a claude.ai artifact; only the icon font comes
// from the network.

import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { parseArgs } from "node:util";

const MODULES = path.resolve("node_modules");
/** The project's own platform, both the bundler and the import of the bundle: this package does not depend on it. */
const PLATFORM = "arrmatura-web";

/** Runs a tool of the project and returns its stdout; a failure throws with what the tool said. */
const runTool = (name: string, args: string[], cwd: string, input?: string) => {
  const { status, stdout, stderr, error } = spawnSync(path.join(MODULES, ".bin", name), args, {
    cwd,
    input,
    encoding: "utf8",
  });
  if (status !== 0) throw new Error(`${name} failed: ${error?.message ?? (stderr || stdout)}`);
  return stdout;
};

/** The bundle, built by `arrmatura-web build` in a scratch project: a project need not install esbuild itself. */
const bundleScript = (file: string, options: string | null) => {
  const dir = fs.mkdtempSync(path.join(tmpdir(), "snippet-"));
  try {
    // A snippet lives outside any package: `nodePaths` lets it import what the project installs.
    const esbuild = {
      entryPoints: ["index.ts"],
      outdir: "dist",
      format: "iife",
      sourcemap: false,
      nodePaths: [MODULES],
    };
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ esbuild }));
    fs.writeFileSync(
      path.join(dir, "index.ts"),
      `import { launchPlatformApp } from ${JSON.stringify(PLATFORM)};
import snippet from ${JSON.stringify(file)};
${options ? `import * as module from ${JSON.stringify(options)};` : "const module = {};"}
const { components = [], ...options } = module;
launchPlatformApp({ ...options, components: [snippet, components] });`
    );
    runTool(PLATFORM, ["build"], dir);
    return fs.readFileSync(path.join(dir, "dist/index.js"), "utf8");
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
};

/** The stylesheet plus the classes the snippet's files name. */
const buildStyles = (css: string, files: string[]) =>
  runTool(
    "tailwindcss",
    ["-i", "-", "--minify"],
    ".",
    [`@import ${JSON.stringify(path.resolve(css))};`, ...files.map((file) => `@source ${JSON.stringify(file)};`)].join(
      "\n"
    )
  );

/** The project's icon font link, so its version is stated once. */
const readIconLink = () => {
  const link = fs.readFileSync("www/index.html", "utf8").match(/<link[^>]*lucide[^>]*>/)?.[0];
  if (!link) throw new Error("No icon font link in www/index.html");
  return link;
};

const main = () => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { css: { type: "string", default: "index.css" } },
  });
  const [source, target] = positionals;
  if (!source) throw new Error("Usage: build-snippet <file.xml> [out.html] [--css=<file>]");

  const file = path.resolve(source);
  const out = path.resolve(target ?? file.replace(/\.xml$/, ".html"));
  if (out === file) throw new Error(`${file} is not an .xml file`);
  if (!/<Component\s[^>]*\bid="App"/.test(fs.readFileSync(file, "utf8")))
    throw new Error(`${file} declares no <Component id="App">`);

  const sibling = file.replace(/\.xml$/, ".ts");
  const options = fs.existsSync(sibling) ? sibling : null;

  // `</script` inside a string of the bundle would close the tag.
  const script = bundleScript(file, options).replaceAll("</script", "<\\/script");
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${path.basename(file, ".xml")}</title>
${readIconLink()}
<style>${buildStyles(values.css, options ? [file, options] : [file])}</style>
</head>
<body><div id="app"></div><script>${script}</script></body>
</html>
`;
  fs.writeFileSync(out, html);
  console.log(out);
};

try {
  main();
} catch (error) {
  console.error(`❌ ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}
