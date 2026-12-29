#!/usr/bin/env bun
/**
 * @fileoverview Compile pinned rearguard data into UTC intervals with era-specific base offsets.
 * Requires tar, awk and zic (TZif v2+). Run bun run generate:timezone-rules.
 * @module scripts/generate-timezone-rules
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { readPinnedSource } from './data-generation.js';

const version = '2026f';
const icu = '78.1';
const cache = join(import.meta.dirname, '..', '.cache', 'tzdata');

const archive = `tzdata${version}.tar.gz`;
const [, icuZones] = await Promise.all([
  readPinnedSource(
    `tzdata/${archive}`,
    `https://data.iana.org/time-zones/releases/${archive}`,
    '01b4a91cec5167ed48c11e8ab78f2048cead78ce94b0cafcad0ae8c5a3044d3d',
  ),
  readPinnedSource(
    `tzdata/icuzones-${icu}`,
    `https://raw.githubusercontent.com/unicode-org/icu/release-${icu}/icu4c/source/tools/tzcode/icuzones`,
    'c71c3ee4c0d99d5e8eb4692817cd29f449722b738f5b949777c754d6481379d9',
  ),
]);
const files =
  'africa antarctica asia australasia europe northamerica southamerica etcetera backward'.split(
    ' ',
  );
const options = { cwd: cache, timeout: 60000, encoding: 'utf8' } as const;
execFileSync('tar', ['-xzf', archive, 'version', 'zone.tab', 'ziguard.awk', ...files], options);
assert.equal(readFileSync(join(cache, 'version'), 'utf8').trim(), version);
const rearguard = execFileSync(
  'awk',
  ['-v', 'DATAFORM=rearguard', '-f', 'ziguard.awk', ...files],
  options,
);
// Retain named legacy IDs. Bare ICU abbreviations and placeholder zones have no place here.
const legacy = icuZones
  .toString()
  .split('\n')
  .filter((line) =>
    /^(?:Rule\s+SystemV|Zone\s+SystemV\/|\s+-\d+:00\s+SystemV|Link\s+\S+\s+\S+\/)/.test(line),
  )
  .join('\n');

/** Table indices are assigned in first-seen order and serialized into the zone records. */
function intern<T>(table: T[], value: T): number {
  const index = table.indexOf(value);
  return index === -1 ? table.push(value) - 1 : index;
}

const zones = new Map<string, number[]>();
const links = new Map<string, string>();
const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
let bases: number[] = [];
const input: string[] = [];
const tagged: string[] = [];
for (const line of `${rearguard}\n${legacy}`.split('\n')) {
  const trimmed = line.split('#')[0]?.trim();
  if (!trimmed) continue;
  const parts = trimmed.split(/\s+/);
  if (parts[0] === 'Link') {
    assert(parts[2] && parts[1], trimmed);
    links.set(parts[2], parts[1]);
    continue;
  }
  if (parts[0] === 'Rule') {
    // Expand an entire repeating Gregorian cycle, with a year on each side for boundary lookups.
    if (parts[3] === 'max') parts[3] = '2502';
    else assert(parts[3] === 'only' || Number(parts[3]) < 2099, trimmed);
    input.push(parts.join('\t'));
  } else {
    input.push(parts.join('\t'));
    const start = parts[0] === 'Zone' ? 2 : 0;
    if (start) {
      bases = [];
      assert(parts[1], trimmed);
      zones.set(parts[1], bases);
    }
    const base = parts[start];
    assert(base, trimmed);
    const [h, m = 0, s = 0] = base.replace(/^-/, '').split(':').map(Number);
    assert(h !== undefined);
    const seconds = (base.startsWith('-') ? -1 : 1) * (h * 3600 + m * 60 + s);
    assert(Number.isInteger(seconds), trimmed);
    // TZif omits the standard base. Compile a parallel timeline carrying a base key
    // in place of the abbreviation. This preserves even DST-to-DST changes of base.
    const key = letters[intern(bases, seconds)];
    assert(key);
    parts[start + 2] = key.repeat(3);
  }
  tagged.push(parts.join('\t'));
}
for (const [dir, lines] of [
  ['rules', input],
  ['bases', tagged],
] as const) {
  writeFileSync(join(cache, `${dir}.zi`), `${lines.join('\n')}\n`);
  execFileSync('zic', ['-b', 'fat', '-d', dir, `${dir}.zi`], options);
}

interface Period {
  at: number;
  base: number;
  dst: boolean;
  name: string;
  offset: number;
}

/** Skip the TZif compatibility block, then decode the 64-bit block (RFC 9636 §3). */
function timeline(id: string, dir: string) {
  const data = readFileSync(join(cache, dir, id));
  assert.match(data.toString('ascii', 0, 5), /^TZif[234]$/);
  const count = (base: number, i: number) => data.readUInt32BE(base + 20 + 4 * i);
  const header =
    44 +
    count(0, 0) +
    count(0, 1) +
    count(0, 2) * 8 +
    count(0, 3) * 5 +
    count(0, 4) * 6 +
    count(0, 5);
  const n = count(header, 3);
  const types = count(header, 4);
  const times = header + 44;
  const indices = times + n * 8;
  const table = indices + n;
  const names = table + types * 6;
  const result: Omit<Period, 'base'>[] = [];
  for (let i = -1; i < n; i++) {
    const at = i < 0 ? -Infinity : Number(data.readBigInt64BE(times + i * 8));
    if (at >= Date.UTC(2501, 0) / 1000) break;
    const pos = table + 6 * (i < 0 ? 0 : data.readUInt8(indices + i));
    const offset = data.readInt32BE(pos);
    const dst = Boolean(data[pos + 4]);
    assert(Math.abs(offset) < 86400, id);
    const first = names + data.readUInt8(pos + 5);
    const name = data.toString('ascii', first, data.indexOf(0, first));
    result.push({ at, offset, dst, name });
  }
  return result;
}

function periods(id: string, bases: number[]): Period[] {
  const rules = timeline(id, 'rules');
  const tagged = timeline(id, 'bases');
  const result: Period[] = [];
  let r = 0,
    b = 0;
  for (const at of [...new Set([...rules, ...tagged].map((x) => x.at))].sort((a, b) => a - b)) {
    if (rules[r + 1]?.at === at) r++;
    if (tagged[b + 1]?.at === at) b++;
    const rule = rules[r];
    const marker = tagged[b];
    assert(rule && marker, id);
    const { name, offset, dst } = rule;
    const base = bases[letters.indexOf(marker.name.charAt(0))];
    assert(base !== undefined);
    assert.equal(marker.offset, offset, id);
    assert.equal(dst, base !== offset, `${id} at ${at}`);
    const previous = result.at(-1);
    if (previous?.offset === offset && previous.name === name && previous.base === base) continue;
    result.push({ at, offset, dst, base, name });
  }
  return result;
}

const states: string[] = [];
const schedules: string[] = [];
const rows: string[] = [];
for (const [id, bases] of zones) {
  const all = periods(id, bases);
  const history: string[] = [];
  const cycle: string[] = [];
  const cycleStates: number[] = [];
  for (const [index, p] of all.entries()) {
    // Match the closest standard period with this exact base, even across multi-year DST.
    let standard: string | undefined;
    for (let d = 0; d < all.length; d++) {
      const match = [all[index - d], all[index + d]].find(
        (row) => row && !row.dst && row.base === p.base,
      );
      if (match) {
        standard = match.name;
        break;
      }
    }
    const state = [p.offset, p.base, p.name, standard].join(',');
    const stateId = intern(states, state);
    if (p.at < Date.UTC(2100, 0) / 1000) {
      history.push(`${index ? p.at.toString(36) : ''}:${stateId.toString(36)}`);
    } else {
      cycle.push(`${p.at.toString(36)}:${intern(cycleStates, stateId)}`);
    }
  }
  // The pinned release has two seasonal changes each year for all recurring zones.
  if (cycle.length) assert.equal(cycle.length, 802, id);
  const tail = cycle.join(',');
  rows.push([id, history.join(','), intern(schedules, tail), cycleStates.join(',')].join('|'));
}
const countries = readFileSync(join(cache, 'zone.tab'), 'utf8')
  .split('\n')
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => {
    const [cc, , id] = line.split('\t');
    assert(id && (zones.has(id) || links.has(id)));
    return `${cc} ${id}`;
  });
for (const target of links.values()) assert(zones.has(target), target);
const moduleText = [
  `/**\n * @fileoverview Generated by scripts/generate-timezone-rules.ts from IANA tzdata ${version}\n * (rearguard) and Unicode ICU ${icu} icuzones for legacy IDs. See NOTICE for attribution.\n * @module data/timezone-rules\n */\n`,
  `export const TZDATA_VERSION = '${version}';`,
  ...Object.entries({
    ZONE_COUNTRIES: countries,
    ZONE_LINKS: [...links].map((pair) => pair.join(' ')),
    ZONE_STATES: states,
    ZONE_SCHEDULES: schedules,
    ZONE_HISTORY: rows,
  }).map(([name, values]) => `export const ${name}: string =\n  '${values.join(';')}';`),
].join('\n');
writeFileSync(
  join(import.meta.dirname, '..', 'src', 'data', 'timezone-rules.ts'),
  `${moduleText}\n`,
);
console.log(
  `${version}: ${zones.size} zones, ${links.size} links, ${countries.length} country rows, ${states.length} states, ${schedules.length} schedules`,
);
