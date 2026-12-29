/**
 * @fileoverview Pinned timezone lookup and local clock conversion.
 * @module services/timezone/timezone-service
 */
import type { Context } from '@cyanheads/mcp-ts-core';
import { rawTimeZones } from '@vvo/tzdb';
import { TZDATA_VERSION } from '../../data/timezone-rules.js';
import { readPackageVersion } from '../package-version.js';
import { TimezoneResolver } from './timezone-resolver.js';
import {
  formatOffset,
  getTimezonesByCountry,
  isoSeconds,
  offsetSeconds,
  wallOffsets,
  zoneCountries,
  zoneState,
} from './timezone-rules.js';
import type {
  AmbiguousOccurrence,
  ConversionOutcome,
  DatetimeIssue,
  TimezoneCandidate,
  TimezoneRecord,
} from './types.js';

/** Versions of the bundled clock rules and supplementary city metadata. */
export const DATASET_VERSION = `IANA tzdata ${TZDATA_VERSION}, @vvo/tzdb ${readPackageVersion('@vvo/tzdb')}`;

/** Round-trip every possible offset, including day-long jumps across the date line. */
function resolveWallClockInstants(wallMs: number, id: string) {
  const instants = [];
  for (const offset of wallOffsets(id, wallMs)) {
    const utcMs = wallMs - offset * 1000;
    if (offsetSeconds(id, utcMs) === offset) instants.push({ utcMs, offset });
  }
  return instants.sort((a, b) => a.utcMs - b.utcMs);
}

/** Project an already selected instant without reinterpreting its source wall clock. */
export function projectInstant(tz: string, utcMs: number) {
  const offset = offsetSeconds(tz, utcMs);
  return { tz, datetime: isoSeconds(utcMs + offset * 1000), offset: formatOffset(offset) };
}

/** Zone names and city metadata never determine offsets. */
export class TimezoneService {
  private readonly cities = new Map(rawTimeZones.map((row) => [row.name, row.mainCities]));
  private readonly resolver = new TimezoneResolver(rawTimeZones);

  /** Resolve an exact ID and build its record, without city or country lookup. */
  readNamedZone(query: string, at?: Date): TimezoneRecord | undefined {
    const id = this.resolver.exactId(query);
    return id ? this.buildRecord(id, at) : undefined;
  }

  /** Resolve conversion operands to candidate IANA IDs, including exact numeric UTC offsets. */
  conversionCandidates(query: string): string[] {
    return this.resolver.candidates(query, true);
  }

  /** Resolve conversion operands with populated country metadata for ambiguity recovery. */
  conversionCandidateDetails(query: string): TimezoneCandidate[] {
    return this.resolver.resolveCandidates(query, true).map(({ iana_id, countries }) => ({
      iana_id,
      countries: zoneCountries(iana_id, countries),
    }));
  }

  /** The input schema has already checked the shape. Round-trip to reject calendar rollover. */
  validateConvertibleDatetime(datetime: string, resolvedFromTz: string): DatetimeIssue | null {
    const wallMs = Date.parse(`${datetime}Z`);
    if (!Number.isFinite(wallMs) || isoSeconds(wallMs) !== datetime) {
      return {
        message: `Datetime "${datetime}" has out-of-range calendar components (e.g. month past 12, a day the month lacks such as February 30, or hour past 23).`,
        hint: 'Use a real calendar date and 24-hour time, e.g. "2026-05-24T15:30:00".',
      };
    }
    if (resolveWallClockInstants(wallMs, resolvedFromTz).length === 0) {
      return {
        message: `Datetime "${datetime}" falls in a spring-forward gap in ${resolvedFromTz} — the clock jumps forward, so this wall-clock time never occurs.`,
        hint: 'Pick a time outside the skipped transition window (times inside the jump do not exist).',
      };
    }
    return null;
  }

  /** Zones mapped by ISO alpha-2 code, in zone.tab order. */
  getTimezonesByCountry(code: string): string[] {
    return getTimezonesByCountry(code);
  }

  private buildRecord(
    ianaId: string,
    at = new Date(),
    fallbackCountries?: string[],
  ): TimezoneRecord {
    return {
      iana_id: ianaId,
      ...zoneState(ianaId, at.getTime()),
      major_cities: this.cities.get(ianaId) ?? [],
      countries: zoneCountries(ianaId, fallbackCountries),
    };
  }

  lookup(
    query: string,
    by: 'iana' | 'country' | 'auto',
    at: Date | undefined,
    ctx: Context,
  ): TimezoneRecord[] | undefined {
    ctx.log.debug('Timezone lookup', { query, by });

    const trimmed = query.trim();
    if (by === 'country' || (by === 'auto' && /^[A-Za-z]{2}$/.test(trimmed))) {
      const tzIds = this.getTimezonesByCountry(trimmed);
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

    const [earlier, later] = resolveWallClockInstants(Date.parse(`${datetime}Z`), resolvedFrom);
    if (!earlier) throw new Error(`Datetime "${datetime}" does not occur in ${resolvedFrom}.`);
    const { utcMs } = later && occurrence === 'later' ? later : earlier;
    const result = {
      source: projectInstant(resolvedFrom, utcMs),
      target: projectInstant(resolvedTo, utcMs),
      utc_equivalent: `${isoSeconds(utcMs)}Z`,
    };
    if (!later) return { result, utcMs };
    return {
      result,
      utcMs,
      repeated: {
        earlier: {
          offset: formatOffset(earlier.offset),
          utc_equivalent: `${isoSeconds(earlier.utcMs)}Z`,
        },
        later: {
          offset: formatOffset(later.offset),
          utc_equivalent: `${isoSeconds(later.utcMs)}Z`,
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
