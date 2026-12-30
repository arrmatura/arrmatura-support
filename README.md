# Arrmatura Support

Infrastructure utilities and resources.

## Purpose

Keep each shared utility in one home, so sibling projects stop copying it.

## Goals

- Share infrastructure utilities across the sibling projects
- Keep each utility in one home instead of a copy per project

## Dependency

`arrmatura-support` is private and unpublished, so a project lists the sibling checkout as a `file:` dependency — an app as `"arrmatura-support": "file://../../libs/arrmatura-support"`, a library in `libs/` as `"arrmatura-support": "file://../arrmatura-support"` — never a registry version: it is not on npm. Outside the workspace, a project depends on a release tag instead: `"arrmatura-support": "github:arrmatura/arrmatura-support#semver:^2.0.0"`. arrmatura-support imports `ultimus`, `arrmatura` and `arrmatura-host` but does not install them, so the project lists them itself.

A project runs its scripts, and its tests import the helpers of [`arrmatura-support/testing`](#testing); no other code. The model generator and its `FormField` type moved to [arrmatura-meta](../arrmatura-meta/README.md) on 2026-12-02.

### Node.js boundary

arrmatura-support holds no door to Node since 2026-11-27. Two doors of [arrmatura-host](../arrmatura-host/README.md) own a part of it: [`arrmatura-host/files`](../arrmatura-host/README.md#the-files-door) the file system (`node:fs`, `node:fs/promises`, `node:path`), [`arrmatura-host/processes`](../arrmatura-host/README.md#the-processes-door) child processes (`node:child_process`). A project imports those modules only through the doors (the projects that extend [`arrmatura-support/configs/biome.node-boundary.json`](configs/README.md#files) lint for it); any other Node module (`node:os`, `node:url`, `node:http`, …) it imports directly. A helper only one project uses lives in that project.

- An export moves to another door → edit the message in `configs/biome.node-boundary.json`, grep the `noRestrictedImports` overrides in each `biome.json` and its CLAUDE.md boundary heading (and links to its anchor): they still name the old door, and nothing fails.

## docs

The rules every project keeps, whatever its framework. The `arrmatura:ts` skill reads them from the project's `node_modules/arrmatura-support/docs/`: a new or renamed doc needs a row in its `SKILL.md`.

| Doc | Holds |
| --- | --- |
| [ts.md](docs/ts.md) | TypeScript house rules: style, functional form, the `ultimus` swaps, gotchas that pass `tsc` |
| [code-folders.md](docs/code-folders.md) | The Code Folder structure, which `check-folder-structure` enforces |

## ops

Shared scripts for the sibling projects of the workspace. An npm script calls one by name, as `arrmatura-support <name> [args]` (`"codegen:cml-catalog": "arrmatura-support generate-catalog cml"`), from a project root and a workspace package alike. Every script works on the current directory.

`arrmatura-support` is the `bin` of this package (`bin/index.ts`): it runs `ops/<name>.ts` under Bun, or `ops/<name>.sh`, and passes signals and the exit code through. npm puts it in `node_modules/.bin` from the `file:` dependency, before `postinstall` runs, so an app's `postinstall` can be `arrmatura-support link-modules`: that links the library checkouts the project lists in its `dependencies`/`devDependencies`/`peerDependencies`.

- A library gains a `bin` → run `npm run link` in every project that lists it: `npm install` skips the `.bin` entry of a package its lockfile already links, so only `link-modules` adds the command.
- A project imports a library it does not list → it builds only on a stale link: the next `npm install` prunes it, and the build fails with `Could not resolve`. `check-deps` catches it.
- A library is renamed or gains a dependency → run `npm install` in the `libs/` checkouts first, then in the apps: npm runs each linked library's `postinstall` in that library's folder, with its own `.bin`, and fails with `command not found` there.
- A bin is renamed → delete each project's `node_modules/.bin/<old name>`: npm leaves the old link dangling.

| Script | Purpose |
| --- | --- |
| `link-modules.sh` | Symlink the libraries of the libs folder named in the project's `dependencies`/`devDependencies`/`peerDependencies` into `./node_modules`, and their `bin` commands into `./node_modules/.bin` (`postinstall`). Runs `clone-modules.sh` first. |
| `clone-modules.sh` | Clone the libraries missing from the libs folder (hardcoded list of repos). |
| `reindex.ts <dirs> <indexFile> [--filter=<glob>] [--watch]` | Generate a CML index module from `.xml` components; `--watch` reindexes when an `.xml` is added, removed or renamed. |
| `index-modules.ts [<dir,dir>]` | Generate `registry.ts` per module (default: `.`). |
| `generate-catalog.ts [<dir,dir>] [outFile] [--extended]` | Generate `catalog.json` from `<Component>` signatures (defaults: `cml`, `catalog.json`); `--extended` adds each one's `<Prop>`s and `<State>`s as `properties`, told apart by `kind`. |
| `check.ts [--tooling <dir>]… [--except <path>]…` | Run the gates every project shares, in parallel: `check-deps`, `check-folder-structure`, `check-imports` (with `--tooling`), `check-paths` (without the `--except` files), `check-app-root`, `check-service-signatures` and `check-template-refs`. All run even when one fails. A gate added to its `GATES` runs in every project at once. `check:shared` in each project's `gates`. |
| `check-fresh.ts <npm script> [file or glob]…` | Fail when running the npm script changes any of the files: the generated files were stale. With no file, every file under the working directory that git does not ignore. The result stays in place, to be committed. |
| `check-deps.ts` | Fail when a package under `.` imports a library of the libs folder (or runs one from `node_modules/<lib>/` in a script) that neither it nor a package around it lists: it builds only on a stale link. Also fails when a listed library sits in `node_modules` as a copy, not a link (run `npm run postinstall`), and when a `package-lock.json` key `../libs/<lib>` names a library no package lists (drop the key, then `npm install`). |
| `check-paths.sh [<pathspec>…]` | Fail when a file names the workspace by its place on this machine: its absolute path, or the same from `~` or `$HOME`. It reads the files git tracks and the new ones it does not ignore; `':!<path>'` leaves one out. |
| `check-app-root.ts` | Fail when a page of `www/` that loads the app's bundle (`dist/index.js`) has no `id="app"` element: the app then mounts on `<body>`, beside the vibe DevTools' element, and the drawer flashes on each reload. |
| `check-folder-structure.ts [--fix]` | Fail when a function file sits off its home by the [Code Folder structure](docs/code-folders.md): a public one (its folder's `index.ts`, a `package.json` or code outside the folder imports it; tests do not count) at `<dir>/<name>.ts`, an internal one at `<dir>/impl/<name>.ts`. `--fix` moves each with `git mv` (an untracked one as is) and repoints every path to it and in it; then run `lint:fix`. Fails on an internal one with one production caller and no test (none imports it, none is named `test/<name>.test.ts`): make it a private function of that caller (`functions.ts` never counts as the caller). Warns on function files nothing imports. |
| `check-imports.ts [--fix] [--tooling <dir>]` | Fail when a relative import leaves its top folder (`client/`, `server/`): across folders code imports `#<path>`, the exact file with its extension (`#server/actions/index.ts`), through the package's `"imports": { "#*": "./*" }` map. Fails on a relative import that leaves its package (import it by name), except from a `--tooling` package (one nested and run in place, never shipped alone: `seed/`) into its enclosing one, which `#` cannot reach; and fails on a `#` or relative import that names no file (a `declare module "*.xml"` hides a wrong `#` one from tsc; Bun's parser leaves out import lines in strings and comments, and type-only imports), and on any other `imports` map. `--fix` rewrites the imports and sets the map; `reindex` writes the same `#` form, and a file under `node_modules/<pkg>/` by the package's name. |
| `check-service-signatures.ts` | Fail when a service's signature stub (`<Name>.xml` with `<Signature kind="service">`, beside its class in `<Name>.ts`) drifts from its class: an own public method it does not sign (`<Method>`, `<Prop>` for a hook, `<State>` for a `get<Name>()`), a signed method, prop or state neither the class nor a base has, a `*Service.ts` class with no stub (an abstract class and the top-level `server/` aside), or a stubbed class no module of the project imports (tests aside), since `reindex` registers only the stub. |
| `check-template-refs.ts` | Fail when a template reads, writes or calls `@ref.name` and the service that declares `Ref="ref"` does not sign `name`, nor does a base class's stub: such a read is `null` with no error. In an app, a project with a page in `www/`, it also fails when nothing declares the `Ref`; a library may read one that the app around it declares. The `Ref` is looked up in the same component, then the project, then the linked libraries. A `Ref` with no signed service behind it, as a `Fragment`, may hold any name. Plain text is left out, as an email address. |
| `index-jsdoc.ts <out.md> <name>…` | Write a lib's index of exports: every symbol reachable from `index.ts`, grouped by the `@module` of its `src/<dir>/index.ts`, with its parameters and the first sentence of its JSDoc. The names make the import example. ultimus and arrmatura run it as `build:index`, gated by `check-fresh`. |
| `index-docs.ts [dir] [--watch]` | Write `www/index.json`, the jsDelivr-shaped tree of the non-ignored files under `dir` (default `docs`) for a books site. |
| `sitemap.ts <siteUrl> [dir]` | Write `www/sitemap.xml` of a books site: one `<url>` per markdown page of the `index-docs` tree, `<lastmod>` its last commit date. |
| `build-snippet.ts <file.xml> [out.html] [--css=<file>]` | Build one CML file, and the `.ts` beside it with its launch options, into one self-contained HTML page. It runs in the project whose stylesheet (default: `index.css`), icon font and `arrmatura-web` the page takes. |
| `upload.ts <file> [url] [token]` | POST a `{ store: rows[] }` JSON bundle as `upsertBatch` actions of 500 rows (`TARGET_URL`, `TOKEN`); a failed batch stops the upload and exits 1. |
| `release.sh [patch\|minor\|major\|<version>]` | Release the current package as a GitHub dependency: from a clean `main` in step with `origin`, run `gates`, bump `version` (default `patch`), commit, tag `v<version>`, push both. arrmatura-support's own `npm run release` runs it. |

The scripts share helpers from `arrmatura-host/files` and `ultimus` (`isRecord`, `jsonSource`, `stringSplit`), and parse their flags with `parseArgs` of `node:util`, so an unknown flag fails; `ops/` holds scripts and their tests.

The esbuild bundle and dev server, `build` and `serve`, are the `arrmatura-web` bin since 2026-11-28, beside its `.xml` plugins: see [its dev tools](../arrmatura-web/README.md#dev-tools). The Tailwind build is each project's own script since the same day, `"build:css": "tailwindcss -i index.css -o www/dist/index.css"`, with `@tailwindcss/cli` in its `devDependencies`: `npx @tailwindcss/cli` fails with `command not found` wherever a linked library brings the package into the tree without its bin.

## testing

`arrmatura-support/testing` is the set of bun test helpers the sibling apps and libs share, moved here from the `api-testing` lib on 2026-12-11. Each export is one file in `testing/`, imported through the barrel [testing/index.ts](testing/index.ts): `import { stubGlobal } from "arrmatura-support/testing"`. The package has no root export, so a project that runs vitest never loads `bun:test` from it.

A fake of one API client lives with that client instead: `api-gmail/testing` (`fakeGmail`) and `api-google/testing` (`fakeGoogle`).

| Export | What |
| --- | --- |
| `stubGlobal(name, value)` | Sets `globalThis[name]` for the running test; the original comes back when the test finishes |
| `waitFor(check)` | Retries `check` every 50 ms, for about a second, until it stops throwing |
| `settled(service)` | Waits until a service's `isLoading` is `false` |
| `advanceTimersByTimeAsync(ms)` | Moves bun's faked time on 1 ms at a time, running pending promises in between |
| `WebClientServiceStub` | A stand-in for arrmatura-web's `WebClientService`: records toasts, emits and deferred calls |
| `spyOf(service)` | A service built over the stub, typed as the stub to read what it recorded |
| `fakeDataApi(stores?)` | arrmatura-web's `DataApiService.upsertObject` over in-memory stores, with watchers |

## templates

[issue_solver.yml](templates/issue_solver.yml) is a GitHub Actions workflow to copy into a project's `.github/workflows/`: label an issue `accepted`, and Claude Code implements it, opens a PR and merges it once the gates pass. It needs the `GH_TOKEN` secret (a PAT with `repo` scope, for the private `arrmatura/*` dependencies) and `CLAUDE_CODE_OAUTH_TOKEN` (`claude setup-token`).

## configs

The shared base `tsconfig` and Biome configs every project extends, and the `functionNamedAfterFile` lint plugin: [configs](configs/README.md).

## Setup

```bash
npm install
```

Installs the test tooling, and links `../arrmatura`, `../arrmatura-host` and `../ultimus`. The TS scripts resolve their imports from `arrmatura-support/node_modules`, not from the calling project.
