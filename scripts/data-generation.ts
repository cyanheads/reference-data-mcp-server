/**
 * @fileoverview Verify cached source files and format generated data before replacing a module.
 * @module scripts/data-generation
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '..');

/** Cache downloads only after the bytes match the reviewed snapshot. */
export async function readPinnedSource(name: string, url: string, digest: string): Promise<Buffer> {
  const file = join(root, '.cache', name);
  const cached = existsSync(file);
  let bytes: Buffer;
  if (cached) {
    bytes = readFileSync(file);
  } else {
    const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
    if (!response.ok) throw new Error(`Download of ${name} failed with HTTP ${response.status}.`);
    bytes = Buffer.from(await response.arrayBuffer());
  }
  if (createHash('sha256').update(bytes).digest('hex') !== digest)
    throw new Error(
      `Unexpected snapshot for ${name}. Review the source and update its version and digest together.`,
    );
  if (!cached) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  return bytes;
}

/** Format in memory so a failed generation leaves the last usable table on disk. */
export function writeDataModule(name: string, source: string): void {
  const output = join('src', 'data', name);
  const formatted = execFileSync('bun', ['run', 'biome', 'format', `--stdin-file-path=${output}`], {
    cwd: root,
    input: source,
    timeout: 60_000,
  });
  if (!formatted.length) throw new Error(`Empty generated module for ${name}`);
  writeFileSync(join(root, output), formatted);
}
