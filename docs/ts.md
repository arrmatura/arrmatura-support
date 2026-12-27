---
title: "TypeScript"
description: "Language-level house rules for every .ts file: the setup, code style, functional style, best practices, gotchas that pass tsc, the never list."
keywords: [arrmatura, typescript]
---

Language-level rules for every `.ts` file of an Arrmatura package or app.

Framework-specific service-related rules are in [services.md](../../arrmatura-web/docs/services.md); a service change needs both.

Two aims shape every rule below:

- **pure functions and lazy computation** over stateful steps,
- and **unit tests** for every pure function.

## The setup this assumes

Read the repo's `tsconfig.json` and `biome.json` first — the gotchas below hold for this setup:

| Setting | Value | Consequence |
| --- | --- | --- |
| `strict` | `true` | Null checks are on |
| `noImplicitAny` | `false` | An untyped parameter is silently `any` |
| `noUncheckedIndexedAccess` | off | `list[i]` and `record[key]` are typed as present |
| `isolatedModules` | `true` | Each file is compiled alone: type-only exports must say so |
| `module` / `moduleResolution` | `preserve` / `bundler` | Extensionless relative imports, no `paths` |
| `target` | `ESNext` | Class fields use define semantics |
| `noEmit` | `true` | `tsc` only checks. esbuild and Vite strip types unchecked, so a green build proves nothing |
| Biome | 2 spaces, double quotes, width 120 (`arrmatura-support/configs/biome.base.json`) | `==` and `any` are not linted; an import cycle warns |

## Code style

- **Formatting is Biome's.** Run `npm run lint:fix`; never hand-align or re-sort imports.
- **`type` for data contracts**; `interface` only for declaration merging or `implements`.
- **Named exports only.** `export default` only where a tool demands it (`vitest.config.ts`).
- **Imports are relative.** Extensionless in a package a bundler builds: `../../core`, `./src/Item`. With the `.ts` extension in code that bun or Node runs with no build step, and in generated files: `./schema.ts` (needs `allowImportingTsExtensions`). A repo keeps one form: follow its files. A type-only import or re-export is `import type` / `export type`.
- **`== null` means "null or undefined"**; use `===` everywhere else.
- **`??` and `?.` for absence.** `||` is for booleans only — it also replaces `0` and `""`.
- **Module constants** are `UPPER_SNAKE` with a unit suffix and numeric separators: `RETRY_GAP_MS = 550`, `30_000`.
- **Doc comments** are `/** … */` on the declaration and state the contract or the reason, never the name again. Document a field inside its `type` (see `node_modules/arrmatura-web/modules/speech/src/SpeechListener.ts`).
- **Names are semantic**: `(listing) => listing.price`, not `(l) => l.price`. Short names only where universal: `i` / `j` for indices, `ev` / `e` for DOM events, `_` for an ignored argument.
- **A function or method name is verb + target**, two parts at least: `completeTask`, not `complete`; `loadProfile`, not `load`. The call then reads alone, in a CML handler (`-> @data.completeTask(it)`) and in a grep. Exempt: framework hooks (`__init`), event handlers named by their event (`onClick`), getters, which name a value.

## Functional style

### Reuse `ultimus` before writing a helper

`node_modules/ultimus/index.md` lists every export with its signature; date and time helpers live in `node_modules/ultimus-date/README.md`. Re-implementing one is duplication with its own edge cases.

Before writing any helper, grep those two files for what it does (`split`, `dedup`, `trim`, `group`, `sort`, `clamp`, `pick`, `merge`), not for the name you would give it. Then grep the helper libs the app already imports. A hit is imported where it is used:

- Never copied into the app or a sibling package: copies drift apart.
- Never wrapped under a new name (`const listItems = (v) => stringSplit(v)`): one function, two names to learn.
- A domain helper keeps its own name only when its doc states a contract its callers rely on, beyond the call (`mergeTags`: first-seen order, so a replay changes nothing). Its body is then the ultimus composition: `arrayDedup(stringSplit(lists.flat()))`.

| Instead of | Use |
| --- | --- |
| `new Promise((r) => setTimeout(r, ms))` | `delay(ms)` |
| `String(x ?? "")`, `String(x ?? "").trim()` | `str(x)`, `strTrim(x)` |
| `s.split(",").map((e) => e.trim()).filter(Boolean)` | `stringSplit(s, sep?)` — `[]` for nullish or `""`; an array passes through, trimmed |
| `Math.min(max, Math.max(min, x))` | `clamp(x, min, max)` — numbers, strings or Dates |
| `Object.fromEntries(Object.entries(o).map(…))` | `objectMapValues(o, fn)` or `objectMapKeys(o, fn)`; with `.filter(…)`: `objectPickBy(o, keep)` |
| `list.find((e) => String(e.id) === String(id))` | `find(list, id)` — loose `==`, so `1` matches `"1"` |
| `new Map(list.map((e) => [e.id, e]))` | `arrayToObject(list)` — keys normalised with `String(id)` |
| `value && value !== "**" ? list.filter(…) : list` | `filterEquals(list, value, field)` — `""` and `**` pass everything |
| A hand-rolled Fisher-Yates | `arrayShuffle(list)` |
| `[...arr].sort((a, b) => …)` | `arraySortBy(arr, key \| fn)` — non-mutating, `"-key"` reverses |
| `list.reduce(…)` into groups | `arrayGroupBy(list, field)`, or `arrayGroupedBy` for a sorted array |
| `[...new Set(list)]`, a `seen` Set filled in a loop | `arrayDedup(list)` — first-seen order |

### Derive, don't accumulate

A reassigned `let`, a `delete`, an index loop each hide a little state; the functional form states the result, not the steps.

```typescript
// ❌ mutating accumulation
const result: Record<string, boolean> = {};
for (const q of data ?? []) {
  if (rank(q, answers) === RANK_CORRECT) result[q.id] = true;
}

// ✅ derive once, reuse for the map and the count
const matched = (data ?? []).filter((question) => rank(question, answers) === RANK_CORRECT);
const matchedById = arrayToObject(matched, "id", () => true);

// ❌ delete on a copy
const copy = { ...answers };
delete copy[id];

// ✅ destructure-omit
const { [id]: saved, ...rest } = answers;
```

Imperative wins twice: **precomputing an expensive key** — build a `Map` once, read it in each pass — and **an async step loop**, which stays a `while`.

### Flat expressions

Do not nest brackets of the same kind in one expression. Name each sub-expression as a single-line `const`, then compose. Different kinds may mix.

```typescript
// ❌ nested calls
const total = round(sum(items.map(price)));
// ✅ flat
const prices = items.map(price);
const sumPrice = sum(prices);
const total = round(sumPrice);

// ❌ nested objects
return { user: { name, address: { city, zip } } };
// ✅ flat
const address = { city, zip };
const user = { name, address };
return { user };

// ✅ mixed kinds are fine: an object inside a call
const body = JSON.stringify(item);
await fetch(url, { method: "POST", body });
```

## Best practices

- **Type the boundaries, infer the rest.** Exported functions, props (`declare`), data contracts and public return types are written out; locals and private helpers are inferred.
- **`unknown` at every trust boundary** — `JSON.parse`, `fetch`, `postMessage`, storage, `catch`. Narrow with `typeof`, `Array.isArray`, `in` or a type predicate before use.
- **One field of an `unknown`: `(error as { code?: unknown })?.code`.** `?.` reads any value safely, so this cast needs no guard and no helper (`codeOf`, `messageOf`). The field stays `unknown`: compare it, or `String()` it.
- **Discriminated unions for state**, with an exhaustive `switch`:

  ```typescript
  type Load = { status: "idle" } | { status: "ready"; data: Item[] } | { status: "error"; error: string };

  const label = (load: Load) => {
    switch (load.status) {
      case "idle": return "—";
      case "ready": return `${load.data.length} items`;
      case "error": return load.error;
      default: return load satisfies never;   // a new variant fails to compile here
    }
  };
  ```

- **`as const` objects instead of `enum`**, with the union derived from them:

  ```typescript
  const PERSISTENCE = { local: "local", session: "session", transient: "transient" } as const;
  type Persistence = (typeof PERSISTENCE)[keyof typeof PERSISTENCE];
  ```

- **`satisfies` to check a literal without widening it** — lookup tables, config maps: `const ICONS = { … } satisfies Record<Kind, string>;`.
- **Pure functions at module scope.** A function that never reads `this` sits above the class (or, once exported, in its own file: see [Code Folder structure](code-folders.md)) and is tested alone; the class keeps only what needs state.
- **Never mutate what a caller owns.** Spread, destructure-omit or `structuredClone`; local mutation of a value that cannot escape is fine.
- **Errors carry their cause**: `catch (error)` is `unknown`, so read its text as `error instanceof Error ? error.message : String(error)`, any other field (`code`) by the one-field read above; rethrow with `new Error("…", { cause: error })`.
- **Tests run where the repo says.** arrmatura-web runs `bun test`, where every file already has a DOM; under vitest, a DOM test starts with `// @vitest-environment happy-dom`.

## Gotchas

Each of these passes `tsc` and Biome.

| # | Trap | Why | Do instead |
| --- | --- | --- | --- |
| 1 | `itemId?: string;` or `itemId!: string;` on a subclass | Define semantics emit `itemId = undefined` after `super()`, replacing any property the base constructor defined at run time (`Object.defineProperty`, a stored property). `tsc` objects only to an accessor it can see | `declare itemId: string;` for anything set from outside; initialise only fields the class owns |
| 2 | A field initialiser in a subclass | Initialisers run after `super()` returns, so a value an overridden method set during the base constructor is overwritten | Set it in `__init()`, or derive it |
| 3 | `assign(key, value) { … }` | `noImplicitAny` is off: both are `any`, and every call type-checks | Type every new parameter |
| 4 | `list[0].id`, `byId[key].name` | Index access is typed as present | `list[0]?.id`, or check `length` / `key in` first |
| 5 | `(await res.json()) as Item[]` | Types are erased: nothing checks the data | Treat it as `unknown` and narrow |
| 6 | `list.forEach(async (item) => …)` | Fire-and-forget: no order, rejections unhandled, the caller does not wait | `for (const item of list) await …`, or `await Promise.all(list.map(…))` |
| 7 | `el.addEventListener("click", this.onClick)` | The method loses `this` | An arrow field (`onClick = () => …`) or `.bind(this)` |
| 8 | `JSON.parse(JSON.stringify(x))` to copy | Drops `undefined` and functions, turns a `Date` into a string and a `Map` into `{}` | `structuredClone(x)` |
| 9 | Relying on `Object.keys` order | Integer-like keys come first, ascending, before insertion order | An array, or a `Map` |
| 10 | A global stubbed in a test | Under `bun test`, or vitest with `isolate: false`, all test files share one process, so module state and globals leak into the next file | Restore in `afterEach`: `vi.restoreAllMocks()`, plus `vi.unstubAllGlobals()` (vitest); under bun, `stubGlobal` from `arrmatura-support/testing` restores the global itself when the test ends |
| 11 | `const result = compute()` in a `describe` body, the clock set by `vi.setSystemTime` in `beforeAll` | The `describe` body runs at collection, before any `beforeAll`: `compute()` sees the real date, and the test passes only on the day it was written | Compute inside `beforeAll` (`let result; beforeAll(() => { result = compute(); })`) or in the test |

## Never

- ⛔ `any`, `as unknown as T` or `@ts-ignore` to silence an error. When a library type is truly wrong, `// @ts-expect-error <reason>` on that line.
- ⛔ A non-null `!` on a value that can be absent — loading data, a DOM query, a map lookup.
- ⛔ `enum`, `namespace`, `export default`, or `Function` / `Object` / `{}` as types.
- ⛔ A path alias (`@/…`) — dropped from arrmatura-web on 2026-09-18. Inside a package, never a bare self-import (`from "arrmatura-web"` within arrmatura-web): it re-enters the root barrel and cycles. Import by relative path (`../core`).
- ⛔ Edit a generated file: `registry.ts`, `catalog.json`. Re-run `npm run codegen`.
- ⛔ A `catch` that swallows: log it (`this.logError`) and put it in state, or rethrow.
- ⛔ A new dependency for what `ultimus` or the platform already has.
- ⛔ A helper `ultimus` already exports, re-written, copied or wrapped under a new name: see [Reuse `ultimus`](#reuse-ultimus-before-writing-a-helper).
- ⛔ Mutate an argument, a returned value or frozen data.
- ⛔ Relax `tsconfig.json` or `biome.json` to make a change pass.
- ⛔ Type gymnastics — recursive conditional types, deep mapped utilities — where a plain union or a written-out type reads clearer.
