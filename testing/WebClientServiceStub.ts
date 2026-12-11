/**
 * A stand-in for the platform's `WebClientService` in unit tests: the real base drags in the CML bundle.
 * It lands a service's `up(delta)` on the service and records what the service toasts, emits and defers.
 *
 * Use it with `vi.mock("arrmatura-web", () => ({ WebClientService: WebClientServiceStub }))`, then `await import` the service under test.
 */

type ToastEntry = { id?: string; level?: string; message?: string };

export class WebClientServiceStub {
  toasts: ToastEntry[] = [];
  /** `emit(key, data)` calls: `"google.expired()"`, `"browser.setParams()"` … */
  emitted: { key: string; data?: unknown }[] = [];
  deferred: (() => void)[] = [];

  up(delta?: object | null) {
    if (delta) Object.assign(this, delta);
  }

  toast(entry: ToastEntry) {
    this.toasts.push(entry);
  }

  emit(key: string, data?: unknown) {
    this.emitted.push({ key, data });
  }

  defer(fn: () => void) {
    this.deferred.push(fn);
  }

  logError(_error: unknown) {}

  /** Each `"name(dep1,dep2)"` key as a getter over the current deps; the platform caches it, the stub recomputes. */
  __defineCalculatedProperties(bundle: Record<string, (...args: never[]) => unknown>) {
    for (const [key, compute] of Object.entries(bundle)) {
      const [, name = key, deps = ""] = /^(\w+)\((.*)\)$/.exec(key) ?? [];
      const values = () => deps.split(",").map((dep) => (this as Record<string, unknown>)[dep.trim()]);
      Object.defineProperty(this, name, { get: () => compute(...(values() as never[])), configurable: true });
    }
  }
}
