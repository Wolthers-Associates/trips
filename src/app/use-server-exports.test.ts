import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Next treats every export of a "use server" file as a server action, including
// `export type { X }` and `export { X }`: the build then registers `X` at runtime,
// and loading the file throws "X is not defined", breaking every action in it.
// Declarations (`export async function`, `export type X = …`) are fine.

const SRC = path.join(__dirname, "..");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "node_modules" ? [] : sourceFiles(full);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [full] : [];
  });
}

const useServerFiles = sourceFiles(SRC).filter((file) => /^\s*["']use server["'];?/.test(readFileSync(file, "utf8")));

describe('"use server" files', () => {
  it("are found", () => {
    expect(useServerFiles.length).toBeGreaterThan(0);
  });

  it.each(useServerFiles.map((file) => [path.relative(SRC, file), file]))("%s exports only declarations", (_name, file) => {
    const reExports = readFileSync(file, "utf8")
      .split("\n")
      .filter((line) => /^export\s+(type\s+)?(\{|\*)/.test(line.trim()));
    expect(reExports).toEqual([]);
  });
});
