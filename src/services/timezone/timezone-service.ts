/**
 * @fileoverview Timezone service — IANA timezone lookup, offset computation, and conversion.
 * Core offsets use Node.js Intl API; supplementary metadata from @vvo/tzdb.
 * @module services/timezone/timezone-service
 */

import type { Context } from '@cyanheads/mcp-ts-core';
import { getTimeZones } from '@vvo/tzdb';
import { readPackageVersion } from '../package-version.js';
import { TimezoneResolver } from './timezone-resolver.js';
import type {
  AmbiguousOccurrence,
  ConversionOutcome,
  DatetimeIssue,
  TimezoneCandidate,
  TimezoneRecord,
} from './types.js';

/** Formats the timezone dataset version string from runtime tzdata/ICU versions and `@vvo/tzdb`. */
export function formatTimezoneDatasetVersion(
  tzdbVersion: string,
  versions: Readonly<{ icu?: string; tz?: string }> = process.versions as Readonly<{
    icu?: string;
    tz?: string;
  }>,
): string {
  const { tz, icu } = versions;
  if (tz) return `IANA tzdata ${tz}, @vvo/tzdb ${tzdbVersion}`;
  if (icu) return `ICU ${icu}, @vvo/tzdb ${tzdbVersion}`;
  return `@vvo/tzdb ${tzdbVersion}`;
}

/** Version of the runtime timezone database and bundled `@vvo/tzdb` metadata. */
export const DATASET_VERSION = formatTimezoneDatasetVersion(readPackageVersion('@vvo/tzdb'));

const TWELVE_HOURS_MS = 12 * 60 * 60 * 1000;
const LOCAL_DATETIME_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/;

interface LocalDatetimeParts {
  day: number;
  hour: number;
  minute: number;
  month: number;
  second: number;
  year: number;
}

interface WallClockInstant {
  offsetMinutes: number;
  utcMs: number;
}

/** Format UTC offset minutes as "+HH:MM" or "-HH:MM" */
function formatOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const h = Math.floor(abs / 60)
    .toString()
    .padStart(2, '0');
  const m = (abs % 60).toString().padStart(2, '0');
  return `${sign}${h}:${m}`;
}

/** Format a UTC epoch ms timestamp as ISO 8601 without fractional seconds. */
function formatUtcIso(utcMs: number): string {
  return new Date(utcMs).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/** Get current UTC offset in minutes for a timezone using Intl */
function getIntlOffsetMinutes(ianaId: string, at?: Date): number {
  const date = at ?? new Date();
  // Use Intl to get the offset: format a UTC timestamp and compare to local
  const utcMs = date.getTime();
  const localStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: ianaId,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(date);

  // Parse the formatted local time back to a Date
  const [datePart, timePart] = localStr.split(', ');
  if (!datePart || !timePart) return 0;
  const [year = 0, month = 1, day = 1] = datePart.split('-').map(Number);
  const [hour = 0, minute = 0, second = 0] = timePart.split(':').map(Number);
  const localMs = Date.UTC(year, month - 1, day, hour, minute, second);
  return Math.round((localMs - utcMs) / 60000);
}

/** Format a Date as a local ISO 8601 datetime string (no offset suffix) using UTC getters */
function formatLocalDatetime(d: Date): string {
  return [
    d.getUTCFullYear(),
    '-',
    String(d.getUTCMonth() + 1).padStart(2, '0'),
    '-',
    String(d.getUTCDate()).padStart(2, '0'),
    'T',
    String(d.getUTCHours()).padStart(2, '0'),
    ':',
    String(d.getUTCMinutes()).padStart(2, '0'),
    ':',
    String(d.getUTCSeconds()).padStart(2, '0'),
  ].join('');
}

function parseLocalDatetime(datetime: string): LocalDatetimeParts | undefined {
  const match = LOCAL_DATETIME_RE.exec(datetime);
  if (!match) return undefined;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6]),
  };
}

/**
 * Resolve all valid UTC instants for a local wall-clock datetime in a zone, sorted ascending.
 * Anchors `approx` from the offset at `wallUtcMs`, samples offsets at `approx - 12h`,
 * `wallUtcMs`, and `approx + 12h` (covering 30m, 60m, and 120m transitions), and retains
 * each distinct offset whose `u = wallUtcMs - off` round-trips with `offset(u) === off`.
 * Returns `[]` for spring-forward gaps, 1 instant for ordinary times, and 2 instants
 * `[earlier, later]` for DST fall-back repeated times.
 */
function resolveWallClockInstants(c: LocalDatetimeParts, resolvedTz: string): WallClockInstant[] {
  const wallUtcMs = Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute, c.second);
  const initialOffsetMin = getIntlOffsetMinutes(resolvedTz, new Date(wallUtcMs));
  const approxUtcMs = wallUtcMs - initialOffsetMin * 60_000;

  const candidateOffsets = new Set<number>([
    getIntlOffsetMinutes(resolvedTz, new Date(approxUtcMs - TWELVE_HOURS_MS)),
    initialOffsetMin,
    getIntlOffsetMinutes(resolvedTz, new Date(approxUtcMs + TWELVE_HOURS_MS)),
  ]);

  const instants: WallClockInstant[] = [];
  for (const offsetMinutes of candidateOffsets) {
    const utcMs = wallUtcMs - offsetMinutes * 60_000;
    if (getIntlOffsetMinutes(resolvedTz, new Date(utcMs)) === offsetMinutes) {
      instants.push({ utcMs, offsetMinutes });
    }
  }
  instants.sort((a, b) => a.utcMs - b.utcMs);
  return instants;
}

/** Get timezone abbreviation using Intl */
function getIntlAbbreviation(ianaId: string, at?: Date): string | null {
  const date = at ?? new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: ianaId,
      timeZoneName: 'short',
    }).formatToParts(date);
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? null;
  } catch {
    return null;
  }
}

export class TimezoneService {
  private readonly byIana: Map<
    string,
    { cities: string[]; countries: string[]; alternates: string[] }
  > = new Map();
  private readonly byCountry: Map<string, string[]> = new Map();
  private readonly resolver: TimezoneResolver;

  constructor() {
    const rows = getTimeZones();
    this.resolver = new TimezoneResolver(rows);
    for (const { name, mainCities, countryCode, group } of rows) {
      this.byIana.set(name, {
        cities: mainCities,
        countries: [countryCode],
        alternates: group.filter((id) => id !== name),
      });
      const existing = this.byCountry.get(countryCode) ?? [];
      existing.push(name);
      this.byCountry.set(countryCode, existing);
    }
  }

  /** Resolve an exact ID and build its record, without city or country lookup. */
  readNamedZone(query: string): TimezoneRecord | undefined {
    const id = this.resolver.exactId(query);
    return id ? this.buildRecord(id) : undefined;
  }

  /** Resolve conversion operands to candidate IANA IDs, including exact numeric UTC offsets. */
  conversionCandidates(query: string): string[] {
    return this.resolver.candidates(query, true);
  }

  /** Resolve conversion operands with populated country metadata for ambiguity recovery. */
  conversionCandidateDetails(query: string): TimezoneCandidate[] {
    return this.resolver.resolveCandidates(query, true).map(({ iana_id, countries }) => ({
      iana_id,
      countries: this.byIana.get(iana_id)?.countries ?? countries,
    }));
  }

  /**
   * Validate that a format-checked local datetime is actually convertible from the source
   * zone, catching two silent-corruption cases the raw Date.UTC() path in convert() would
   * otherwise normalize away:
   *   1. Out-of-range calendar components (e.g. 2026-02-30, month 13, hour 25) — Date.UTC
   *      rolls these over, so round-trip the UTC getters against the parsed components.
   *   2. DST spring-forward gap — a wall-clock instant skipped by the clock jumping forward,
   *      which never physically occurs in the source zone (0 resolved instants).
   *
   * Returns null when convertible, or a DatetimeIssue for the handler to raise as
   * invalid_datetime. The handler calls this after resolving the source timezone.
   */
  validateConvertibleDatetime(datetime: string, resolvedFromTz: string): DatetimeIssue | null {
    const parts = parseLocalDatetime(datetime);
    // Format is enforced by the tool's input schema; a mismatch here has nothing to add.
    if (!parts) return null;
    const { year, month, day, hour, minute, second } = parts;

    // (1) Range / calendar validity — Date.UTC silently normalizes overflow, so compare back.
    const asUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
    if (
      asUtc.getUTCFullYear() !== year ||
      asUtc.getUTCMonth() !== month - 1 ||
      asUtc.getUTCDate() !== day ||
      asUtc.getUTCHours() !== hour ||
      asUtc.getUTCMinutes() !== minute ||
      asUtc.getUTCSeconds() !== second
    ) {
      return {
        message: `Datetime "${datetime}" has out-of-range calendar components (e.g. month past 12, a day the month lacks such as February 30, or hour past 23).`,
        hint: 'Use a real calendar date and 24-hour time, e.g. "2026-05-24T15:30:00".',
      };
    }

    // (2) DST spring-forward gap — no valid UTC instant maps to this wall clock in the zone.
    if (resolveWallClockInstants(parts, resolvedFromTz).length === 0) {
      return {
        message: `Datetime "${datetime}" falls in a daylight-saving spring-forward gap in ${resolvedFromTz} — the clock jumps forward, so this wall-clock time never occurs.`,
        hint: 'Pick a time outside the skipped transition window (times inside the jump do not exist).',
      };
    }

    return null;
  }

  /** Get timezones for a country code (alpha2) */
  getTimezonesByCountry(countryCode: string): string[] {
    return this.byCountry.get(countryCode.toUpperCase()) ?? [];
  }

  private buildRecord(ianaId: string, at?: Date, fallbackCountries?: string[]): TimezoneRecord {
    const date = at ?? new Date();
    const year = date.getUTCFullYear();
    const jan = new Date(Date.UTC(year, 0, 15, 12));
    const jul = new Date(Date.UTC(year, 6, 15, 12));
    const janOffset = getIntlOffsetMinutes(ianaId, jan);
    const julOffset = getIntlOffsetMinutes(ianaId, jul);
    const standard_offset_minutes = Math.min(janOffset, julOffset);
    const standardDate = janOffset <= julOffset ? jan : jul;
    const current_offset_minutes = getIntlOffsetMinutes(ianaId, date);
    const dst_active = current_offset_minutes !== standard_offset_minutes;
    const meta = this.byIana.get(ianaId);

    return {
      iana_id: ianaId,
      current_offset_hours: Math.round(current_offset_minutes * 100) / 6000, // minutes → hours with 2 decimal precision
      standard_offset_hours: Math.round(standard_offset_minutes * 100) / 6000,
      dst_active,
      dst_abbreviation: dst_active ? getIntlAbbreviation(ianaId, date) : null,
      standard_abbreviation: getIntlAbbreviation(ianaId, standardDate),
      major_cities: meta?.cities ?? [],
      countries: meta?.countries ?? fallbackCountries ?? [],
      alternate_names: meta?.alternates ?? [],
    };
  }

  lookup(
    query: string,
    by: 'iana' | 'country' | 'auto',
    at: Date | undefined,
    ctx: Context,
  ): TimezoneRecord[] | undefined {
    ctx.log.debug('Timezone lookup', { query, by });

    if (by === 'country' || (by === 'auto' && query.length === 2 && /^[A-Za-z]{2}$/.test(query))) {
      const tzIds = this.byCountry.get(query.toUpperCase()) ?? [];
      if (tzIds.length === 0) {
        // If auto and nothing found by country, fall through to IANA
        if (by === 'country') {
          return undefined;
        }
      } else {
        return tzIds.map((id) => this.buildRecord(id, at));
      }
    }

    const candidates = this.resolver.resolveCandidates(query);
    return candidates.length > 0
      ? candidates.map(({ iana_id, countries }) => this.buildRecord(iana_id, at, countries))
      : undefined;
  }

  /** Converts using the same resolved IDs the handler used to validate the wall clock. */
  convert(
    datetime: string,
    resolvedFrom: string,
    resolvedTo: string,
    ctx: Context,
    occurrence: AmbiguousOccurrence = 'earlier',
  ): ConversionOutcome {
    ctx.log.debug('Timezone convert', {
      datetime,
      fromTz: resolvedFrom,
      toTz: resolvedTo,
      occurrence,
    });

    // Parse the input datetime as local time in the source timezone
    // ISO 8601 local format: "2026-05-24T15:30:00" — format pre-validated by the handler
    const parts = parseLocalDatetime(datetime);
    if (!parts) {
      throw new Error(
        `Datetime "${datetime}" does not match the expected ISO 8601 local format (YYYY-MM-DDTHH:mm:ss).`,
      );
    }

    // Resolve all valid UTC instants for the wall clock (1 ordinary, 2 on DST fall-back).
    // Out-of-range and spring-forward-gap inputs are rejected upstream by
    // validateConvertibleDatetime, so at least one instant exists here.
    const instants = resolveWallClockInstants(parts, resolvedFrom);
    const earlierInstant = instants[0];
    if (!earlierInstant) {
      throw new Error(
        `Datetime "${datetime}" does not occur in ${resolvedFrom} (DST spring-forward gap).`,
      );
    }
    const laterInstant = instants[1];
    const selectedInstant = laterInstant && occurrence === 'later' ? laterInstant : earlierInstant;

    const { utcMs, offsetMinutes: fromOffsetMin } = selectedInstant;
    const utcDate = new Date(utcMs);
    const fromOffsetStr = formatOffset(fromOffsetMin);

    // Format target datetime using Intl
    const toOffsetMin = getIntlOffsetMinutes(resolvedTo, utcDate);
    const targetMs = utcMs + toOffsetMin * 60000;
    const targetDate = new Date(targetMs);

    const result = {
      source: {
        datetime,
        tz: resolvedFrom,
        offset: fromOffsetStr,
      },
      target: {
        datetime: formatLocalDatetime(targetDate),
        tz: resolvedTo,
        offset: formatOffset(toOffsetMin),
      },
      utc_equivalent: formatUtcIso(utcMs),
    };

    if (!laterInstant) return { result };

    return {
      result,
      repeated: {
        earlier: {
          offset: formatOffset(earlierInstant.offsetMinutes),
          utc_equivalent: formatUtcIso(earlierInstant.utcMs),
        },
        later: {
          offset: formatOffset(laterInstant.offsetMinutes),
          utc_equivalent: formatUtcIso(laterInstant.utcMs),
        },
        selected: occurrence,
      },
    };
  }
}

// --- Init/accessor pattern ---

let _service: TimezoneService | undefined;

export function initTimezoneService(): void {
  _service = new TimezoneService();
}

export function getTimezoneService(): TimezoneService {
  if (!_service)
    throw new Error('TimezoneService not initialized — call initTimezoneService() in setup()');
  return _service;
}
