/**
 * @fileoverview Geo service — country lookup and search from countries-list dataset.
 * @module services/geo/geo-service
 */

import type { Context } from '@cyanheads/mcp-ts-core';
import {
  countries,
  getCountryData,
  getEmojiFlag,
  languages,
  type TCountryCode,
  type TCurrencyCode,
  type TLanguageCode,
} from 'countries-list';
import { currencies as currencyCatalog } from 'countries-list/currencies';
import { COUNTRY_DATA, COUNTRY_SNAPSHOTS } from '../../data/countries.js';
import { TZDATA_VERSION } from '../../data/timezone-rules.js';
import { readPackageVersion } from '../package-version.js';
import { getTimezonesByCountry } from '../timezone/timezone-rules.js';
import type { CountryRecord, CountrySummary, Currency, GeoLookupResult } from './types.js';

/** Versions of the sources used in a full country record. */
export const DATASET_VERSION = `countries-list ${readPackageVersion('countries-list')}, ${COUNTRY_SNAPSHOTS}, IANA tzdata ${TZDATA_VERSION}`;

/** Maximum number of countries per search page. */
export const MAX_GEO_SEARCH_LIMIT = 100;

const classifications = Object.values(COUNTRY_DATA);
/** Canonical country regions, sorted alphabetically. */
export const VALID_REGIONS = [...new Set(classifications.map((c) => c.region))].sort();
/** Canonical subregions, sorted alphabetically. */
export const VALID_SUBREGIONS = [...new Set(classifications.map((c) => c.subregion))].sort();

const VALID_REGION_MAP: ReadonlyMap<string, string> = new Map(
  VALID_REGIONS.map((region) => [region.toLowerCase(), region]),
);

const VALID_SUBREGION_MAP: ReadonlyMap<string, string> = new Map(
  VALID_SUBREGIONS.map((subregion) => [subregion.toLowerCase(), subregion]),
);

const REGION_ALIASES: ReadonlyMap<string, string> = new Map([
  ['antarctica', 'Antarctic'],
  ['america', 'Americas'],
  ['the americas', 'Americas'],
]);

const SUBREGION_ALIASES: ReadonlyMap<string, string> = new Map([
  ['southeast asia', 'South-Eastern Asia'],
  ['southeastern asia', 'South-Eastern Asia'],
  ['north america', 'Northern America'],
  ['antarctica', 'Antarctic'],
]);

/** Resolves a region input (case-insensitively, with common aliases) to its canonical name, or null. */
export function resolveRegion(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  return REGION_ALIASES.get(lower) ?? VALID_REGION_MAP.get(lower) ?? null;
}

/** Resolves a subregion input (case-insensitively, with common aliases) to its canonical name, or null. */
export function resolveSubregion(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  return SUBREGION_ALIASES.get(lower) ?? VALID_SUBREGION_MAP.get(lower) ?? null;
}

const FOLDED_CURRENCY_NAMES = new Map(
  Object.entries(currencyCatalog).map(([code, info]) => [code, foldText(info.name)]),
);

// Alternate whole-word search names supplement the catalog's display names.
const CURRENCY_ALIASES = new Map<string, string>([
  ['GBP', 'british pound sterling'],
  ['USD', 'united states dollar'],
  ['AED', 'uae dirham'],
  ['CNY', 'yuan renminbi'],
]);

/** NFD-decomposes text, strips combining marks (`\p{M}`), and lowercases it. */
function foldText(text: string): string {
  // Drop written marks first, then the marks inside precomposed letters.
  return text.replace(/\p{M}/gu, '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Normalize place names independently of currency, language and region filters. */
function placeKey(text: string): string {
  return foldText(text)
    .replace(/[.'’‘ʼʻ`´′]/gu, '')
    .replaceAll('&', ' and ')
    .replace(/[\s\p{Dash_Punctuation}]+/gu, ' ')
    .trim()
    .replace(/(^| )st(?= |$)/gu, '$1saint');
}

function isWordChar(ch: string): boolean {
  return /[\p{L}\p{N}]/u.test(ch);
}

/** Linear-time whole-word match of `needle` inside `haystack` (both pre-folded). */
function matchesWholeWord(haystack: string, needle: string): boolean {
  if (!needle) return false;
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    const beforeChar = idx > 0 ? haystack[idx - 1] : undefined;
    const end = idx + needle.length;
    const afterChar = end < haystack.length ? haystack[end] : undefined;
    const beforeOk = beforeChar === undefined || !isWordChar(beforeChar);
    const afterOk = afterChar === undefined || !isWordChar(afterChar);
    if (beforeOk && afterOk) return true;
    idx = haystack.indexOf(needle, idx + 1);
  }
  return false;
}

function makeCurrencyMatcher(currency: string): (cur: Currency) => boolean {
  const trimmed = currency.trim();
  const upper = trimmed.toUpperCase();
  if (FOLDED_CURRENCY_NAMES.has(upper)) {
    return (cur) => cur.code === upper;
  }
  const foldedQuery = foldText(trimmed);
  return (cur) => {
    const name = FOLDED_CURRENCY_NAMES.get(cur.code);
    if (name !== undefined && matchesWholeWord(name, foldedQuery)) return true;
    const alias = CURRENCY_ALIASES.get(cur.code);
    return alias !== undefined && matchesWholeWord(alias, foldedQuery);
  };
}

function getCurrencyInfo(code: TCurrencyCode): Currency {
  const info = currencyCatalog[code];
  const symbol = info.symbol && info.symbol !== code ? info.symbol : null;
  return {
    code,
    name: info.name,
    minor_units: info.decimals,
    numeric_code: info.numeric,
    symbol,
  };
}

/**
 * ccTLD overrides for territories whose top-level domain diverges from the lowercased
 * ISO 3166-1 alpha-2 code or has no delegated entry in the IANA root zone (`null`).
 * The ccTLD is derived here, not sourced (countries-list carries no domain field).
 */
const CCTLD_OVERRIDES: ReadonlyMap<string, string | null> = new Map([
  ['GB', 'uk'],
  ['BL', null],
  ['BQ', null],
  ['EH', null],
  ['MF', null],
  ['TA', null],
  ['UM', null],
  ['XK', null],
]);

function normalizeCountry(alpha2: TCountryCode): CountryRecord {
  const data = getCountryData(alpha2);
  const flag = getEmojiFlag(alpha2);
  const { region, subregion, numeric_code, area_km2, borders } = COUNTRY_DATA[alpha2];

  // Build language list
  const langs = (data.languages ?? []).map((code) => ({
    code,
    name: languages[code as TLanguageCode]?.name ?? code,
  }));

  // Build currency list
  const currencies = (data.currency ?? []).map(getCurrencyInfo);

  const tldOverride = CCTLD_OVERRIDES.get(alpha2.toUpperCase());
  const tld = tldOverride === null ? null : `.${tldOverride ?? alpha2.toLowerCase()}`;

  return {
    alpha2,
    alpha3: data.iso3 ?? alpha2,
    name: data.name,
    native_name: data.native ?? data.name,
    // Equatorial Guinea Decree-Law 1/2026, effective January 2.
    capital: alpha2 === 'GQ' ? 'Ciudad de la Paz' : data.capital.trim() || null,
    region,
    subregion,
    numeric_code,
    area_km2,
    languages: langs,
    currencies,
    calling_codes: (data.phone ?? []).map((p) => `+${p}`),
    tld,
    flag,
    borders,
    timezones: getTimezonesByCountry(alpha2),
  };
}

export class GeoService {
  private readonly byAlpha2: Map<string, CountryRecord> = new Map();
  private readonly byAlpha3: Map<string, string> = new Map();
  private readonly byNumeric = new Map<string, CountryRecord>();
  private readonly byName = new Map<string, CountryRecord>();
  private readonly index: { record: CountryRecord; names: string[]; keywords: string[] }[] = [];

  constructor() {
    const sortedCodes = (Object.keys(countries) as TCountryCode[]).sort();
    for (const alpha2 of sortedCodes) {
      const record = normalizeCountry(alpha2);
      const upper = alpha2.toUpperCase();
      this.byAlpha2.set(upper, record);
      this.byAlpha3.set(record.alpha3.toUpperCase(), upper);
      if (record.numeric_code) this.byNumeric.set(record.numeric_code, record);
      const names = [placeKey(record.name), placeKey(record.native_name)];
      const m49Name = COUNTRY_DATA[alpha2].m49Name;
      // Short M49 "Congo" also describes CD. Preserve the ambiguous lookup.
      const aliases = [...(countries[alpha2].alias ?? [])];
      if (m49Name && m49Name !== 'Congo') aliases.push(m49Name);
      for (const key of [...names, ...aliases.map(placeKey)]) {
        const existing = this.byName.get(key);
        if (!key || (existing && existing !== record))
          throw new Error(`Invalid country key: ${key}`);
        this.byName.set(key, record);
      }
      this.index.push({
        record,
        names,
        keywords: [...names, placeKey(record.capital ?? ''), placeKey(record.subregion ?? '')],
      });
    }
  }

  lookupByAlpha2(code: string): CountryRecord | undefined {
    return this.byAlpha2.get(code.toUpperCase());
  }

  lookupByAlpha3(code: string): CountryRecord | undefined {
    const alpha2 = this.byAlpha3.get(code.toUpperCase());
    return alpha2 ? this.byAlpha2.get(alpha2) : undefined;
  }

  lookupByName(name: string): CountryRecord | undefined {
    const res = this.lookupByNameTracked(name);
    return res.kind === 'match' ? res.record : undefined;
  }

  /** Aliases resolve exactly. Only display and native names participate in fuzzy matching. */
  private lookupByNameTracked(name: string): GeoLookupResult {
    const key = placeKey(name);
    if (!key) return { kind: 'not_found' };
    const stripped = key.startsWith('the ') ? key.slice(4) : key;
    const exact = this.byName.get(key) ?? this.byName.get(stripped);
    if (exact) return { kind: 'match', record: exact, fuzzy: false };
    const matches = this.index
      .filter(({ names }) => names.some((value) => value.includes(stripped)))
      .map((entry) => entry.record);
    const [first] = matches;
    if (!first) return { kind: 'not_found' };
    if (matches.length === 1) return { kind: 'match', record: first, fuzzy: true };
    return { kind: 'ambiguous', candidates: matches.map(({ alpha2, name }) => ({ alpha2, name })) };
  }

  lookup(query: string, by: 'auto' | 'name' | 'alpha2' | 'alpha3', ctx: Context): GeoLookupResult {
    ctx.log.debug('Geo lookup', { query, by });

    const trimmed = query.trim();
    if (!trimmed) {
      return { kind: 'not_found' };
    }

    // Code lookups (alpha2/alpha3) are always strict ISO 3166-1 lookups.
    if (by === 'alpha2') {
      const record = this.lookupByAlpha2(trimmed);
      return record ? { kind: 'match', record, fuzzy: false } : { kind: 'not_found' };
    }
    if (by === 'alpha3') {
      const record = this.lookupByAlpha3(trimmed);
      return record ? { kind: 'match', record, fuzzy: false } : { kind: 'not_found' };
    }
    if (by === 'name') {
      return this.lookupByNameTracked(trimmed);
    }

    // Numeric keys are exactly three ASCII digits, with leading zeros preserved.
    if (trimmed.length === 2) {
      const record = this.lookupByAlpha2(trimmed);
      if (record) return { kind: 'match', record, fuzzy: false };
    }
    if (trimmed.length === 3) {
      const record = this.byNumeric.get(trimmed) ?? this.lookupByAlpha3(trimmed);
      if (record) return { kind: 'match', record, fuzzy: false };
    }
    return this.lookupByNameTracked(trimmed);
  }

  search(
    opts: {
      keyword?: string;
      detail?: 'summary' | 'full';
      region?: string;
      subregion?: string;
      language?: string;
      currency?: string;
      offset?: number;
      limit?: number;
    },
    ctx: Context,
  ): { results: (CountrySummary | (CountryRecord & CountrySummary))[]; total_matches: number } {
    const { keyword, region, subregion, language, currency, offset = 0, limit = 20 } = opts;

    const keyLower = keyword?.trim() ? placeKey(keyword) : undefined;
    if (keyLower === '') return { results: [], total_matches: 0 };
    const exact = keyLower ? this.byName.get(keyLower) : undefined;
    const regionTrimmed = region?.trim() || undefined;
    const subregionTrimmed = subregion?.trim() || undefined;
    const langQuery = language?.trim().toLowerCase() || undefined;
    const currencyTrimmed = currency?.trim() || undefined;

    if (!keyLower && !regionTrimmed && !subregionTrimmed && !langQuery && !currencyTrimmed) {
      return { results: [], total_matches: 0 };
    }

    ctx.log.debug('Geo search', opts);

    const canonicalRegion = regionTrimmed ? resolveRegion(regionTrimmed) : undefined;
    if (regionTrimmed && canonicalRegion === null) {
      return { results: [], total_matches: 0 };
    }

    const canonicalSubregion = subregionTrimmed ? resolveSubregion(subregionTrimmed) : undefined;
    if (subregionTrimmed && canonicalSubregion === null) {
      return { results: [], total_matches: 0 };
    }

    const currencyMatcher = currencyTrimmed ? makeCurrencyMatcher(currencyTrimmed) : undefined;

    const matched = this.index.filter(({ record: c, keywords }) => {
      if (keyLower && c !== exact && !keywords.some((value) => value.includes(keyLower)))
        return false;
      if (canonicalRegion && c.region !== canonicalRegion) return false;
      if (canonicalSubregion && c.subregion !== canonicalSubregion) return false;
      if (langQuery) {
        const hasLang = c.languages.some(
          (l) => l.code.toLowerCase() === langQuery || l.name.toLowerCase() === langQuery,
        );
        if (!hasLang) return false;
      }
      if (currencyMatcher && !c.currencies.some(currencyMatcher)) return false;
      return true;
    });

    const total_matches = matched.length;
    const safeOffset = Math.max(0, offset);
    const safeLimit = Math.min(Math.max(1, limit), MAX_GEO_SEARCH_LIMIT);
    const results = matched.slice(safeOffset, safeOffset + safeLimit).map(({ record: c }) => {
      // When filtering by currency, show the matched currency code rather than always the primary.
      let currency_code = c.currencies[0]?.code ?? null;
      if (currencyMatcher) {
        const matchedCurrency = c.currencies.find(currencyMatcher);
        if (matchedCurrency) currency_code = matchedCurrency.code;
      }
      if (opts.detail === 'full') return { ...c, currency_code };
      return {
        alpha2: c.alpha2,
        alpha3: c.alpha3,
        name: c.name,
        capital: c.capital,
        region: c.region,
        currency_code,
        flag: c.flag,
      };
    });

    return { results, total_matches };
  }

  getAllCountries(): CountryRecord[] {
    return [...this.byAlpha2.values()];
  }
}

// --- Init/accessor pattern ---

let _service: GeoService | undefined;

export function initGeoService(): void {
  _service = new GeoService();
}

export function getGeoService(): GeoService {
  if (!_service) throw new Error('GeoService not initialized — call initGeoService() in setup()');
  return _service;
}
