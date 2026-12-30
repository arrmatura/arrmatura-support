# configs

`arrmatura-support/configs` holds the base `tsconfig` and Biome configs that the projects of the workspace share. It was the lib `arrmatura-configs` until 2026-12-11.

## Use

A project lists arrmatura-support as a devDependency and extends the files by package path. Both `tsc` and Biome resolve the path through `node_modules` and the `exports` map (`"./configs/*"`):

```jsonc
// package.json: a lib uses "file:../arrmatura-support"
"devDependencies": { "arrmatura-support": "file://../../libs/arrmatura-support" }

// tsconfig.json
"extends": "arrmatura-support/configs/tsconfig.json"

// biome.json
"extends": ["arrmatura-support/configs/biome.base.json"]
```

A lib that arrmatura-support itself depends on (`arrmatura`, `ultimus`) lists it too: npm installs only a linked lib's `dependencies`, so its devDependencies on those libs make no cycle.

## Files

| File | Purpose |
| --- | --- |
| `tsconfig.json` | Strict ESNext + DOM, bundler resolution, no emit, `.ts` extensions allowed: a `#` import names its exact file (`check-imports` in [ops](../README.md#ops)). Projects add `include`, `types` and their own options. |
| `biome.base.json` | Biome settings every project shares: VCS ignore files, 2-space 120-column format, the house lint rules; generated files (`registry.ts`, `generated/`) are neither linted nor formatted, and a test may use `!`. A project's `biome.json` lists it in `extends` and keeps only `files.includes`, `overrides` and the rules of its own architecture (`useImportExtensions`, `noRestrictedImports`). Not named `biome.json`: Biome would take it for a second root config. Every project pins `@biomejs/biome` `^2.6.10` locally, so every key must load in that version. |
| `function-named-after-file.grit`, `biome-manifest.json` | The GritQL lint rule `functionNamedAfterFile`, which `biome.base.json` enables as the plugin `arrmatura-support/functionNamedAfterFile`: a file exports at most one function, and its name is the file's ([Code Folder structure](../docs/code-folders.md)). Biome resolves a package plugin through the manifest at the package root (`exports["."].biome`, Biome 2.6+). Only the single-file part of the structure fits a lint rule: `check-folder-structure` holds the rest (homes, one call site). |
| `biome.node-boundary.json` | Opt-in second base: the [Node.js boundary](../README.md#nodejs-boundary) as a `noRestrictedImports` rule. A project that imports Node through arrmatura-host lists it after `biome.base.json` in `extends`. An `overrides` entry that sets `noRestrictedImports` replaces it, so that entry repeats the pattern. |

## Gotchas

- Never set `formatter.expand` in `biome.base.json`: an explicit `"auto"` re-wraps every `package.json` npm writes.
- A key unknown to a project's Biome version breaks that project: check each new key against `^2.6.10`.
- arrmatura-support's own lint resolves the plugin by package name, so its `postinstall` links the repo into its own `node_modules` (`ln -sfn .. node_modules/arrmatura-support`).
