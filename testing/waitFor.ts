/** Retries `check` every 50 ms until it stops throwing, for about a second, and returns its result; a faked clock does not stop it. */
export async function waitFor<T>(check: () => T | Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await check();
    } catch (error) {
      if (attempt >= 20) throw error;
      await Bun.sleep(50);
    }
  }
}
