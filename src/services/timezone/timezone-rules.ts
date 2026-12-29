/**
 * @fileoverview Index the bundled IANA rules by exact spelling and UTC instant.
 * @module services/timezone/timezone-rules
 */
import {
  ZONE_COUNTRIES,
  ZONE_HISTORY,
  ZONE_LINKS,
  ZONE_SCHEDULES,
  ZONE_STATES,
} from '../../data/timezone-rules.js';
import type { TimezoneTransition } from './types.js';

function required<T>(value: T | undefined): T {
  if (value === undefined) throw new Error('Missing entry in bundled timezone rules.');
  return value;
}

const countries = new Map<string, string>();
const byCountry = new Map<string, string[]>();
for (const row of ZONE_COUNTRIES.split(';')) {
  const [cc, id] = row.split(' ');
  if (!cc || !id) throw new Error('Invalid zone.tab row.');
  countries.set(id, cc);
  const ids = byCountry.get(cc) ?? [];
  ids.push(id);
  byCountry.set(cc, ids);
}

/** Return zone.tab spellings, including links explicitly listed by IANA. */
export function getTimezonesByCountry(code: string): string[] {
  return byCountry.get(code.toUpperCase())?.slice() ?? [];
}

/** A backward link does not inherit the countries of its target. */
export function zoneCountries(id: string, fallback: string[] = []): string[] {
  const country = countries.get(id);
  return country ? [country] : fallback;
}

interface State {
  base: number;
  name: string;
  offset: number;
  standard: string | null;
}

interface Period {
  startMs: number;
  state: State;
}

const states = ZONE_STATES.split(';').map((row): State => {
  const [offset, base, name, standard] = row.split(',');
  return {
    offset: Number(offset),
    base: Number(base),
    name: required(name),
    standard: standard || null,
  };
});

function decodeTimes(row: string) {
  return row.split(',').map((pair) => {
    const [time, index] = pair.split(':');
    return {
      startMs: time ? Number.parseInt(time, 36) * 1000 : -Infinity,
      index: Number.parseInt(required(index), 36),
    };
  });
}

const schedules = ZONE_SCHEDULES.split(';').map((row) => (row ? decodeTimes(row) : []));
const zones = new Map<string, Period[]>();
for (const row of ZONE_HISTORY.split(';')) {
  const [id, history, schedule, indices] = row.split('|');
  const periods = decodeTimes(required(history)).map(({ startMs, index }) => ({
    startMs,
    state: required(states[index]),
  }));
  const cycleStates = required(indices)
    .split(',')
    .map((i) => states[Number(i)]);
  for (const { startMs, index } of required(schedules[Number(schedule)])) {
    periods.push({ startMs, state: required(cycleStates[index]) });
  }
  zones.set(required(id), periods);
}
for (const row of ZONE_LINKS.split(';')) {
  const [id, target] = row.split(' ');
  zones.set(required(id), required(zones.get(required(target))));
}

/** Named IDs, including legacy links, with their published spelling. */
export const zoneIds = [...zones.keys()];

/** Signed fixed offsets are conversion operands only. */
export function fixedOffsetSeconds(id: string): number | undefined {
  const match = /^([+−-])([01]\d|2[0-3])(?::?([0-5]\d))?$/.exec(id);
  return match
    ? (match[1] === '+' ? 1 : -1) * (Number(match[2]) * 3600 + Number(match[3] ?? 0) * 60)
    : undefined;
}

const cycleMs = Date.UTC(2500, 0) - Date.UTC(2100, 0);
const cycleStartMs = Date.UTC(2100, 0);

/**
 * Future schedules repeat every 400 years. The generator includes 2099 and 2500
 * so either neighbor of a mapped date is still in the table. A permanent zone
 * keeps its original last boundary, even thousands of years after it changed.
 */
function locate(periods: Period[], utcMs: number) {
  const shiftMs =
    required(periods.at(-1)).startMs >= cycleStartMs
      ? Math.max(0, Math.floor((utcMs - cycleStartMs) / cycleMs)) * cycleMs
      : 0;
  let low = 0,
    high = periods.length;
  while (low + 1 < high) {
    const mid = (low + high) >>> 1;
    if (required(periods[mid]).startMs <= utcMs - shiftMs) low = mid;
    else high = mid;
  }
  return { index: low, shiftMs };
}

/** Effective offset, retaining the second precision of local mean time. */
export function offsetSeconds(id: string, utcMs: number): number {
  const fixed = fixedOffsetSeconds(id);
  if (fixed !== undefined) return fixed;
  const periods = required(zones.get(id));
  return required(periods[locate(periods, utcMs).index]).state.offset;
}

/** Collect all offsets that can map the supplied local clock to a UTC instant. */
export function wallOffsets(id: string, wallMs: number): Set<number> {
  const fixed = fixedOffsetSeconds(id);
  if (fixed !== undefined) return new Set([fixed]);
  const periods = required(zones.get(id));
  // Every offset in the pinned database is strictly inside ±24 hours.
  const { index, shiftMs } = locate(periods, wallMs - 86400000);
  const values = new Set<number>();
  for (let i = index; i < periods.length; i++) {
    const period = required(periods[i]);
    if (period.startMs + shiftMs > wallMs + 86400000) break;
    values.add(period.state.offset);
  }
  return values;
}

/** Include even brief intervals and changes of name without a change of offset. */
export function abbreviationZones(query: string, year: number): string[] {
  const name = query.trim().toUpperCase();
  if (!/^[A-Z]{3,6}$/.test(name)) return [];
  const start = new Date(0).setUTCFullYear(year);
  const end = new Date(0).setUTCFullYear(year + 1);
  const matches: string[] = [];
  for (const id of countries.keys()) {
    const periods = required(zones.get(id));
    const { index, shiftMs } = locate(periods, start);
    for (let i = index; i < periods.length; i++) {
      const period = required(periods[i]);
      if (period.startMs + shiftMs >= end) break;
      if (period.state.name.toUpperCase() === name) {
        matches.push(id);
        break;
      }
    }
  }
  return matches.sort();
}

/** ISO offset. Historical offsets can include seconds. */
export function formatOffset(seconds: number): string {
  const time = new Date(Math.abs(seconds) * 1000).toISOString().slice(11, seconds % 60 ? 19 : 16);
  return `${seconds < 0 ? '-' : '+'}${time}`;
}

/** UTC or local wall-clock time, preserving years below 100. */
export function isoSeconds(ms: number): string {
  return new Date(ms).toISOString().slice(0, -5);
}

function displayName(name: string | null, seconds: number) {
  if (!name || !/^[+-]/.test(name)) return name;
  if (!seconds) return 'GMT';
  return `GMT${formatOffset(seconds)
    .replace(/^([+-])0/, '$1')
    .replace(/:00$/, '')}`;
}

function transition(
  periods: Period[],
  index: number,
  shiftMs: number,
  direction: 1 | -1,
): TimezoneTransition | null {
  for (let i = index; i > 0 && i < periods.length; i += direction) {
    const before = required(periods[i - 1]).state.offset;
    const { startMs, state } = required(periods[i]);
    if (state.offset === before) continue;
    const at = startMs + shiftMs;
    return {
      at: `${isoSeconds(at)}Z`,
      local_before: isoSeconds(at + before * 1000),
      local_after: isoSeconds(at + state.offset * 1000),
      offset_before: formatOffset(before),
      offset_after: formatOffset(state.offset),
      dst_after: state.base !== state.offset,
    };
  }
  return null;
}

/** Current state and nearest actual offset changes around a single UTC instant. */
export function zoneState(id: string, utcMs: number) {
  const periods = required(zones.get(id));
  const { index, shiftMs } = locate(periods, utcMs);
  const { offset, base, name, standard } = required(periods[index]).state;
  return {
    current_offset_hours: offset / 3600,
    standard_offset_hours: base / 3600,
    dst_active: offset !== base,
    dst_abbreviation: offset === base ? null : displayName(name, offset),
    standard_abbreviation: displayName(standard, base),
    previous_transition: transition(periods, index, shiftMs, -1),
    next_transition: transition(periods, index + 1, shiftMs, 1),
  };
}
