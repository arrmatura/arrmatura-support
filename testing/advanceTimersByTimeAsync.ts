import { vi } from "bun:test";

/** Lets queued promise chains run; under Bun's fake timers only microtasks still move. */
async function settle() {
  for (let turn = 0; turn < 100; turn++) await Promise.resolve();
}

/**
 * Moves faked time on by `ms`, 1 ms at a time with pending promises run in between, so a timer that one
 * timer's promise chain starts fires in the same call; Bun's `vi` has only the sync variant.
 */
export async function advanceTimersByTimeAsync(ms: number) {
  await settle();
  for (let elapsed = 0; elapsed < ms; elapsed++) {
    vi.advanceTimersByTime(1);
    await Promise.resolve();
  }
  await settle();
}
