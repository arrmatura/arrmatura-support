import { onTestFinished } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { writeFileContent } from "arrmatura-host/files";

/** A project in a temp folder, removed when the running test ends: path → content, an object written as JSON. */
export function tempTree(files: Record<string, string | object>): string {
  const dir = mkdtempSync(join(tmpdir(), "arrmatura-support-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  for (const [path, content] of Object.entries(files)) {
    writeFileContent(join(dir, path), typeof content === "string" ? content : JSON.stringify(content));
  }
  return dir;
}
