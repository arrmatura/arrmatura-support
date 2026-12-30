---
title: "Code Folder Structure"
description: "One home per kind of code in a folder: public and internal functions, constants, schemas, types and tests, and the check-folder-structure gate that enforces it."
keywords: [arrmatura, code-folders, impl, consts, schema, types, check-folders]
---

The Code Folder structure gives each kind of code one home in its folder `<dir>`. It holds in every project, app or lib.

🔒 Each kind of code has one home in its folder `<dir>`.

| What | Home | Rule |
| --- | --- | --- |
| Public function | `<dir>/<name>.ts` | Re-exported by the barrel `<dir>/index.ts`, or imported from outside `<dir>`. |
| Internal function | `<dir>/impl/<name>.ts` | Imported only inside `<dir>`, by two or more of its files, or by one file and a test: one that imports it, or one named after it (`test/<name>.test.ts`). No barrel re-exports it. |
| Exported constant | `<dir>/consts.ts` | Every exported UPPER_CASE value (`export const DAY_MS = …`): a literal, a literal array or object, or a value made only of other constants. Tables and instances are not constants here: they stay where they are. |
| Zod schema | `<dir>/schema.ts` | Every schema, private ones included (generated files aside). Exported as `Z<Name>`, its inferred type beside it as `T<Name>` (`export type TItem = z.infer<typeof ZItem>`). `<Name>` comes from the schema: `ItemSchema` → `ZItem` / `TItem`, `text` → `ZText`. |
| Exported type | `<dir>/types.ts` | Every `export type <Name>` and `export interface <Name>`, except a schema's inferred `T<Name>`. |
| Test file | `<dir>/test/` | Every `*.test.ts`, named after what it tests: `<dir>/test/<Name>.test.ts`. |

- 🔒 A file exports at most one function, and its name is the file's: `parseItem.ts` exports `parseItem`. A second public function gets its own file. A class file exports its class; barrels and the rails files (`consts.ts`, `schema.ts`, `types.ts`) export none.
  - The Biome rule `functionNamedAfterFile` of `arrmatura-support/configs` flags a function that breaks it.
- A function file holds that one function, named after it: `export function <name>()` or `export const <name> = (…) =>`. This wins over any other layout rule: a project's CLAUDE.md, a skill, a package convention.
- A function goes public or internal → its file moves in the same change, and every import follows.
  - `arrmatura-support check-folder-structure` checks the two function rows, as part of `check:shared` in every project's `gates`; `--fix` moves the files and repoints every relative path and package-name import.
  - ⚠️ `--fix` cannot see a path joined from `import.meta.dirname` (it lists the moved files that build one) or a test that asserts the layout. Check both, then run `lint:fix` and the gates.
  - ⚠️ `--fix` moves with `git mv`, so it fails on a new, untracked file: `git add` it first.
  - A sibling folder (`src/services/`) is outside `<dir>/impl/`'s reach: a function it imports lives in `<dir>/`.
- Private helpers, constants and types stay in the one file that uses them.
  - A private helper sits at the end of the file, below the exports. A `function` declaration is hoisted, so module-scope code may use it above; an arrow `const` is not, so declare it before the first module-scope use.
  - A function with one call site and no test of its own is a private helper too: move it into the call-site file, unexported, and delete its file. The call site is the one production file importing it; a test file never counts, and `functions.ts` counts as many (templates call what it re-exports).
  - A second call site, or a test, moves it back to `<dir>/impl/<name>.ts`: a private function cannot be tested. Test the public function that calls it.
  - A chain folds from its end: `entryText` into `show` into `dataFields` once nothing else calls them.
  - A function with no meaning of its own is inlined at every call site, however many: one expression the reader sees through at a glance (`extensions.map((e) => e.slice(1).toUpperCase()).join(", ")` behind `formatsLabel`), no domain name, no rule to state. Delete its file and its test; a repeated expression costs less than a hop to another file. A name that states a rule (`isSupportedUpload`) or hides a real algorithm stays. Exported lib API stays whatever its size.
- `<dir>` keeps the rest: classes, barrels, entry scripts.

| What | ❌ Fails | ✅ Passes |
| --- | --- | --- |
| Not a constant | Moves `export const CACHE = new Map()` to `consts.ts`. | Leaves it in place: an instance. |
| Private helper | Exports a helper only `parseItem.ts` uses, to give it a file. | Keeps it private inside `parseItem.ts`. |
| Internal function | Leaves `isFromRNHost.ts` in `src/`, though only its siblings import it. | Moves it to `src/impl/isFromRNHost.ts`. |
| One call site | Keeps `toOptions.ts` in `impl/`, though only `dataCategoryOptions.ts` imports it and no test does. | Moves `toOptions` into `dataCategoryOptions.ts` as a private function and deletes `impl/toOptions.ts`. |
