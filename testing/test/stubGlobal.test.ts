import { describe, expect, it } from "bun:test";
import { stubGlobal } from "../stubGlobal.ts";

const globals = globalThis as Record<string, unknown>;
const realFetch = globalThis.fetch;

describe("stubGlobal", () => {
  it("replaces a global for the running test, stubbed twice", () => {
    stubGlobal("fetch", "first");
    stubGlobal("fetch", "second");
    stubGlobal("almStubbed", 1);
    expect(globals.fetch).toBe("second");
    expect(globals.almStubbed).toBe(1);
  });

  it("puts the original back once the test finished, and removes a global that did not exist", () => {
    expect(globalThis.fetch).toBe(realFetch);
    expect("almStubbed" in globalThis).toBe(false);
  });
});
