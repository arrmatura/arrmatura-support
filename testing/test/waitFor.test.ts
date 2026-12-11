import { describe, expect, it } from "bun:test";
import { waitFor } from "../waitFor.ts";

describe("waitFor", () => {
  it("retries until the check stops throwing and returns its result", async () => {
    let calls = 0;
    const result = await waitFor(() => {
      calls++;
      if (calls < 3) throw new Error("not yet");
      return calls;
    });
    expect(result).toBe(3);
  });

  it("rethrows the last error once it gives up", async () => {
    await expect(
      waitFor(() => {
        throw new Error("never");
      })
    ).rejects.toThrow("never");
  });
});
