/**
 * @fileoverview Portable npm dependency version reader for dataset_version reporting.
 * Resolves a package's entry point and walks upward to its own package.json instead of
 * requiring `<pkg>/package.json`, which Node >=24 rejects with ERR_PACKAGE_PATH_NOT_EXPORTED
 * when a package declares `"exports"` without `"./package.json"` (e.g., `countries-list`).
 * @module services/package-version
 */

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const requireFromHere = createRequire(import.meta.url);
const versionCache = new Map<string, string>();

/**
 * Reads and caches the `version` field from an installed dependency's `package.json`.
 * Throws if the package cannot be resolved or no matching `package.json` is found.
 */
export function readPackageVersion(pkgName: string): string {
  const cached = versionCache.get(pkgName);
  if (cached !== undefined) return cached;

  const entryPath = requireFromHere.resolve(pkgName);
  let dir = dirname(entryPath);

  while (true) {
    const pkgPath = join(dir, 'package.json');
    if (existsSync(pkgPath)) {
      const parsed = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
        name?: unknown;
        version?: unknown;
      };
      if (
        parsed.name === pkgName &&
        typeof parsed.version === 'string' &&
        parsed.version.length > 0
      ) {
        versionCache.set(pkgName, parsed.version);
        return parsed.version;
      }
    }
    const parent = dirname(dir);
    if (parent === dir) {
      throw new Error(`Could not locate package.json for dependency "${pkgName}".`);
    }
    dir = parent;
  }
}
