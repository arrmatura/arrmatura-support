import { describe, expect, it } from "bun:test";
import { spyOf } from "../spyOf.ts";
import { WebClientServiceStub } from "../WebClientServiceStub.ts";

/** A service whose declared type hides the stub's records. */
class Notifier extends WebClientServiceStub {
  notify() {
    this.toast({ level: "info", message: "saved" });
    this.emit("google.expired()");
  }
}

describe("spyOf", () => {
  it("reads the toasts and emits a service recorded on the stub", () => {
    const service: { notify(): void } = new Notifier();
    service.notify();

    expect(spyOf(service).toasts).toEqual([{ level: "info", message: "saved" }]);
    expect(spyOf(service).emitted).toEqual([{ key: "google.expired()", data: undefined }]);
  });
});
