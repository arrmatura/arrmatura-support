import { posix } from "node:path";

/** The route of the page at `path` (as git lists it) under `dir`, however `dir` is spelled: `./docs`, `docs/`. */
export function pageRoute(dir: string, path: string) {
  const doc = posix.relative(dir, path);
  return doc === "index.md" ? "" : doc;
}
