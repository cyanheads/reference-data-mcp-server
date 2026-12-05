/**
 * @fileoverview Unit tests for portable dependency version resolution and timezone dataset_version formatting.
 * @module tests/services/package-version.test
 */

import { describe, expect, it } from 'vitest';
import { readPackageVersion } from '@/services/package-version.js';
import {
  formatTimezoneDatasetVersion,
  DATASET_VERSION as TIMEZONE_DATASET_VERSION,
} from '@/services/timezone/timezone-service.js';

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

describe('formatTimezoneDatasetVersion', () => {
  it('prefers IANA tzdata when process.versions.tz is present (Node >=24)', () => {
    expect(formatTimezoneDatasetVersion('6.209.0', { tz: '2026e', icu: '79.1' })).toBe(
      'IANA tzdata 2026e, @vvo/tzdb 6.209.0',
    );
  });

  it('falls back to ICU when tz is absent or empty (Bun)', () => {
    expect(formatTimezoneDatasetVersion('6.209.0', { icu: '78.1' })).toBe(
      'ICU 78.1, @vvo/tzdb 6.209.0',
    );
    expect(formatTimezoneDatasetVersion('6.209.0', { tz: '', icu: '78.1' })).toBe(
      'ICU 78.1, @vvo/tzdb 6.209.0',
    );
  });

  it('falls back to @vvo/tzdb alone when neither tz nor icu is exposed', () => {
    expect(formatTimezoneDatasetVersion('6.209.0', {})).toBe('@vvo/tzdb 6.209.0');
    expect(formatTimezoneDatasetVersion('6.209.0', { tz: '', icu: '' })).toBe('@vvo/tzdb 6.209.0');
  });

  it('computes DATASET_VERSION from the active runtime', () => {
    const tzdbVersion = readPackageVersion('@vvo/tzdb');
    const { tz, icu } = process.versions as Readonly<{ icu?: string; tz?: string }>;
    if (tz) {
      expect(TIMEZONE_DATASET_VERSION).toBe(`IANA tzdata ${tz}, @vvo/tzdb ${tzdbVersion}`);
    } else if (icu) {
      expect(TIMEZONE_DATASET_VERSION).toBe(`ICU ${icu}, @vvo/tzdb ${tzdbVersion}`);
    } else {
      expect(TIMEZONE_DATASET_VERSION).toBe(`@vvo/tzdb ${tzdbVersion}`);
    }
  });
});
