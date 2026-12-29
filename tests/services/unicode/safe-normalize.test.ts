/**
 * @fileoverview Normalization of caller text at and past the Stream-Safe limit.
 * @module tests/services/unicode/safe-normalize
 */

import { describe, expect, it } from 'vitest';
import { safeNormalize } from '@/services/unicode/safe-normalize.js';

const marks = (count: number) => '\u0301\u0327'.repeat(count).slice(0, count);

describe('safeNormalize', () => {
  it.each([
    ['A\u030A', 'NFC', '\u00C5'],
    ['\u212B', 'NFC', '\u00C5'],
    ['\u210F', 'NFC', '\u210F'],
    ['\u210F', 'NFKC', '\u0127'],
    ['\uFF21\u2082', 'NFKC', 'A2'],
    ['', 'NFC', ''],
  ] as const)('normalizes %j to %s', (text, form, expected) => {
    expect(safeNormalize(text, form)).toBe(expected);
  });

  it('reorders 30 marks in a row and returns a longer run as sent', () => {
    expect(safeNormalize(`x${marks(30)}`, 'NFC')).toBe(
      `x${'\u0327'.repeat(15)}${'\u0301'.repeat(15)}`,
    );
    expect(safeNormalize(`x${marks(31)}`, 'NFC')).toBe(`x${marks(31)}`);
    expect(safeNormalize(`x${'\u0301\uFF9E'.repeat(16)}`, 'NFKC')).toBe(
      `x${'\u0301\uFF9E'.repeat(16)}`,
    );
  });

  it('grows linearly with the length of the text', () => {
    const cost = (size: number) => {
      const text = `x${marks(size)}`;
      let least = Number.POSITIVE_INFINITY;
      for (let run = 0; run < 3; run++) {
        const start = process.threadCpuUsage();
        for (let call = 0; call < 50; call++) safeNormalize(text, 'NFKC');
        const { user, system } = process.threadCpuUsage(start);
        least = Math.min(least, user + system);
      }
      return least;
    };
    for (let size = 5_000; size <= 320_000; size *= 2) expect(cost(size)).toBeLessThan(500_000);
  }, 0);
});
