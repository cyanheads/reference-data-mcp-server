/**
 * @fileoverview Reverse Unicode name lookup. Only stored names participate in substring search.
 * @module services/unicode/name-search
 */

import { notFound } from '@cyanheads/mcp-ts-core/errors';

const alphanumeric = (unit: number) => (unit >= 65 && unit <= 90) || (unit >= 48 && unit <= 57);

/** UAX44-LM2 tests the neighbours of a hyphen before stripping whitespace and underscores. */
function nameKey(name: string, whiteSpace: (unit: number) => boolean): string {
  let key = '';
  let medialOE = false;
  for (let i = 0; i < name.length; i++) {
    const unit = name.charCodeAt(i);
    if (unit === 95 || whiteSpace(unit)) continue;
    if (
      unit === 45 &&
      alphanumeric(name.charCodeAt(i - 1)) &&
      alphanumeric(name.charCodeAt(i + 1))
    ) {
      if (key === 'HANGULJUNGSEONGO' && name[i + 1] === 'E') medialOE = true;
      continue;
    }
    key += name[i];
  }
  return medialOE && key === 'HANGULJUNGSEONGOE' ? 'HANGULJUNGSEONGO-E' : key;
}

/** Build an exact index without expanding hexadecimal name ranges. */
export function createNameSearch(
  stored: ReadonlyMap<number, string>,
  aliases: ReadonlyMap<number, readonly { alias: string }[]>,
  hangul: Iterable<readonly [number, string]>,
  derivedPrefix: (cp: number) => string | null,
  whiteSpace: (unit: number) => boolean,
) {
  const exact = new Map<string, number>();
  for (const [cp, name] of stored) exact.set(nameKey(name, whiteSpace), cp);
  for (const [cp, name] of hangul) exact.set(nameKey(name, whiteSpace), cp);
  for (const [cp, list] of aliases) {
    for (const { alias } of list) exact.set(nameKey(alias, whiteSpace), cp);
  }

  function resolve(name: string) {
    const key = nameKey(name, whiteSpace);
    const hit = exact.get(key);
    if (hit !== undefined) return hit;
    // NR2 names end in the code point's own hex digits. Verify prefix, range and exact spelling.
    for (let width = 4; width <= 6; width++) {
      const cp = Number.parseInt(key.slice(-width), 16);
      if (!Number.isFinite(cp)) continue;
      const prefix = derivedPrefix(cp);
      if (
        prefix !== null &&
        key === nameKey(prefix + cp.toString(16).toUpperCase().padStart(4, '0'), whiteSpace)
      )
        return cp;
    }
    return;
  }

  return {
    suggestsName(query: string) {
      let inWord = false;
      let seenWord = false;
      for (let i = 0; i < query.length; i++) {
        const unit = query.charCodeAt(i);
        if (unit === 95 || whiteSpace(unit)) inWord = false;
        else if (!inWord) {
          if (seenWord) return resolve(query.toUpperCase()) !== undefined;
          seenWord = true;
          inWord = true;
        }
      }
      return false;
    },
    findByName(query: string) {
      const name = query.toUpperCase();
      const hit = resolve(name);
      if (hit !== undefined) return [hit];
      const terms = new Set<string>();
      let start = 0;
      for (let i = 0; i <= name.length; i++) {
        if (alphanumeric(name.charCodeAt(i))) continue;
        if (i > start) terms.add(name.slice(start, i));
        start = i + 1;
      }
      if (!terms.size)
        throw notFound('No search terms in the Unicode name.', {
          reason: 'no_match',
          recovery: {
            hint: 'Include a letter or digit from the Unicode name, or use by "text" to inspect literal characters.',
          },
        });
      const hits: number[] = [];
      for (const [cp, storedName] of stored) {
        let matches = true;
        for (const term of terms)
          if (!storedName.includes(term)) {
            matches = false;
            break;
          }
        if (matches) hits.push(cp);
      }
      if (!hits.length)
        throw notFound('No Unicode character matched that name.', { reason: 'no_match' });
      return hits;
    },
  };
}
