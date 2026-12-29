/**
 * @fileoverview Tests for the ref_geo_lookup tool.
 * @module tests/tools/ref-geo-lookup.tool.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { createMockContext, getEnrichment, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { countries } from 'countries-list';
import { currencies } from 'countries-list/currencies';
import { beforeAll, describe, expect, it } from 'vitest';
import { COUNTRY_DATA } from '@/data/countries.js';
import { refGeoLookup } from '@/mcp-server/tools/definitions/ref-geo-lookup.tool.js';
import { getGeoService, initGeoService } from '@/services/geo/geo-service.js';
import { initTimezoneService } from '@/services/timezone/timezone-service.js';
import { expectText } from '../test-helpers.js';

beforeAll(() => {
  initTimezoneService();
  initGeoService();
});

describe('refGeoLookup', () => {
  it('checks every alias, ISO assignment, area, border and used currency against the bundled catalogs', () => {
    const service = getGeoService();
    const ctx = createMockContext();
    const catalog = new Map(Object.entries(countries));
    const currencyCatalog = new Map(Object.entries(currencies));
    const numbers = new Set<string>();
    for (const [code, source] of Object.entries(COUNTRY_DATA)) {
      const record = service.lookupByAlpha2(code);
      if (!record) throw new Error(code);
      for (const query of [
        record.name,
        record.native_name,
        ...(catalog.get(code)?.alias ?? []),
        source.m49Name,
      ]) {
        if (!query || query === 'Congo') continue;
        const hit = service.lookup(query, 'name', ctx);
        expect(hit.kind === 'match' && !hit.fuzzy && hit.record.alpha2, query).toBe(code);
      }
      if (record.numeric_code === null) expect(['AC', 'TA', 'XK']).toContain(code);
      else {
        const hit = service.lookup(record.numeric_code, 'auto', ctx);
        expect(hit.kind === 'match' && hit.record.alpha2).toBe(code);
        numbers.add(record.numeric_code);
      }
      if (['AC', 'TA', 'UM'].includes(code)) expect(record.area_km2).toBeNull();
      else expect(record.area_km2).toBeGreaterThan(0);
      if (record.borders === null) expect(['AC', 'TA']).toContain(code);
      else {
        expect(record.borders).toEqual([...new Set(record.borders)].sort());
        for (const other of record.borders)
          expect(service.lookupByAlpha2(other)?.borders).toContain(code);
      }
      for (const item of record.currencies)
        expect(currencyCatalog.get(item.code)).toMatchObject({
          numeric: item.numeric_code,
          decimals: item.minor_units,
        });
    }
    expect(numbers.size).toBe(249);
  });

  it.each([
    ['AC', 'N/A'],
    ['UM', 'None listed'],
    ['DE', 'AT, BE, CH, CZ, DK, FR, LU, NL, PL'],
  ])('renders border availability for %s', async (query, display) => {
    const result = await runToolContract(refGeoLookup, { query });
    expect(expectText(result.content)).toContain(`**Borders:** ${display}`);
    expect(expectText(result.content)).toContain('GeoNames');
    expect(expectText(result.content)).toContain('UN M49');
    expect(expectText(result.content)).toContain('IANA tzdata');
  });

  it('keeps place-name matching linear in the length of the query', () => {
    const service = getGeoService();
    function cost(size: number) {
      const query = `St.${'— '.repeat(size / 4)}I${'\u0301\u0327'.repeat(size / 4)}!`;
      let least = Infinity;
      for (let i = 0; i < 3; i++) {
        const start = process.threadCpuUsage();
        const hit = service.lookupByName(query);
        const used = process.threadCpuUsage(start);
        expect(hit).toBeUndefined();
        least = Math.min(least, used.user + used.system);
      }
      return least;
    }
    const base = cost(5000);
    for (const size of [20000, 80000, 320000])
      expect(cost(size) / base).toBeLessThan((4 * size) / 5000);
  }, 0);
  it.each([
    ['Côte d’Ivoire', 'CI'],
    ['Côte d\u00b4Ivoire', 'CI'],
    ['Côte d`Ivoire', 'CI'],
    ['Côte d\u2032Ivoire', 'CI'],
    ['O\u02bbzbekiston', 'UZ'],
    ['Guinea Bissau', 'GW'],
    ['Timor‑Leste', 'TL'],
    ['St. Lucia', 'LC'],
    ['Trinidad & Tobago', 'TT'],
    ['The U.K.', 'GB'],
    ['Russian Federation', 'RU'],
    ['Holy See', 'VA'],
    ['Republic of Moldova', 'MD'],
    ['The Democratic People’s Republic of Korea', 'KP'],
    ['276', 'DE'],
    ['031', 'AZ'],
  ])('matches %j exactly', async (query, alpha2) => {
    const result = await runToolContract(refGeoLookup, { query });
    expect(result.structuredContent).toMatchObject({ alpha2 });
    expect(result.structuredContent).not.toHaveProperty('notice');
    expect(expectText(result.content)).toContain(`(${alpha2} /`);
  });

  it.each([
    ['31', 'auto'],
    ['000', 'auto'],
    ['276', 'alpha2'],
    ['276', 'alpha3'],
    ['276', 'name'],
    ['...', 'name'],
    ['\u0301', 'auto'],
  ] as const)('rejects %j in %s', async (query, by) => {
    const result = await runToolContract(refGeoLookup, { query, by });
    expect(result.structuredContent).toMatchObject({
      error: {
        data: { reason: 'no_match', recovery: { hint: expect.stringContaining('ref_geo_search') } },
      },
    });
    expect(expectText(result.content)).toContain('no_match');
  });

  it.each(['AQ', 'BV', 'HM', 'MO', 'UM'])('returns null for missing capital %s', async (query) => {
    const result = await runToolContract(refGeoLookup, { query });
    expect(result.structuredContent).toMatchObject({ capital: null });
    expect(expectText(result.content)).toContain('**Capital:** N/A');
  });

  it.each([
    ['JP', 'JPY', '392', 0],
    ['KW', 'KWD', '414', 3],
    ['AL', 'ALL', '008', 2],
  ] as const)(
    'renders currency precision for %s',
    async (query, code, numeric_code, minor_units) => {
      const result = await runToolContract(refGeoLookup, { query });
      expect(result.structuredContent).toMatchObject({
        currencies: [{ code, numeric_code, minor_units }],
      });
      expect(expectText(result.content)).toContain(numeric_code);
      expect(expectText(result.content)).toContain(`minor units: ${minor_units}`);
    },
  );
  it('looks up Germany by alpha-2 code', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query: 'DE' });
    const result = await refGeoLookup.handler(input, ctx);
    expect(result.alpha2).toBe('DE');
    expect(result.alpha3).toBe('DEU');
    expect(result.name).toBe('Germany');
    expect(result.region).toBe('Europe');
    expect(result.flag).toBeTruthy();
    expect(result.timezones).toBeInstanceOf(Array);
    expect(result.currencies).toBeInstanceOf(Array);
    expect(result.languages).toBeInstanceOf(Array);
  });

  it('looks up United States by alpha-3 code', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query: 'USA', by: 'alpha3' });
    const result = await refGeoLookup.handler(input, ctx);
    expect(result.alpha2).toBe('US');
    expect(result.name).toBe('United States');
    expect(result.calling_codes).toContain('+1');
  });

  it('looks up Japan by name', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query: 'Japan', by: 'name' });
    const result = await refGeoLookup.handler(input, ctx);
    expect(result.alpha2).toBe('JP');
    expect(result.tld).toBe('.jp');
  });

  it('auto mode resolves two-letter input as alpha2', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query: 'FR' });
    const result = await refGeoLookup.handler(input, ctx);
    expect(result.alpha2).toBe('FR');
    expect(result.name).toBe('France');
  });

  it('emits a fuzzy-match notice when resolved via the fuzzy name path', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    // "german" is not an exact country name/native-name key — it starts-with "germany".
    const input = refGeoLookup.input.parse({ query: 'german' });
    const result = await refGeoLookup.handler(input, ctx);
    expect(result.name).toBe('Germany');
    const enrichment = getEnrichment(ctx);
    expect(enrichment.notice).toBeTruthy();
    expect(enrichment.notice).toContain('german');
    expect(enrichment.notice).toContain('Germany');
    expect(enrichment.notice).toContain('DE');
  });

  it('emits no notice for an exact name match', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query: 'Japan', by: 'name' });
    const result = await refGeoLookup.handler(input, ctx);
    expect(result.alpha2).toBe('JP');
    expect(getEnrichment(ctx).notice).toBeUndefined();
  });

  it('emits no notice for an exact code match', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query: 'DE' });
    await refGeoLookup.handler(input, ctx);
    expect(getEnrichment(ctx).notice).toBeUndefined();
  });

  it('throws for unrecognized query', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query: 'XYZZY_NO_COUNTRY' });
    expect(() => refGeoLookup.handler(input, ctx)).toThrow();
  });

  it('formats output with flag, name, codes, and timezones', () => {
    const output = {
      alpha2: 'DE',
      alpha3: 'DEU',
      numeric_code: '276',
      area_km2: 357021,
      borders: ['AT', 'BE', 'CH', 'CZ', 'DK', 'FR', 'LU', 'NL', 'PL'],
      name: 'Germany',
      native_name: 'Deutschland',
      capital: 'Berlin',
      region: 'Europe',
      subregion: 'Western Europe',
      languages: [{ code: 'de', name: 'German' }],
      currencies: [{ code: 'EUR', name: 'Euro', symbol: '€', numeric_code: '978', minor_units: 2 }],
      calling_codes: ['+49'],
      tld: '.de',
      flag: '🇩🇪',
      timezones: ['Europe/Berlin'],
      dataset_version: 'countries-list 3.4.1',
    };
    const blocks = refGeoLookup.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('Germany');
    expect(text).toContain('DE');
    expect(text).toContain('DEU');
    expect(text).toContain('Berlin');
    expect(text).toContain('Europe');
    expect(text).toContain('German');
    expect(text).toContain('Euro');
    expect(text).toContain('+49');
    expect(text).toContain('Europe/Berlin');
    expect(text).toContain('**Dataset:** countries-list 3.4.1');
  });

  it('formats null capital and subregion gracefully', () => {
    const output = {
      alpha2: 'AQ',
      alpha3: 'ATA',
      numeric_code: '010',
      area_km2: 14000000,
      borders: [],
      name: 'Antarctica',
      native_name: 'Antarctica',
      capital: null,
      region: 'Antarctic',
      subregion: null,
      languages: [],
      currencies: [],
      calling_codes: [],
      tld: '.aq',
      flag: '🇦🇶',
      timezones: [],
      dataset_version: 'countries-list 3.4.1',
    };
    const blocks = refGeoLookup.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('Antarctica');
    expect(text).toContain('N/A');
  });

  it('returns .uk (not .gb) for the United Kingdom', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query: 'GB' });
    const result = await refGeoLookup.handler(input, ctx);
    expect(result.alpha2).toBe('GB');
    expect(result.tld).toBe('.uk');
  });

  it('leaves an unaffected country tld unchanged (JP → .jp)', async () => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query: 'JP' });
    const result = await refGeoLookup.handler(input, ctx);
    expect(result.tld).toBe('.jp');
  });

  // Characterization: exact names that are substrings of other countries stay unambiguous
  it.each([
    ['Guinea', 'GN'],
    ['Sudan', 'SD'],
    ['Samoa', 'WS'],
    ['Dominica', 'DM'],
    ['Niger', 'NE'],
    ['Georgia', 'GE'],
  ])(
    'resolves exact substring country name %s to %s with no fuzzy notice',
    async (query, alpha2) => {
      const ctx = createMockContext({ errors: refGeoLookup.errors });
      const input = refGeoLookup.input.parse({ query });
      const result = await refGeoLookup.handler(input, ctx);
      expect(result.alpha2).toBe(alpha2);
      expect(getEnrichment(ctx).notice).toBeUndefined();
    },
  );

  // Characterization: strict code modes reject non-ISO aliases
  it.each([
    ['UK', 'alpha2'],
    ['UAE', 'alpha3'],
  ] as const)('keeps by: %s strict — rejects %s as no_match', async (query, by) => {
    const ctx = createMockContext({ errors: refGeoLookup.errors });
    const input = refGeoLookup.input.parse({ query, by });
    expect(() => refGeoLookup.handler(input, ctx)).toThrow(
      expect.objectContaining({
        data: expect.objectContaining({ reason: 'no_match' }),
      }),
    );
  });

  // #60: trimming, diacritic folding, leading "The ", and unambiguous aliases
  it.each([
    ['UK', 'GB'],
    ['Great Britain', 'GB'],
    ['Britain', 'GB'],
    ['America', 'US'],
    ['United States of America', 'US'],
    ['USA', 'US'],
    ['UAE', 'AE'],
    ['DRC', 'CD'],
    ['DR Congo', 'CD'],
    ['Congo-Kinshasa', 'CD'],
    ['Congo-Brazzaville', 'CG'],
    ['Turkey', 'TR'],
    ['Czech Republic', 'CZ'],
    ['Holland', 'NL'],
    ['Burma', 'MM'],
    ['Cape Verde', 'CV'],
    ['Swaziland', 'SZ'],
    ['Macau', 'MO'],
    ['DPRK', 'KP'],
    ['Republic of Korea', 'KR'],
    ['Turkiye', 'TR'],
    ['Viet Nam', 'VN'],
    ["Cote d'Ivoire", 'CI'],
    ['The Netherlands', 'NL'],
    ['The Gambia', 'GM'],
    ['The Bahamas', 'BS'],
    ['  UK  ', 'GB'],
    ['  DE  ', 'DE'],
    ['  USA  ', 'US'],
  ])('resolves %j to %s with no fuzzy notice', async (query, expectedAlpha2) => {
    const result = await runToolContract(refGeoLookup, { query });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ alpha2: expectedAlpha2 });
    expect((result.structuredContent as Record<string, unknown>).notice).toBeUndefined();
    const text = expectText(result.content);
    expect(text).toContain(`(${expectedAlpha2} /`);
  });

  it('trims query in strict alpha2, alpha3, and name modes', async () => {
    const r2 = await runToolContract(refGeoLookup, { query: '  de  ', by: 'alpha2' });
    expect(r2.structuredContent).toMatchObject({ alpha2: 'DE' });
    const r3 = await runToolContract(refGeoLookup, { query: '  usa  ', by: 'alpha3' });
    expect(r3.structuredContent).toMatchObject({ alpha2: 'US' });
    const rn = await runToolContract(refGeoLookup, { query: '  USA  ', by: 'name' });
    expect(rn.structuredContent).toMatchObject({ alpha2: 'US' });
  });

  it.each([
    [
      'Korea',
      [
        { alpha2: 'KP', name: 'North Korea' },
        { alpha2: 'KR', name: 'South Korea' },
      ],
    ],
    [
      'Congo',
      [
        { alpha2: 'CD', name: 'Democratic Republic of the Congo' },
        { alpha2: 'CG', name: 'Republic of the Congo' },
      ],
    ],
    [
      'Virgin Islands',
      [
        { alpha2: 'VG', name: 'British Virgin Islands' },
        { alpha2: 'VI', name: 'U.S. Virgin Islands' },
      ],
    ],
  ])(
    'fails multi-match fuzzy query %j with ambiguous_match and candidate codes/names',
    async (query, candidates) => {
      const result = await runToolContract(refGeoLookup, { query });
      expect(result.isError).toBe(true);
      const firstCode = candidates[0]?.alpha2 ?? '';
      expect(result.structuredContent).toMatchObject({
        error: {
          code: JsonRpcErrorCode.ValidationError,
          data: {
            reason: 'ambiguous_match',
            candidates,
            recovery: { hint: expect.stringContaining(firstCode) },
          },
        },
      });
      const text = expectText(result.content);
      expect(text).toContain('ambiguous_match');
      for (const c of candidates) {
        expect(text).toContain(c.alpha2);
        expect(text).toContain(c.name);
      }
    },
  );

  it('escapes control characters in ambiguous_match messages', async () => {
    const result = await runToolContract(refGeoLookup, { query: '\tKorea' });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: {
        code: JsonRpcErrorCode.ValidationError,
        message: expect.stringContaining('\\u{0009}Korea'),
        data: { reason: 'ambiguous_match' },
      },
    });
    expect(expectText(result.content)).toContain('\\u{0009}Korea');
  });

  // #61: complete currency names and symbols from countries-list/currencies
  it('returns full English currency names and symbols for all 160 codes used across countries', () => {
    const seen = new Map<string, { name: string; symbol: string | null }>();
    for (const country of getGeoService().getAllCountries()) {
      for (const cur of country.currencies) {
        seen.set(cur.code, { name: cur.name, symbol: cur.symbol });
        expect(cur.name).not.toBe(cur.code);
        expect(cur.symbol).not.toBe(cur.code);
      }
    }
    expect(seen.size).toBe(160);
    expect(seen.get('XOF')).toEqual({ name: 'West African CFA Franc', symbol: 'F\u202FCFA' });
    expect(seen.get('CHE')).toEqual({ name: 'WIR Euro', symbol: null });
    expect(seen.get('CHF')).toEqual({ name: 'Swiss Franc', symbol: null });
  });

  it('renders full currency name on both structuredContent and content for SN', async () => {
    const result = await runToolContract(refGeoLookup, { query: 'SN' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      alpha2: 'SN',
      currencies: [{ code: 'XOF', name: 'West African CFA Franc', symbol: 'F\u202FCFA' }],
    });
    expect(expectText(result.content)).toContain('West African CFA Franc (XOF');
  });

  // #63: seven undelegated ccTLDs absent from the IANA root zone
  it.each(['BL', 'BQ', 'EH', 'MF', 'TA', 'UM', 'XK'])(
    'returns tld: null (formatted as N/A) for undelegated ccTLD %s (#63)',
    async (alpha2) => {
      const result = await runToolContract(refGeoLookup, { query: alpha2, by: 'alpha2' });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({ alpha2, tld: null });
      expect(expectText(result.content)).toContain('**TLD:** N/A');
    },
  );

  it('leaves GB (.uk) and all other 244 delegated countries with non-null ccTLDs (#63)', () => {
    const undelegated = new Set(['BL', 'BQ', 'EH', 'MF', 'TA', 'UM', 'XK']);
    const all = getGeoService().getAllCountries();
    expect(all).toHaveLength(252);
    for (const c of all) {
      if (undelegated.has(c.alpha2)) {
        expect(c.tld, `${c.alpha2} should have null tld`).toBeNull();
      } else if (c.alpha2 === 'GB') {
        expect(c.tld).toBe('.uk');
      } else {
        expect(c.tld, `${c.alpha2} tld`).toBe(`.${c.alpha2.toLowerCase()}`);
      }
    }
  });

  it('exposes dataset_version on structuredContent and content (#71)', async () => {
    const result = await runToolContract(refGeoLookup, { query: 'DE' });
    expect(result.isError).toBeFalsy();
    const sc = result.structuredContent as { dataset_version?: string };
    expect(sc.dataset_version).toMatch(/^countries-list \d+\.\d+\.\d+/);
    expect(expectText(result.content)).toContain(`**Dataset:** ${sc.dataset_version}`);
  });
});
