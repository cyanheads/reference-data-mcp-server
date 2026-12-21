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
import { readPackageVersion } from '../package-version.js';
import { getTimezoneService } from '../timezone/timezone-service.js';
import type { CountryRecord, CountrySummary, Currency, GeoLookupResult } from './types.js';

/** Version of the bundled `countries-list` dataset. */
export const DATASET_VERSION = `countries-list ${readPackageVersion('countries-list')}`;

/** Maximum number of country summaries returned per page in `ref_geo_search`. */
export const MAX_GEO_SEARCH_LIMIT = 100;

// Continent code → name mapping
const CONTINENT_NAMES: Record<string, string> = {
  AF: 'Africa',
  AN: 'Antarctic',
  AS: 'Asia',
  EU: 'Europe',
  NA: 'Americas',
  OC: 'Oceania',
  SA: 'Americas',
};

// UN M49 subregion mapping — not available in countries-list; covers all 252 country codes.
const SUBREGIONS: Record<string, string> = {
  DZ: 'Northern Africa',
  EG: 'Northern Africa',
  LY: 'Northern Africa',
  MA: 'Northern Africa',
  SD: 'Northern Africa',
  TN: 'Northern Africa',
  EH: 'Northern Africa',
  AC: 'Western Africa',
  BJ: 'Western Africa',
  BF: 'Western Africa',
  CV: 'Western Africa',
  CI: 'Western Africa',
  GM: 'Western Africa',
  GH: 'Western Africa',
  GN: 'Western Africa',
  GW: 'Western Africa',
  LR: 'Western Africa',
  ML: 'Western Africa',
  MR: 'Western Africa',
  NE: 'Western Africa',
  NG: 'Western Africa',
  SH: 'Western Africa',
  SN: 'Western Africa',
  SL: 'Western Africa',
  TA: 'Western Africa',
  TG: 'Western Africa',
  AO: 'Middle Africa',
  CM: 'Middle Africa',
  CF: 'Middle Africa',
  TD: 'Middle Africa',
  CG: 'Middle Africa',
  CD: 'Middle Africa',
  GQ: 'Middle Africa',
  GA: 'Middle Africa',
  ST: 'Middle Africa',
  BI: 'Eastern Africa',
  KM: 'Eastern Africa',
  DJ: 'Eastern Africa',
  ER: 'Eastern Africa',
  ET: 'Eastern Africa',
  IO: 'Eastern Africa',
  KE: 'Eastern Africa',
  MG: 'Eastern Africa',
  MW: 'Eastern Africa',
  MU: 'Eastern Africa',
  MZ: 'Eastern Africa',
  RE: 'Eastern Africa',
  RW: 'Eastern Africa',
  SC: 'Eastern Africa',
  SO: 'Eastern Africa',
  SS: 'Eastern Africa',
  TF: 'Eastern Africa',
  TZ: 'Eastern Africa',
  UG: 'Eastern Africa',
  YT: 'Eastern Africa',
  ZM: 'Eastern Africa',
  ZW: 'Eastern Africa',
  BW: 'Southern Africa',
  SZ: 'Southern Africa',
  LS: 'Southern Africa',
  NA: 'Southern Africa',
  ZA: 'Southern Africa',
  KZ: 'Central Asia',
  KG: 'Central Asia',
  TJ: 'Central Asia',
  TM: 'Central Asia',
  UZ: 'Central Asia',
  CN: 'Eastern Asia',
  HK: 'Eastern Asia',
  JP: 'Eastern Asia',
  MN: 'Eastern Asia',
  KP: 'Eastern Asia',
  KR: 'Eastern Asia',
  MO: 'Eastern Asia',
  TW: 'Eastern Asia',
  AF: 'Southern Asia',
  BD: 'Southern Asia',
  BT: 'Southern Asia',
  IN: 'Southern Asia',
  IR: 'Southern Asia',
  MV: 'Southern Asia',
  NP: 'Southern Asia',
  PK: 'Southern Asia',
  LK: 'Southern Asia',
  BN: 'South-Eastern Asia',
  KH: 'South-Eastern Asia',
  TL: 'South-Eastern Asia',
  ID: 'South-Eastern Asia',
  LA: 'South-Eastern Asia',
  MY: 'South-Eastern Asia',
  MM: 'South-Eastern Asia',
  PH: 'South-Eastern Asia',
  SG: 'South-Eastern Asia',
  TH: 'South-Eastern Asia',
  VN: 'South-Eastern Asia',
  AM: 'Western Asia',
  AZ: 'Western Asia',
  BH: 'Western Asia',
  CY: 'Western Asia',
  GE: 'Western Asia',
  IQ: 'Western Asia',
  IL: 'Western Asia',
  JO: 'Western Asia',
  KW: 'Western Asia',
  LB: 'Western Asia',
  OM: 'Western Asia',
  PS: 'Western Asia',
  QA: 'Western Asia',
  SA: 'Western Asia',
  SY: 'Western Asia',
  TR: 'Western Asia',
  AE: 'Western Asia',
  YE: 'Western Asia',
  BY: 'Eastern Europe',
  BG: 'Eastern Europe',
  CZ: 'Eastern Europe',
  HU: 'Eastern Europe',
  PL: 'Eastern Europe',
  MD: 'Eastern Europe',
  RO: 'Eastern Europe',
  RU: 'Eastern Europe',
  SK: 'Eastern Europe',
  UA: 'Eastern Europe',
  AX: 'Northern Europe',
  DK: 'Northern Europe',
  EE: 'Northern Europe',
  FI: 'Northern Europe',
  FO: 'Northern Europe',
  GG: 'Northern Europe',
  IS: 'Northern Europe',
  IE: 'Northern Europe',
  IM: 'Northern Europe',
  JE: 'Northern Europe',
  LV: 'Northern Europe',
  LT: 'Northern Europe',
  NO: 'Northern Europe',
  SJ: 'Northern Europe',
  SE: 'Northern Europe',
  GB: 'Northern Europe',
  AL: 'Southern Europe',
  AD: 'Southern Europe',
  BA: 'Southern Europe',
  HR: 'Southern Europe',
  GI: 'Southern Europe',
  GR: 'Southern Europe',
  VA: 'Southern Europe',
  IT: 'Southern Europe',
  MK: 'Southern Europe',
  MT: 'Southern Europe',
  ME: 'Southern Europe',
  PT: 'Southern Europe',
  SM: 'Southern Europe',
  RS: 'Southern Europe',
  SI: 'Southern Europe',
  ES: 'Southern Europe',
  XK: 'Southern Europe',
  AT: 'Western Europe',
  BE: 'Western Europe',
  FR: 'Western Europe',
  DE: 'Western Europe',
  LI: 'Western Europe',
  LU: 'Western Europe',
  MC: 'Western Europe',
  NL: 'Western Europe',
  CH: 'Western Europe',
  BZ: 'Central America',
  CR: 'Central America',
  SV: 'Central America',
  GT: 'Central America',
  HN: 'Central America',
  MX: 'Central America',
  NI: 'Central America',
  PA: 'Central America',
  AG: 'Caribbean',
  AI: 'Caribbean',
  BS: 'Caribbean',
  BB: 'Caribbean',
  BQ: 'Caribbean',
  CU: 'Caribbean',
  DM: 'Caribbean',
  DO: 'Caribbean',
  GD: 'Caribbean',
  GP: 'Caribbean',
  HT: 'Caribbean',
  JM: 'Caribbean',
  KY: 'Caribbean',
  MQ: 'Caribbean',
  MS: 'Caribbean',
  PR: 'Caribbean',
  BL: 'Caribbean',
  KN: 'Caribbean',
  LC: 'Caribbean',
  MF: 'Caribbean',
  VC: 'Caribbean',
  TT: 'Caribbean',
  TC: 'Caribbean',
  VI: 'Caribbean',
  VG: 'Caribbean',
  AW: 'Caribbean',
  CW: 'Caribbean',
  SX: 'Caribbean',
  BM: 'Northern America',
  CA: 'Northern America',
  GL: 'Northern America',
  PM: 'Northern America',
  US: 'Northern America',
  AR: 'South America',
  BO: 'South America',
  BR: 'South America',
  BV: 'South America',
  CL: 'South America',
  CO: 'South America',
  EC: 'South America',
  FK: 'South America',
  GF: 'South America',
  GS: 'South America',
  GY: 'South America',
  PY: 'South America',
  PE: 'South America',
  SR: 'South America',
  UY: 'South America',
  VE: 'South America',
  AU: 'Australia and New Zealand',
  CX: 'Australia and New Zealand',
  CC: 'Australia and New Zealand',
  HM: 'Australia and New Zealand',
  NZ: 'Australia and New Zealand',
  NF: 'Australia and New Zealand',
  FJ: 'Melanesia',
  NC: 'Melanesia',
  PG: 'Melanesia',
  SB: 'Melanesia',
  VU: 'Melanesia',
  GU: 'Micronesia',
  KI: 'Micronesia',
  MH: 'Micronesia',
  FM: 'Micronesia',
  NR: 'Micronesia',
  MP: 'Micronesia',
  PW: 'Micronesia',
  UM: 'Micronesia',
  AS: 'Polynesia',
  CK: 'Polynesia',
  PF: 'Polynesia',
  NU: 'Polynesia',
  PN: 'Polynesia',
  WS: 'Polynesia',
  TK: 'Polynesia',
  TO: 'Polynesia',
  TV: 'Polynesia',
  WF: 'Polynesia',
  AQ: 'Antarctic',
};

/** Canonical continent-level regions, sorted alphabetically. */
export const VALID_REGIONS: readonly string[] = [...new Set(Object.values(CONTINENT_NAMES))].sort();

/** Canonical UN M49 subregions (all 23 values), sorted alphabetically. */
export const VALID_SUBREGIONS: readonly string[] = [...new Set(Object.values(SUBREGIONS))].sort();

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

/** Unambiguous common English country aliases (folded lowercase → ISO alpha-2). */
const COUNTRY_ALIASES: ReadonlyMap<string, string> = new Map([
  ['uk', 'GB'],
  ['great britain', 'GB'],
  ['britain', 'GB'],
  ['america', 'US'],
  ['united states of america', 'US'],
  ['usa', 'US'],
  ['uae', 'AE'],
  ['drc', 'CD'],
  ['dr congo', 'CD'],
  ['congo-kinshasa', 'CD'],
  ['congo-brazzaville', 'CG'],
  ['turkey', 'TR'],
  ['czech republic', 'CZ'],
  ['holland', 'NL'],
  ['burma', 'MM'],
  ['cape verde', 'CV'],
  ['swaziland', 'SZ'],
  ['macau', 'MO'],
  ['dprk', 'KP'],
  ['republic of korea', 'KR'],
]);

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
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

function isAsciiSpace(unit: number): boolean {
  return (
    unit === 0x20 ||
    unit === 0x09 ||
    unit === 0x0a ||
    unit === 0x0d ||
    unit === 0x0b ||
    unit === 0x0c
  );
}

/** Strips a leading `"the "` prefix (one or more ASCII spaces) from an already-folded string. */
function stripLeadingThe(folded: string): string {
  if (!folded.startsWith('the')) return folded;
  let i = 3;
  while (i < folded.length && isAsciiSpace(folded.charCodeAt(i))) i++;
  return i > 3 && i < folded.length ? folded.slice(i) : folded;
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
  const symbol = info?.symbol && info.symbol !== code ? info.symbol : null;
  return {
    code,
    name: info?.name ?? code,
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
  const continentCode = data.continent;
  const region = CONTINENT_NAMES[continentCode] ?? continentCode;
  const subregion = SUBREGIONS[alpha2] ?? null;

  // Build language list
  const langs = (data.languages ?? []).map((code) => ({
    code,
    name: languages[code as TLanguageCode]?.name ?? code,
  }));

  // Build currency list
  const currencies = (data.currency ?? []).map(getCurrencyInfo);

  // Get timezones via timezone service if initialized, else fallback to Intl
  let timezones: string[] = [];
  try {
    timezones = getTimezoneService().getTimezonesByCountry(alpha2);
  } catch {
    // Fallback: filter all IANA timezones that might match (no reliable fallback without tzdb)
    timezones = [];
  }

  const tldOverride = CCTLD_OVERRIDES.get(alpha2.toUpperCase());
  const tld = tldOverride === null ? null : `.${tldOverride ?? alpha2.toLowerCase()}`;

  return {
    alpha2,
    alpha3: data.iso3 ?? alpha2,
    name: data.name,
    native_name: data.native ?? data.name,
    capital: data.capital ?? null,
    region,
    subregion,
    population: null, // countries-list doesn't include population
    area_km2: null, // countries-list doesn't include area
    languages: langs,
    currencies,
    calling_codes: (data.phone ?? []).map((p) => `+${p}`),
    tld,
    flag,
    borders: [], // countries-list doesn't include borders
    timezones,
  };
}

export class GeoService {
  private readonly byAlpha2: Map<string, CountryRecord> = new Map();
  private readonly byAlpha3: Map<string, string> = new Map();
  private readonly byName: Map<string, string> = new Map();
  private readonly byFoldedName: Map<string, string> = new Map();
  private readonly all: CountryRecord[] = [];

  constructor() {
    const sortedCodes = (Object.keys(countries) as TCountryCode[]).sort();
    for (const alpha2 of sortedCodes) {
      const record = normalizeCountry(alpha2);
      const upper = alpha2.toUpperCase();
      this.byAlpha2.set(upper, record);
      this.byAlpha3.set(record.alpha3.toUpperCase(), upper);
      this.byName.set(record.name.toLowerCase(), upper);
      this.byFoldedName.set(foldText(record.name), upper);
      if (record.native_name && record.native_name !== record.name) {
        this.byName.set(record.native_name.toLowerCase(), upper);
        this.byFoldedName.set(foldText(record.native_name), upper);
      }
      this.all.push(record);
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

  /**
   * Name lookup ordered before fuzzy fallback:
   * 1. Exact lowercase `name` / `native_name` (`fuzzy: false`)
   * 2. NFD diacritic-folded (`\p{M}` stripped) and leading-`"The "`-stripped `name` / `native_name` (`fuzzy: false`)
   * 3. Unambiguous common English alias table (`fuzzy: false`)
   * 4. Fuzzy starts-with/contains across folded keys: 1 unique country → `fuzzy: true`; 2+ → `ambiguous`.
   */
  private lookupByNameTracked(name: string): GeoLookupResult {
    const trimmed = name.trim();
    if (!trimmed) return { kind: 'not_found' };

    // 1. Exact lowercase match
    const exact = this.byName.get(trimmed.toLowerCase());
    if (exact) {
      const record = this.byAlpha2.get(exact);
      return record ? { kind: 'match', record, fuzzy: false } : { kind: 'not_found' };
    }

    // 2. Diacritic-folded / leading-"The "-stripped match, then unambiguous alias table
    const folded = foldText(trimmed);
    const stripped = stripLeadingThe(folded);
    const directCode =
      this.byFoldedName.get(folded) ??
      this.byFoldedName.get(stripped) ??
      COUNTRY_ALIASES.get(folded) ??
      COUNTRY_ALIASES.get(stripped);
    if (directCode) {
      const record = this.byAlpha2.get(directCode);
      return record ? { kind: 'match', record, fuzzy: false } : { kind: 'not_found' };
    }

    // 4. Fuzzy fallback across folded keys (unique countries in alpha-2 order)
    const matchedCodes = new Set<string>();
    for (const [key, alpha2] of this.byFoldedName) {
      if (key.includes(stripped)) {
        matchedCodes.add(alpha2);
      }
    }
    if (matchedCodes.size === 0) return { kind: 'not_found' };
    if (matchedCodes.size === 1) {
      const [onlyCode] = matchedCodes;
      const record = onlyCode ? this.byAlpha2.get(onlyCode) : undefined;
      return record ? { kind: 'match', record, fuzzy: true } : { kind: 'not_found' };
    }

    const candidates = [...matchedCodes].sort().flatMap((code) => {
      const record = this.byAlpha2.get(code);
      return record ? [{ alpha2: record.alpha2, name: record.name }] : [];
    });
    return { kind: 'ambiguous', candidates };
  }

  lookup(
    query: string,
    by: 'auto' | 'name' | 'alpha2' | 'alpha3' | 'numeric',
    ctx: Context,
  ): GeoLookupResult {
    ctx.log.debug('Geo lookup', { query, by });

    if (by === 'numeric') {
      return { kind: 'numeric_unsupported' };
    }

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

    // auto: try strict alpha2, strict alpha3, then name (exact → folded → alias → fuzzy)
    if (trimmed.length === 2) {
      const record = this.lookupByAlpha2(trimmed);
      if (record) return { kind: 'match', record, fuzzy: false };
    }
    if (trimmed.length === 3) {
      const record = this.lookupByAlpha3(trimmed);
      if (record) return { kind: 'match', record, fuzzy: false };
    }
    return this.lookupByNameTracked(trimmed);
  }

  search(
    opts: {
      keyword?: string;
      region?: string;
      subregion?: string;
      language?: string;
      currency?: string;
      offset?: number;
      limit?: number;
    },
    ctx: Context,
  ): { results: CountrySummary[]; total_matches: number } {
    const { keyword, region, subregion, language, currency, offset = 0, limit = 20 } = opts;

    const keyLower = keyword?.trim().toLowerCase() || undefined;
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

    const matched = this.all.filter((c) => {
      if (keyLower) {
        const inName = c.name.toLowerCase().includes(keyLower);
        const inNative = c.native_name?.toLowerCase().includes(keyLower);
        const inCapital = c.capital?.toLowerCase().includes(keyLower);
        const inSubregion = c.subregion?.toLowerCase().includes(keyLower);
        if (!inName && !inNative && !inCapital && !inSubregion) return false;
      }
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
    const results = matched.slice(safeOffset, safeOffset + safeLimit).map((c) => {
      // When filtering by currency, show the matched currency code rather than always the primary.
      let currency_code = c.currencies[0]?.code ?? null;
      if (currencyMatcher) {
        const matchedCurrency = c.currencies.find(currencyMatcher);
        if (matchedCurrency) currency_code = matchedCurrency.code;
      }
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
    return this.all;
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
