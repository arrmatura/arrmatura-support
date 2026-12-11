import { describe, expect, it } from "bun:test";
import { fakeDataApi } from "../fakeDataApi.ts";

describe("fakeDataApi", () => {
  it("merges a write into its row, bumps ts and tells every watcher", async () => {
    const api = fakeDataApi({ notes: [{ id: "n1", text: "old", pinned: true }] });
    const seen: unknown[][] = [];
    api.watch("notes", (all) => seen.push(all));

    const row = await api.upsertObject({ store: "notes", id: "n1", text: "new" });

    expect(row).toEqual({ id: "n1", text: "new", pinned: true, ts: 1, store: "notes" });
    expect(seen).toEqual([[{ id: "n1", text: "old", pinned: true }], [{ id: "n1", text: "new", pinned: true, ts: 1 }]]);
    expect(api.calls).toEqual([{ store: "notes", id: "n1", text: "new" }]);
  });

  it("gives a write without an id a new one, in a store that did not exist", async () => {
    const api = fakeDataApi();

    const row = await api.upsertObject({ store: "tags", name: "work" });

    expect(row).toEqual({ id: "tags-1", name: "work", ts: 1, store: "tags" });
    expect(api.all("tags")).toEqual([{ id: "tags-1", name: "work", ts: 1 }]);
  });

  it("fails only the next write: resolves null and changes nothing", async () => {
    const api = fakeDataApi({ notes: [{ id: "n1", text: "old" }] });
    api.fail();

    expect(await api.upsertObject({ store: "notes", id: "n1", text: "lost" })).toBeNull();
    expect(api.all("notes")).toEqual([{ id: "n1", text: "old" }]);

    expect(await api.upsertObject({ store: "notes", id: "n1", text: "kept" })).toMatchObject({ text: "kept" });
    expect(api.calls).toHaveLength(2);
  });
});
