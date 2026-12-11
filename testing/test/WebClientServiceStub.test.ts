import { describe, expect, it } from "bun:test";
import { WebClientServiceStub } from "../WebClientServiceStub.ts";

/** A service over the stub with a calculated `double`. */
class Counter extends WebClientServiceStub {
  count = 1;
  declare double: number;

  constructor() {
    super();
    this.__defineCalculatedProperties({ "double(count)": (count: number) => count * 2 });
  }
}

describe("WebClientServiceStub", () => {
  it("lands up() on the service and recomputes a calculated property from its deps", () => {
    const counter = new Counter();
    expect(counter.double).toBe(2);

    counter.up({ count: 3 });
    expect(counter.double).toBe(6);
  });
});
