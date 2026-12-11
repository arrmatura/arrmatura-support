type Row = Record<string, unknown> & { id: string };

/**
 * `DataApiService.upsertObject` with the server and the IndexedDB mirror behind it: a write merges into its row
 * (a new id when it names none), bumps `ts`, and hands every watcher of that store all its rows, as `@db.all<Store>` does.
 * `fail` makes the next write fail the way `upsertObject` does: it resolves `null` and changes nothing.
 */
export function fakeDataApi(stores: Record<string, Row[]> = {}) {
  const rows = new Map(
    Object.entries(stores).map(([store, list]) => [store, new Map(list.map((row) => [row.id, row]))])
  );
  const watchers = new Map<string, ((all: Row[]) => void)[]>();
  let failNext = false;
  let ts = 0;

  const all = (store: string) => [...(rows.get(store)?.values() ?? [])];
  const notify = (store: string) => {
    for (const watcher of watchers.get(store) ?? []) watcher(all(store));
  };

  return {
    calls: [] as Record<string, unknown>[],
    all,
    /** Calls `watcher` with the store's rows now and after every write to it. */
    watch(store: string, watcher: (all: Row[]) => void) {
      watchers.set(store, [...(watchers.get(store) ?? []), watcher]);
      watcher(all(store));
    },
    fail() {
      failNext = true;
    },
    async upsertObject({ store, id, ...delta }: Record<string, unknown>): Promise<(Row & { store: string }) | null> {
      this.calls.push({ store, id, ...delta });
      if (failNext) {
        failNext = false;
        return null;
      }
      const name = String(store);
      const table = rows.get(name) ?? new Map<string, Row>();
      rows.set(name, table);
      const key = typeof id === "string" ? id : `${name}-${table.size + 1}`;
      const row = { ...table.get(key), ...delta, id: key, ts: ++ts };
      table.set(key, row);
      notify(name);
      return { ...row, store: name };
    },
  };
}
