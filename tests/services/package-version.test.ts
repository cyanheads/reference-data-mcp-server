/**
 * @fileoverview Unit tests for portable dependency version resolution and timezone dataset_version formatting.
 * @module tests/services/package-version.test
 */

import { describe, expect, it } from 'vitest';
import { readPackageVersion } from '@/services/package-version.js';
import { DATASET_VERSION as TIMEZONE_DATASET_VERSION } from '@/services/timezone/timezone-service.js';

describe('readPackageVersion', () => {
  it.each(['countries-list', 'mime-db', '@vvo/tzdb'])(
    'resolves semver version for %s across Bun and Node',
    (pkgName) => {
      const version = readPackageVersion(pkgName);
      expect(version).toMatch(/^\d+\.\d+\.\d+/);
      // Cached second call returns the identical string
      expect(readPackageVersion(pkgName)).toBe(version);
    },
  );

  it('throws when the requested package is not installed', () => {
    expect(() => readPackageVersion('@cyanheads/nonexistent-pkg-999999')).toThrow();
  });
});

it('reports bundled IANA rules and the installed metadata version independently of ICU', () => {
  expect(TIMEZONE_DATASET_VERSION).toBe(
    `IANA tzdata 2026f, @vvo/tzdb ${readPackageVersion('@vvo/tzdb')}`,
  );
});
