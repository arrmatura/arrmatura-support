import { afterEach, describe, expect, it, vi } from "bun:test";
import { advanceTimersByTimeAsync } from "../advanceTimersByTimeAsync.ts";

afterEach(() => vi.useRealTimers());

describe("advanceTimersByTimeAsync", () => {
  it("fires a timer that a fired timer's promise chain schedules, within the same span only", async () => {
    vi.useFakeTimers();
    const fired: number[] = [];
    const tick = (n: number) =>
      setTimeout(async () => {
        await Promise.resolve();
        fired.push(n);
        tick(n + 1);
      }, 10);
    tick(1);

    await advanceTimersByTimeAsync(25);
    expect(fired).toEqual([1, 2]);

    await advanceTimersByTimeAsync(5);
    expect(fired).toEqual([1, 2, 3]);
  });
});
