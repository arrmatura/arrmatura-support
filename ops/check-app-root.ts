/// <reference types="node" />
// `arrmatura-support check-app-root` fails when a page of `www/` that loads the app's bundle (`dist/index.js`) has
// no `id="app"` element. Without one, `launchWebApp` mounts the app on `<body>`, beside the element the vibe DevTools
// mount in, and the drawer flashes on each reload. A gate runs it:
//
//   "check:root": "arrmatura-support check-app-root"

import { globSync, readFileSync } from "node:fs";

const BUNDLE = /<script\b[^>]*\bsrc="[^"]*dist\/index\.js"/;
const APP_ROOT = /\bid="app"/;

const missing = globSync("www/*.html").filter((page) => {
  const html = readFileSync(page, "utf8");
  return BUNDLE.test(html) && !APP_ROOT.test(html);
});

if (missing.length) {
  for (const page of missing) console.error(`❌ ${page} loads the app with no <div id="app">: it mounts on <body>.`);
  process.exit(1);
}
