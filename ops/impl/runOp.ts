import { join } from "node:path";

/** Runs `ops/<op>.ts` as `arrmatura-support <op>` does, in `cwd`: its exit code and its output. */
export async function runOp(op: string, cwd: string, ...args: string[]) {
  const script = join(import.meta.dir, "..", `${op}.ts`);
  const child = Bun.spawn([process.execPath, script, ...args], { cwd, stdout: "pipe", stderr: "pipe" });
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return { code, stdout, stderr };
}
