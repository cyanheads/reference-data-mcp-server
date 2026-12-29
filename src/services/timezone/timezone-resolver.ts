/**
 * @fileoverview Resolves exact timezone IDs and complete city or IANA location names.
 * @module services/timezone/timezone-resolver
 */

import type { RawTimeZone } from '@vvo/tzdb';
import { countries } from 'countries-list';
import {
  GEONAMES_CITIES,
  GEONAMES_COUNTRIES,
  GEONAMES_EXONYMS,
  GEONAMES_ZONES,
} from '../../data/geonames-cities.js';
import { safeNormalize } from '../unicode/safe-normalize.js';
import { abbreviationZones, fixedOffsetSeconds, zoneCountries, zoneIds } from './timezone-rules.js';
import type { TimezoneService } from './timezone-service.js';
import type { TimezoneCandidate } from './types.js';

const UTC_ALIASES = new Set(['utc', 'gmt', 'etc/utc', 'etc/gmt']);
const SIGNED_SHORTHAND = /^(?:gmt|utc)\s*[+-]\s*\d/i;

/** Drops written marks first, then the marks inside precomposed letters. */
function stripMarks(text: string): string {
  return text.replace(/\p{M}/gu, '').normalize('NFD').replace(/\p{M}/gu, '');
}

function foldLocation(text: string): string {
  return stripMarks(text)
    .replace(/[.'’‘]/g, '')
    .replace(/[_\-\s]+/g, ' ')
    .trim();
}

/** Folds accents, periods, apostrophes, and whitespace while keeping hyphens distinct. */
function foldCity(text: string): string {
  return stripMarks(text)
    .replace(/[.'’‘]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const COUNTRY_CODES_BY_NAME = new Map(
  Object.entries(countries).map(([code, country]) => [foldCity(country.name.toLowerCase()), code]),
);

function isIsoCountryCode(key: string): boolean {
  return key.length === 2 && Object.hasOwn(countries, key.toUpperCase());
}

function locationSegment(id: string): string | undefined {
  const slash = id.lastIndexOf('/');
  return slash === -1 || id.startsWith('Etc/') ? undefined : id.slice(slash + 1).toLowerCase();
}

function addCandidate(index: Map<string, Set<string>>, key: string, value: string): void {
  const existing = index.get(key);
  if (existing) existing.add(value);
  else index.set(key, new Set([value]));
}

function addGeoCandidate(
  index: Map<string, Map<string, Set<string>>>,
  key: string,
  id: string,
  countryCode: string,
): void {
  if (!key || isIsoCountryCode(key)) return;
  let byZone = index.get(key);
  if (!byZone) {
    byZone = new Map();
    index.set(key, byZone);
  }
  addCandidate(byZone, id, countryCode);
}

/** Recovery for unrecognized queries that plausibly name a country or an offset. */
export function timezoneRecovery(
  query: string,
  service: TimezoneService,
  mode?: 'auto' | 'iana' | 'country',
): string | undefined {
  const trimmed = query.trim();
  if (mode !== 'country' && SIGNED_SHORTHAND.test(trimmed)) {
    return 'Use an exact IANA ID such as Etc/GMT-5 for UTC+05:00. Etc/GMT IDs use inverted signs.';
  }
  const code = isIsoCountryCode(trimmed)
    ? trimmed.toUpperCase()
    : COUNTRY_CODES_BY_NAME.get(foldCity(trimmed.toLowerCase()));
  if (!code) return undefined;
  if (service.getTimezonesByCountry(code).length === 0) {
    return mode === 'country'
      ? `No zones are listed for ${code}. Use the exact IANA ID for the location in iana mode.`
      : `No zones are listed for ${code}. Use the exact IANA ID for the location.`;
  }
  return `Use ref_timezone_lookup with {"query":"${code}","by":"country"}, then pass the exact IANA ID for the location.`;
}

/** Indexes location names without treating tzdb groups as historical offset aliases. */
export class TimezoneResolver {
  private readonly ids = new Map<string, string>();
  private readonly cities = new Map<string, Set<string>>();
  private readonly unaccentedCities = new Map<string, Set<string>>();
  private readonly segments = new Map<string, Set<string>>();
  private readonly locations = new Map<string, Set<string>>();
  private readonly geoExact = new Map<string, Map<string, Set<string>>>();
  private readonly geoFolded = new Map<string, Map<string, Set<string>>>();

  constructor(rows: RawTimeZone[]) {
    // Preserve established location spellings where CLDR still names a backward link.
    const legacyLocations = new Set(
      'Africa/Asmera America/Buenos_Aires America/Catamarca America/Coral_Harbour America/Cordoba America/Godthab America/Indianapolis America/Jujuy America/Louisville America/Mendoza Asia/Calcutta Asia/Katmandu Asia/Rangoon Asia/Saigon Atlantic/Faeroe Europe/Kiev Pacific/Enderbury Pacific/Ponape Pacific/Truk'.split(
        ' ',
      ),
    );
    for (const id of zoneIds) {
      if (!zoneCountries(id).length && !legacyLocations.has(id)) continue;
      this.ids.set(id.toLowerCase(), id);
      const segment = locationSegment(id);
      if (segment) {
        if (legacyLocations.has(id)) this.segments.set(segment, new Set([id]));
        else if (!this.segments.has(segment)) addCandidate(this.segments, segment, id);
      }
    }
    for (const { name, group } of rows) {
      const key = name.toLowerCase();
      if (!this.ids.has(key)) this.ids.set(key, name);
      // Jamaica and Singapore also have standalone links named for their primary zone.
      const city = name.slice(name.lastIndexOf('/') + 1);
      if (group.includes(city)) this.ids.set(city.toLowerCase(), name);
    }
    for (const id of this.ids.values()) {
      const segment = locationSegment(id);
      if (segment) addCandidate(this.locations, foldLocation(segment), id);
    }
    for (const { name, group, mainCities } of rows) {
      const members = new Map<string, Set<string>>();
      const links = new Map<string, Set<string>>();
      for (const id of group) {
        const segment = locationSegment(id);
        if (segment)
          addCandidate(
            this.segments.get(segment)?.has(id) ? members : links,
            foldLocation(segment),
            id,
          );
      }
      const segment = locationSegment(name);
      const primary = segment && foldLocation(segment);
      for (const city of mainCities) {
        const exact = city.toLowerCase().normalize('NFC');
        const folded = foldLocation(exact);
        const candidates = members.get(folded) ?? links.get(folded);
        const member = candidates?.size === 1 ? candidates.values().next().value : undefined;
        const id = folded !== primary && member ? member : name;
        if (!isIsoCountryCode(exact)) addCandidate(this.cities, exact, id);
        const unaccented = stripMarks(exact);
        if (!isIsoCountryCode(unaccented)) addCandidate(this.unaccentedCities, unaccented, id);
      }
    }

    const geoZones = GEONAMES_ZONES.split(';');
    const geoCountries = GEONAMES_COUNTRIES.split(',');
    for (const packed of [GEONAMES_CITIES, GEONAMES_EXONYMS]) {
      if (!packed) continue;
      for (const row of packed.split(';')) {
        const [name = '', asciiField = '', ccIdx = '', tzIdx = ''] = row.split('|');
        const cc = geoCountries[Number.parseInt(ccIdx, 36)];
        const tz = geoZones[Number.parseInt(tzIdx, 36)];
        if (!name || !cc || !tz) continue;
        const exact = name.toLowerCase().normalize('NFC');
        addGeoCandidate(this.geoExact, exact, tz, cc);
        addGeoCandidate(this.geoFolded, foldCity(exact), tz, cc);
        if (asciiField) {
          addGeoCandidate(
            this.geoFolded,
            foldCity(asciiField.toLowerCase().normalize('NFC')),
            tz,
            cc,
          );
        }
      }
    }
  }

  private cataloguedId(lower: string): string | undefined {
    return UTC_ALIASES.has(lower) ? 'UTC' : this.ids.get(lower);
  }

  private readonly named = new Map(zoneIds.map((id) => [id.toLowerCase(), id]));

  /** Resolves exact named IDs for resource reads. Numeric offsets are conversion-only. */
  exactId(query: string): string | undefined {
    return this.cataloguedId(query.toLowerCase()) ?? this.named.get(query.toLowerCase());
  }

  /** Returns distinct candidates with optional GeoNames country codes at the strongest match tier. */
  resolveCandidates(query: string, allowOffset = false): TimezoneCandidate[] {
    const trimmed = query.trim();
    if (!trimmed) return [];
    const lower = trimmed.toLowerCase();
    const exact = lower.includes('/')
      ? this.exactId(lower.replace(/ +/g, '_'))
      : this.cataloguedId(lower);
    if (exact) return [{ iana_id: exact, countries: [] }];

    const normalized = safeNormalize(lower, 'NFC');
    const cities = this.cities.get(normalized) ?? this.unaccentedCities.get(stripMarks(normalized));
    if (cities) return [...cities].sort().map((iana_id) => ({ iana_id, countries: [] }));
    const segment = this.segments.get(lower);
    if (segment) return [...segment].sort().map((iana_id) => ({ iana_id, countries: [] }));
    const location = this.locations.get(foldLocation(lower));
    // The folded fallback is useful only for a distinct location, e.g. "St. Lucia".
    if (location?.size === 1) return [...location].map((iana_id) => ({ iana_id, countries: [] }));

    // A GeoNames city alone cannot disambiguate a country name (e.g. Armenia).
    const foldedCity = foldCity(normalized).replace(/^washington, dc$/, 'washington dc');
    const geo = this.geoExact.get(normalized) ?? this.geoFolded.get(foldedCity);
    if (geo && !COUNTRY_CODES_BY_NAME.has(foldedCity)) {
      return [...geo.entries()]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([iana_id, countrySet]) => ({ iana_id, countries: [...countrySet].sort() }));
    }

    // Standalone legacy links can share a place name, e.g. Kwajalein. Keep exact place
    // matches ahead of aliases that the existing catalog did not recognize as IDs.
    const id =
      this.named.get(lower) ??
      (allowOffset && fixedOffsetSeconds(trimmed) !== undefined ? trimmed : undefined);
    return id ? [{ iana_id: id, countries: [] }] : [];
  }

  /** Returns the distinct candidate IANA IDs at the strongest exact spelling or location match. */
  candidates(query: string, allowOffset = false): string[] {
    return this.resolveCandidates(query, allowOffset).map((c) => c.iana_id);
  }
}

/** Return retry data with every candidate available in the plain text hint. */
export function candidateRecovery(details: TimezoneCandidate[]) {
  const labeled = details.map((d) =>
    d.countries.length ? `${d.iana_id} (${d.countries.join('/')})` : d.iana_id,
  );
  return {
    candidates: details.map((d) => d.iana_id),
    candidate_details: details,
    recovery: { hint: `Use an exact IANA ID from: ${labeled.join(', ')}.` },
  };
}

/** Abbreviations are suggestions only, even when a single zone used one. */
export function abbreviationRecovery(query: string, year: number) {
  const ids = abbreviationZones(query, year);
  return ids.length
    ? candidateRecovery(ids.map((iana_id) => ({ iana_id, countries: zoneCountries(iana_id) })))
    : undefined;
}
