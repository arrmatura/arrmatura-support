import { onTestFinished } from "bun:test";

/** The value each stubbed global had before the running test first stubbed it. */
const originals = new Map<string, PropertyDescriptor | undefined>();

/** Sets `globalThis[name]` to `value` for the running test; the original comes back when the test finishes. */
export function stubGlobal(name: string, value: unknown) {
  if (!originals.has(name)) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    onTestFinished(() => {
      const original = originals.get(name);
      originals.delete(name);
      if (original) Object.defineProperty(globalThis, name, original);
      else delete (globalThis as Record<string, unknown>)[name];
    });
  }
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true, enumerable: true });
}
