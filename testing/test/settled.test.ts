import { describe, expect, it } from "bun:test";
import { settled } from "../settled.ts";

describe("settled", () => {
  it("resolves once the service stops loading", async () => {
    const service = { isLoading: true };
    setTimeout(() => {
      service.isLoading = false;
    }, 20);

    await settled(service);
    expect(service.isLoading).toBe(false);
  });
});
