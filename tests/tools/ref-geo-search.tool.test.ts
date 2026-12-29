/**
 * @fileoverview Tests for the ref_geo_search tool.
 * @module tests/tools/ref-geo-search.tool.test
 */

import { createMockContext, getEnrichment, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { refGeoSearch } from '@/mcp-server/tools/definitions/ref-geo-search.tool.js';
import { getGeoService, initGeoService } from '@/services/geo/geo-service.js';
import { initTimezoneService } from '@/services/timezone/timezone-service.js';
import { expectAllText, expectNumber, expectRecord, expectText } from '../test-helpers.js';

beforeAll(() => {
  initTimezoneService();
  initGeoService();
});

describe('refGeoSearch', () => {
  it('keeps page order, enrichment and matched currencies identical across detail levels', async () => {
    for (const filters of [
      { currency: 'EUR', limit: 50 },
      { keyword: 'a', limit: 101, offset: 0 },
      { keyword: 'a', limit: 100, offset: 100 },
      { keyword: 'a', limit: 100, offset: 200 },
      { keyword: 'a', offset: 249 },
      { keyword: '... ', region: 'Europe' },
      {
        keyword: 'U.K.',
        language: 'en',
        region: 'Europe',
        subregion: 'Northern Europe',
        currency: 'Pound Sterling',
      },
    ]) {
      const summary = await runToolContract(refGeoSearch, { ...filters, detail: 'summary' });
      const full = await runToolContract(refGeoSearch, { ...filters, detail: 'full' });
      const { results: rows, ...meta } = expectRecord(summary.structuredContent);
      const { results, ...fullMeta } = expectRecord(full.structuredContent);
      expect(meta).not.toHaveProperty('error');
      expect(fullMeta).toEqual(meta);
      if (!Array.isArray(rows) || !Array.isArray(results))
        throw new Error('Expected country lists');
      expect(results).toHaveLength(rows.length);
      if (filters.currency === 'EUR') expect(rows).toHaveLength(37);
      if (filters.currency === 'Pound Sterling') expect(rows).toMatchObject([{ alpha2: 'GB' }]);
      for (const [i, row] of rows.entries()) {
        expect(results[i]).toMatchObject(row);
        expect(results[i]).toHaveProperty('borders');
        expect(results[i]).not.toHaveProperty('dataset_version');
        expect(row).not.toHaveProperty('borders');
        expect(expectText(full.content)).toContain(`(${row.alpha2} /`);
      }
      if (meta.nextOffset)
        expect(expectAllText(full.content)).toContain(`**Next Offset:** ${meta.nextOffset}`);
    }
  });

  it('returns all 252 countries under both their region and subregion', () => {
    const service = getGeoService();
    const ctx = createMockContext();
    for (const c of service.getAllCountries()) {
      if (!c.subregion) throw new Error(c.alpha2);
      const page = service.search({ region: c.region, subregion: c.subregion, limit: 100 }, ctx);
      expect(page.results.some((row) => row.alpha2 === c.alpha2)).toBe(true);
    }
  });
  it('defaults to a seven-field summary, retaining the matched secondary currency', async () => {
    const result = await runToolContract(refGeoSearch, { currency: 'CHE' });
    expect(result.structuredContent).toMatchObject({ totalMatches: 1 });
    expect(expectRecord(result.structuredContent).results).toEqual([
      {
        alpha2: 'CH',
        alpha3: 'CHE',
        name: 'Switzerland',
        flag: '🇨🇭',
        capital: 'Bern',
        region: 'Europe',
        currency_code: 'CHE',
      },
    ]);
    expect(expectText(result.content)).toContain('Currency: CHE');
  });

  it.each([
    ['UK', 'CI GB GL TO UA'],
    ['U.K.', 'CI GB GL TO UA'],
    ['Sudan', 'SD SS'],
    ['Honduras', 'HN'],
    ['Pakistan', 'PK'],
    ['Bogota', 'CO'],
    ['Brasilia', 'BR'],
    ['San Jose', 'CR'],
    ['Turkey', 'TR'],
    ['...', ''],
    ['Malabo', ''],
    ['Ciudad de la Paz', 'GQ'],
  ])('matches normalized keyword %j without partial aliases', async (keyword, codes) => {
    const result = await runToolContract(refGeoSearch, { keyword });
    const rows = refGeoSearch.output.parse(result.structuredContent).results;
    expect(rows.map((c) => c.alpha2).join(' ')).toBe(codes);
    for (const row of rows) expect(expectText(result.content)).toContain(row.name);
    if (!codes) expect(expectAllText(result.content)).toContain('No countries matched');
  });

  it.each([
    ['RU', 'Europe'],
    ['CY TL', 'Asia'],
    ['IO TF', 'Africa'],
    ['BV GS', 'Americas'],
    ['CX CC HM', 'Oceania'],
  ])('filters %s under %s and its subregion', async (codes, region) => {
    for (const alpha2 of codes.split(' ')) {
      const subregion = getGeoService().lookupByAlpha2(alpha2)?.subregion ?? undefined;
      const result = await runToolContract(refGeoSearch, { region, subregion, limit: 100 });
      expect(expectRecord(result.structuredContent).results).toContainEqual(
        expect.objectContaining({ alpha2, region }),
      );
      expect(expectText(result.content)).toContain(`(${alpha2} /`);
    }
  });

  it('retains the matched currency and renders all country details', async () => {
    const result = await runToolContract(refGeoSearch, { currency: 'CHE', detail: 'full' });
    expect(result.structuredContent).toMatchObject({
      results: [
        {
          alpha2: 'CH',
          currency_code: 'CHE',
          numeric_code: '756',
          currencies: expect.arrayContaining([
            { code: 'CHE', symbol: null, name: 'WIR Euro', numeric_code: '947', minor_units: 2 },
          ]),
        },
      ],
    });
    for (const field of [
      'CHE',
      '756',
      '947',
      'WIR Euro',
      'minor units: 2',
      'Europe/Zurich',
      '+41',
      '.ch',
      'Western Europe',
      'German',
      'Bern',
    ])
      expect(expectText(result.content)).toContain(field);
  });

  it('requires filters for full detail too', async () => {
    const result = await runToolContract(refGeoSearch, { detail: 'full' });
    expect(result.structuredContent).toMatchObject({
      error: {
        data: { reason: 'no_filters', recovery: { hint: expect.stringContaining('keyword') } },
      },
    });
    expect(expectAllText(result.content)).toContain('no_filters');
  });
  it('searches by region', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ region: 'Oceania' });
    const result = await refGeoSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(expectNumber(enrichment.totalMatches)).toBeGreaterThan(0);
    expect(result.results.every((c) => c.region === 'Oceania')).toBe(true);
    // Oceania has ~20 countries, default limit is 20 so may not be truncated
    expect(typeof enrichment.truncated).toBe('boolean');
  });

  it('searches by language code', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ language: 'pt' });
    const result = await refGeoSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(expectNumber(enrichment.totalMatches)).toBeGreaterThan(0);
    // Should include Brazil and Portugal at minimum
    const names = result.results.map((c) => c.name);
    expect(names.some((n) => n.includes('Brazil') || n.includes('Portugal'))).toBe(true);
  });

  it('searches by currency', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ currency: 'EUR' });
    await refGeoSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(expectNumber(enrichment.totalMatches)).toBeGreaterThan(0);
    // EUR is used by many EU countries
    expect(expectNumber(enrichment.totalMatches)).toBeGreaterThan(5);
  });

  it('applies limit correctly', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ region: 'Americas', limit: 5 });
    const result = await refGeoSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(result.results.length).toBeLessThanOrEqual(5);
    if (expectNumber(enrichment.totalMatches) > 5) {
      expect(enrichment.truncated).toBe(true);
    }
  });

  it('searches by keyword matching capital', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ keyword: 'Tokyo' });
    const result = await refGeoSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(expectNumber(enrichment.totalMatches)).toBeGreaterThan(0);
    const names = result.results.map((c) => c.name);
    expect(names).toContain('Japan');
  });

  it('throws when no filter provided', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({});
    expect(() => refGeoSearch.handler(input, ctx)).toThrow(/at least one/i);
  });

  it('language filter uses exact code match — "es" does not match Portuguese', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ language: 'es' });
    const result = await refGeoSearch.handler(input, ctx);
    const names = result.results.map((c) => c.name);
    // Portuguese-speaking countries should NOT appear in Spanish results
    expect(names).not.toContain('Brazil');
    expect(names).not.toContain('Portugal');
  });

  it('subregion filter uses exact match — "Eastern Asia" does not match South-Eastern Asia', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ subregion: 'Eastern Asia', limit: 100 });
    const result = await refGeoSearch.handler(input, ctx);
    // All results should be exactly Eastern Asia, not South-Eastern Asia
    const names = result.results.map((c) => c.name);
    // Vietnam, Indonesia, Thailand are South-Eastern Asia — should NOT appear
    expect(names).not.toContain('Vietnam');
    expect(names).not.toContain('Indonesia');
    // China and Japan are Eastern Asia — should appear
    expect(names.some((n) => n === 'China' || n === 'Japan')).toBe(true);
  });

  it('sets notice enrichment with no results', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ region: 'Oceania', language: 'de' });
    const result = await refGeoSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    // German-speaking countries are not in Oceania
    expect(expectNumber(enrichment.totalMatches)).toBe(0);
    expect(result.results).toHaveLength(0);
    expect(enrichment.notice).toBeTruthy();
  });

  it('appliedFilters enrichment echoes active filters', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ region: 'Europe', limit: 10 });
    await refGeoSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    const appliedFilters = expectRecord(enrichment.appliedFilters);
    expect(appliedFilters.region).toBe('Europe');
    expect(appliedFilters.limit).toBe(10);
  });

  it('formats results with flags, names, and codes', () => {
    const output = {
      results: [
        {
          alpha2: 'DE',
          alpha3: 'DEU',
          name: 'Germany',
          capital: 'Berlin',
          region: 'Europe',
          currency_code: 'EUR',
          flag: '🇩🇪',
        },
        {
          alpha2: 'FR',
          alpha3: 'FRA',
          name: 'France',
          capital: 'Paris',
          region: 'Europe',
          currency_code: 'EUR',
          flag: '🇫🇷',
        },
      ],
      dataset_version: 'countries-list 3.4.1',
    };
    const blocks = refGeoSearch.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('Germany');
    expect(text).toContain('DE');
    expect(text).toContain('France');
    expect(text).toContain('Paris');
    expect(text).toContain('EUR');
    expect(text).toContain('**Dataset:** countries-list 3.4.1');
  });

  // Characterization: results are returned in ISO alpha-2 order
  it('returns matching countries ordered by ISO alpha-2 code', async () => {
    const ctx = createMockContext({ errors: refGeoSearch.errors });
    const input = refGeoSearch.input.parse({ region: 'Europe', limit: 100 });
    const result = await refGeoSearch.handler(input, ctx);
    const codes = result.results.map((c) => c.alpha2);
    expect(codes).toEqual([...codes].sort());
  });

  // #61: currency whole-word, diacritic-folded, code-first matching and multi-currency summary pick
  it.each([
    ['franc', 25],
    ['dinar', 9],
    ['rupee', 8],
    ['CFA', 14],
    ['yen', 2],
    ['krona', 2],
    ['won', 2],
    ['sol', 1],
    ['som', 2],
    ['leu', 2],
    ['lek', 1],
    ['kip', 1],
    ['colon', 2],
    ['US', 20],
    ['British Pound', 6],
    ['United Arab Emirates Dirham', 1],
    ['Chinese Yuan', 2],
    ['sterl', 0],
    ['au', 0],
    ['ru', 0],
  ])('currency filter %j matches %d countries', async (currency, expectedCount) => {
    const result = await runToolContract(refGeoSearch, { currency, limit: 100 });
    expect(result.isError).toBeFalsy();
    const structured = result.structuredContent as {
      results: Array<{ alpha2: string; currency_code: string | null }>;
      totalMatches: number;
    };
    expect(structured.totalMatches).toBe(expectedCount);
    expect(structured.results).toHaveLength(expectedCount);
    if (currency === 'US') {
      expect(structured.results.every((c) => c.currency_code === 'USD')).toBe(true);
    }
  });

  it.each([
    ['British Pound Sterling', 'GBP', 6],
    ['Pound Sterling', 'GBP', 6],
    [' stérling ', 'GBP', 6],
    ['United States Dollar', 'USD', 20],
    ['UAE Dirham', 'AED', 1],
    ['Yuan Renminbi', 'CNY', 2],
    ['renminbi', 'CNY', 2],
  ] as const)('matches %s like %s', async (currency, code, totalMatches) => {
    const result = await runToolContract(refGeoSearch, { currency });
    const canonical = await runToolContract(refGeoSearch, { currency: code });
    expect(result.structuredContent).toMatchObject({ totalMatches });
    expect(result.structuredContent).toMatchObject({
      results: refGeoSearch.output!.parse(canonical.structuredContent).results,
    });
    expect(expectAllText(result.content)).toContain(`Currency: ${code}`);
  });

  it.each(['America', ' The AMERICAS '])('pages %s as Americas', async (region) => {
    for (const offset of [0, 20, 40, 55, 57]) {
      const page = await runToolContract(refGeoSearch, { region, offset });
      const canonical = await runToolContract(refGeoSearch, { region: 'Americas', offset });
      expect(page.structuredContent).toMatchObject({ totalMatches: 57 });
      expect(page.structuredContent).toMatchObject({
        results: refGeoSearch.output!.parse(canonical.structuredContent).results,
      });
      expect(expectAllText(page.content)).toContain(
        offset === 57 ? 'offset 57' : 'Region: Americas',
      );
    }
  });

  it('picks the matched currency_code on multi-currency summary rows for name filters', async () => {
    const rupeeRes = await runToolContract(refGeoSearch, { currency: 'rupee', limit: 100 });
    const rupeeRows = (
      rupeeRes.structuredContent as {
        results: Array<{ alpha2: string; currency_code: string | null }>;
      }
    ).results;
    const rupeeByCode = new Map(rupeeRows.map((r) => [r.alpha2, r.currency_code]));
    expect(rupeeByCode.get('BT')).toBe('INR');
    expect(rupeeByCode.get('ZW')).toBe('INR');

    const dollarRes = await runToolContract(refGeoSearch, { currency: 'dollar', limit: 100 });
    const dollarRows = (
      dollarRes.structuredContent as {
        results: Array<{ alpha2: string; currency_code: string | null }>;
      }
    ).results;
    const dollarByCode = new Map(dollarRows.map((r) => [r.alpha2, r.currency_code]));
    expect(dollarByCode.get('PA')).toBe('USD');
    expect(dollarByCode.get('HT')).toBe('USD');
    expect(dollarByCode.get('ZW')).toBe('USD');
  });

  // #62: subregions populated, ZM/ZW fixed, aliases, zero-result notices, paging, limit clamping, no "ranked"
  it('populates UN M49 subregions for all 252 countries and places ZM/ZW in Eastern Africa', () => {
    const all = getGeoService().getAllCountries();
    expect(all).toHaveLength(252);
    expect(all.filter((c) => c.subregion === null)).toEqual([]);

    const expected: Record<string, string> = {
      AI: 'Caribbean',
      BQ: 'Caribbean',
      KY: 'Caribbean',
      BM: 'Northern America',
      GG: 'Northern Europe',
      JE: 'Northern Europe',
      AC: 'Western Africa',
      TA: 'Western Africa',
      UM: 'Micronesia',
      IO: 'Eastern Africa',
      TF: 'Eastern Africa',
      ZM: 'Eastern Africa',
      ZW: 'Eastern Africa',
      BV: 'South America',
      GS: 'South America',
      HM: 'Australia and New Zealand',
      XK: 'Southern Europe',
    };
    for (const [code, subregion] of Object.entries(expected)) {
      expect(getGeoService().lookupByAlpha2(code)?.subregion).toBe(subregion);
    }
  });

  it.each([
    ['Southeast Asia', 11],
    ['Southeastern Asia', 11],
    ['South-Eastern Asia', 11],
    ['North America', 5],
    ['Northern America', 5],
    ['Antarctica', 1],
    ['Antarctic', 1],
  ])('normalizes subregion %j and returns %d countries', async (subregion, expectedCount) => {
    const result = await runToolContract(refGeoSearch, { subregion, limit: 100 });
    expect(result.isError).toBeFalsy();
    const structured = result.structuredContent as {
      results: Array<{ alpha2: string }>;
      totalMatches: number;
    };
    expect(structured.totalMatches).toBe(expectedCount);
    expect(structured.results).toHaveLength(expectedCount);
  });

  it('normalizes region "Antarctica" to "Antarctic" without substring matching', async () => {
    const ant = await runToolContract(refGeoSearch, { region: 'Antarctica', limit: 100 });
    const antStructured = ant.structuredContent as {
      results: Array<{ alpha2: string; region: string }>;
      totalMatches: number;
    };
    expect(antStructured.totalMatches).toBe(1);
    expect(antStructured.results[0]?.alpha2).toBe('AQ');
    expect(antStructured.results.every((c) => c.region === 'Antarctic')).toBe(true);

    const partial = await runToolContract(refGeoSearch, { region: 'Eur' });
    expect((partial.structuredContent as { totalMatches: number }).totalMatches).toBe(0);
  });

  it('lists valid values in zero-result notices for unrecognized region and subregion', async () => {
    const badSub = await runToolContract(refGeoSearch, { subregion: 'Middle East' });
    const badSubStructured = badSub.structuredContent as { totalMatches: number; notice?: string };
    expect(badSubStructured.totalMatches).toBe(0);
    expect(badSubStructured.notice).toContain('South-Eastern Asia');
    expect(badSubStructured.notice).toContain('Western Asia');
    const badSubText = expectAllText(badSub.content);
    expect(badSubText).toContain('South-Eastern Asia');

    const badReg = await runToolContract(refGeoSearch, { region: 'Middle East' });
    const badRegStructured = badReg.structuredContent as { totalMatches: number; notice?: string };
    expect(badRegStructured.totalMatches).toBe(0);
    expect(badRegStructured.notice).toContain('Africa');
    expect(badRegStructured.notice).toContain('Antarctic');
    expect(badRegStructured.notice).toContain('Oceania');
  });

  it('pages across all 248 matches for keyword="a" using offset and nextOffset on both surfaces', async () => {
    const seen = new Set<string>();

    const p1 = await runToolContract(refGeoSearch, { keyword: 'a', limit: 100 });
    const s1 = p1.structuredContent as {
      results: Array<{ alpha2: string }>;
      totalMatches: number;
      truncated: boolean;
      nextOffset?: number;
      appliedFilters: Record<string, unknown>;
    };
    expect(s1.totalMatches).toBe(248);
    expect(s1.results).toHaveLength(100);
    expect(s1.truncated).toBe(true);
    expect(s1.nextOffset).toBe(100);
    expect(s1.appliedFilters.offset).toBeUndefined();
    const t1 = expectAllText(p1.content);
    expect(t1).toContain('**Next Offset:** 100');
    for (const r of s1.results) seen.add(r.alpha2);

    const p2 = await runToolContract(refGeoSearch, { keyword: 'a', limit: 100, offset: 100 });
    const s2 = p2.structuredContent as {
      results: Array<{ alpha2: string }>;
      totalMatches: number;
      truncated: boolean;
      nextOffset?: number;
      appliedFilters: Record<string, unknown>;
    };
    expect(s2.results).toHaveLength(100);
    expect(s2.truncated).toBe(true);
    expect(s2.nextOffset).toBe(200);
    expect(s2.appliedFilters.offset).toBe(100);
    const t2 = expectAllText(p2.content);
    expect(t2).toContain('**Next Offset:** 200');
    expect(t2).toContain('offset=100');
    for (const r of s2.results) seen.add(r.alpha2);

    const p3 = await runToolContract(refGeoSearch, { keyword: 'a', limit: 100, offset: 200 });
    const s3 = p3.structuredContent as {
      results: Array<{ alpha2: string }>;
      totalMatches: number;
      truncated: boolean;
      nextOffset?: number;
      appliedFilters: Record<string, unknown>;
    };
    expect(s3.results).toHaveLength(48);
    expect(s3.truncated).toBe(false);
    expect(s3.nextOffset).toBeUndefined();
    expect(s3.appliedFilters.offset).toBe(200);
    const t3 = expectAllText(p3.content);
    expect(t3).not.toContain('Next Offset');
    for (const r of s3.results) seen.add(r.alpha2);

    expect(seen.size).toBe(248);
    expect(seen.has('GG')).toBe(true); // St. Peter Port → Saint Peter Port
  });

  it('clamps limit > 100 with a notice and emits a notice when offset >= totalMatches', async () => {
    const clamped = await runToolContract(refGeoSearch, { keyword: 'a', limit: 101 });
    expect(clamped.isError).toBeFalsy();
    const cs = clamped.structuredContent as {
      results: unknown[];
      totalMatches: number;
      truncated: boolean;
      nextOffset?: number;
      appliedFilters: { limit: number };
      notice?: string;
    };
    expect(cs.results).toHaveLength(100);
    expect(cs.truncated).toBe(true);
    expect(cs.nextOffset).toBe(100);
    expect(cs.appliedFilters.limit).toBe(100);
    expect(cs.notice).toContain('101');
    expect(cs.notice).toContain('100');

    const pastEnd = await runToolContract(refGeoSearch, { keyword: 'a', offset: 248 });
    expect(pastEnd.isError).toBeFalsy();
    const ps = pastEnd.structuredContent as {
      results: unknown[];
      totalMatches: number;
      truncated: boolean;
      nextOffset?: number;
      notice?: string;
    };
    expect(ps.results).toHaveLength(0);
    expect(ps.totalMatches).toBe(248);
    expect(ps.truncated).toBe(false);
    expect(ps.nextOffset).toBeUndefined();
    expect(ps.notice).toContain('248');
  });

  it('rejects negative offset or non-positive limit at input schema validation', () => {
    expect(refGeoSearch.input.safeParse({ keyword: 'a', offset: -1 }).success).toBe(false);
    expect(refGeoSearch.input.safeParse({ keyword: 'a', limit: 0 }).success).toBe(false);
  });

  it('describes ordering as ISO alpha-2 code (not "ranked") and uses "South-Eastern Asia" as subregion example', () => {
    expect(refGeoSearch.description.toLowerCase()).not.toContain('ranked');
    expect(refGeoSearch.description).toContain('ordered by ISO alpha-2 code');
    const subregionDesc = refGeoSearch.input.shape.subregion.description ?? '';
    expect(subregionDesc).toContain('South-Eastern Asia');
    expect(subregionDesc).toContain('Australia and New Zealand');
    expect(subregionDesc).toContain('Antarctic');
  });

  it('exposes dataset_version at response root (not per item) on structuredContent and content (#71)', async () => {
    const nonEmpty = await runToolContract(refGeoSearch, { region: 'Oceania', limit: 2 });
    expect(nonEmpty.isError).toBeFalsy();
    const sc = nonEmpty.structuredContent as {
      results: Array<Record<string, unknown>>;
      dataset_version?: string;
    };
    expect(sc.dataset_version).toMatch(/^countries-list \d+\.\d+\.\d+/);
    expect(sc.results.length).toBeGreaterThan(0);
    for (const item of sc.results) {
      expect('dataset_version' in item).toBe(false);
    }
    expect(expectText(nonEmpty.content)).toContain(`**Dataset:** ${sc.dataset_version}`);

    const empty = await runToolContract(refGeoSearch, { keyword: 'xyzzynocountry999' });
    expect(empty.isError).toBeFalsy();
    const emptySc = empty.structuredContent as { dataset_version?: string; results: unknown[] };
    expect(emptySc.results).toHaveLength(0);
    expect(emptySc.dataset_version).toBe(sc.dataset_version);
    expect(expectText(empty.content)).toContain(`**Dataset:** ${sc.dataset_version}`);
  });
});
