import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.join(process.cwd(), ".cache");

function fileFor(key: string): string {
  const safe = key.replace(/[^\w.-]/g, "_").slice(0, 80);
  return path.join(ROOT, `${safe}-${createHash("sha256").update(key).digest("hex").slice(0, 12)}`);
}

export async function readCache(key: string, maxAgeMs = Infinity): Promise<string | null> {
  const file = fileFor(key);
  try {
    if (Date.now() - (await stat(file)).mtimeMs > maxAgeMs) return null;
    return await readFile(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

/** Writes to a temporary file first, so a crash never leaves half a file behind. */
export async function writeCache(key: string, value: string): Promise<void> {
  const file = fileFor(key);
  const temporary = `${file}.${randomUUID()}.tmp`;
  await mkdir(ROOT, { recursive: true });
  await writeFile(temporary, value);
  await rename(temporary, file);
}
