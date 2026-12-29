/**
 * @fileoverview Tests for the ref_element_search tool.
 * @module tests/tools/ref-element-search.tool.test
 */

import { createMockContext, getEnrichment, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { refElementSearch } from '@/mcp-server/tools/definitions/ref-element-search.tool.js';
import { initElementsService } from '@/services/elements/elements-service.js';
import { expectAllText, expectNumber, expectRecord, expectText } from '../test-helpers.js';

beforeAll(() => {
  initElementsService();
});

describe('refElementSearch', () => {
  it.each([
    ['metal', 92],
    ['metals', 92],
    ['nonmetal', 18],
    ['nonmetals', 18],
    ['non-metal', 18],
    ['non-metals', 18],
    ['rare-earth', 17],
    ['rare-earths', 17],
    ['rare-earth metal', 17],
    ['rare-earth metals', 17],
    ['rare-earth elements', 17],
    ['rare earth element', 17],
    ['Rare Earth Elements', 17],
    ['rare earth', 17],
    ['rare earths', 17],
    ['rare earth metal', 17],
    ['  Rare Earth Metals  ', 17],
    ['ansition', 0],
    ['gas', 7],
  ] as const)('matches %s at category boundaries', async (category, totalMatches) => {
    const result = await runToolContract(refElementSearch, { category });
    expect(result.structuredContent).toMatchObject({ totalMatches, appliedFilters: { category } });
    const text = expectAllText(result.content);
    expect(text).toContain(category);
    if (totalMatches === 92) {
      for (const name of ['Uranium', 'Cerium', 'Iron']) expect(text).toContain(name);
      for (const name of ['Oxygen', 'Chlorine', 'Silicon']) expect(text).not.toContain(name);
    }
    if (totalMatches === 17)
      for (const name of ['Scandium', 'Yttrium', 'Lutetium']) expect(text).toContain(name);
    if (totalMatches === 18)
      for (const name of ['Oxygen', 'Oganesson']) expect(text).toContain(name);
  });

  it('filters rare earths to group 3 and counts unknown values in only the selected period', async () => {
    const result = await runToolContract(refElementSearch, { category: 'rare earths', group: 3 });
    expect(result.structuredContent).toMatchObject({
      totalMatches: 3,
      results: [{ symbol: 'Sc' }, { symbol: 'Y' }, { symbol: 'Lu' }],
    });
    const partial = await runToolContract(refElementSearch, {
      category: 'nonmetal',
      period: 1,
      electronegativity_range: { min: 0 },
    });
    expect(partial.structuredContent).toMatchObject({
      totalMatches: 1,
      results: [{ symbol: 'H' }],
      notice: expect.stringContaining('electronegativity: 1'),
    });
    expect(expectAllText(partial.content)).toContain('electronegativity: 1');
  });

  it('finds lithium at the exact abridged mass', async () => {
    const result = await runToolContract(refElementSearch, {
      atomic_mass_range: { min: 6.94, max: 6.94 },
    });
    expect(result.structuredContent).toMatchObject({
      totalMatches: 1,
      results: [{ symbol: 'Li', atomic_mass: 6.94 }],
    });
    expect(expectAllText(result.content)).toContain('6.94 u');
  });

  it('counts unknown values before bounds and returns the known high-melting transition metals', async () => {
    const appliedFilters = { category: 'transition metal', melting_point_k_range: { min: 2800 } };
    const result = await runToolContract(refElementSearch, appliedFilters);
    expect(result.structuredContent).toMatchObject({
      totalMatches: 5,
      appliedFilters,
      results: ['Mo', 'Ta', 'W', 'Re', 'Os'].map((symbol) => ({ symbol })),
      notice: expect.stringContaining('melting point: 8'),
    });
    const text = expectAllText(result.content);
    for (const value of ['2896 K', '3695 K', 'melting point: 8', '≥2800 K'])
      expect(text).toContain(value);
  });

  it('combines six inclusive ranges with group, period and category', async () => {
    const appliedFilters = {
      category: ' Metals ',
      group: 6,
      period: 6,
      atomic_number_range: { min: 74 },
      atomic_mass_range: { max: 183.84 },
      melting_point_k_range: { min: 3695 },
      boiling_point_k_range: { max: 5828 },
      density_range: { min: 0, max: 19.3 },
      electronegativity_range: { min: 2.36, max: 2.36 },
    };
    const result = await runToolContract(refElementSearch, appliedFilters);
    expect(result.structuredContent).toMatchObject({
      totalMatches: 1,
      appliedFilters,
      results: [
        {
          symbol: 'W',
          melting_point_k: 3695,
          boiling_point_k: 5828,
          density_g_per_cm3: 19.3,
          electronegativity_pauling: 2.36,
        },
      ],
    });
    expect(result.structuredContent).not.toHaveProperty('notice');
    const text = expectAllText(result.content);
    for (const value of ['≥74', '≤183.84 u', '≥3695 K', '≤5828 K', '0–19.3 g/cm³', '2.36–2.36'])
      expect(text).toContain(value);
  });

  it('keeps unfiltered missing properties, ignoring empty ranges', async () => {
    const result = await runToolContract(refElementSearch, {
      atomic_number_range: { min: 118 },
      density_range: {},
    });
    expect(expectRecord(result.structuredContent).appliedFilters).toEqual({
      atomic_number_range: { min: 118 },
    });
    expect(result.structuredContent).toMatchObject({
      results: [
        {
          symbol: 'Og',
          density_g_per_cm3: null,
          melting_point_k: null,
          boiling_point_k: null,
          electronegativity_pauling: null,
        },
      ],
    });
    expect(expectAllText(result.content).match(/N\/A/g)).toHaveLength(4);
    expect(result.structuredContent).not.toHaveProperty('notice');
  });

  it('combines zero-result guidance and independent missing counts even after an impossible bound', async () => {
    const filters = {
      atomic_number_range: { max: 0 },
      melting_point_k_range: { min: 0 },
      boiling_point_k_range: { min: 0 },
      density_range: { min: 0 },
      electronegativity_range: { min: 0 },
    };
    const result = await runToolContract(refElementSearch, filters);
    expect(result.structuredContent).toMatchObject({
      totalMatches: 0,
      results: [],
      appliedFilters: filters,
    });
    for (const value of [
      'No elements matched',
      'melting point: 15',
      'boiling point: 25',
      'density: 22',
      'electronegativity: 23',
      '≤0',
    ]) {
      expect(expectRecord(result.structuredContent).notice).toContain(value);
      expect(expectAllText(result.content)).toContain(value);
    }
  });

  it('rejects only empty ranges with recovery on both surfaces', async () => {
    const result = await runToolContract(refElementSearch, {
      category: ' ',
      atomic_mass_range: {},
      density_range: {},
    });
    expect(result.structuredContent).toMatchObject({
      error: { data: { reason: 'no_filters', recovery: { hint: expect.stringContaining('min') } } },
    });
    expect(expectAllText(result.content)).toContain('no_filters');
    expect(expectAllText(result.content)).toContain('min');
  });

  it.each([
    ['alkali', 12],
    ['transition', 50],
    ['transition metals', 34],
    ['halogens', 6],
  ] as const)('retains the %s subset', async (category, totalMatches) => {
    const result = await runToolContract(refElementSearch, { category });
    expect(result.structuredContent).toMatchObject({ totalMatches, appliedFilters: { category } });
    expect(expectAllText(result.content)).toContain(category);
  });
  it('filters by category', async () => {
    const ctx = createMockContext({ errors: refElementSearch.errors });
    const input = refElementSearch.input.parse({ category: 'noble gas' });
    const result = await refElementSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(expectNumber(enrichment.totalMatches)).toBeGreaterThan(0);
    expect(result.results.every((el) => el.category.includes('noble gas'))).toBe(true);
    expect(result.results.length).toBe(expectNumber(enrichment.totalMatches));
  });

  it('filters by period', async () => {
    const ctx = createMockContext({ errors: refElementSearch.errors });
    const input = refElementSearch.input.parse({ period: 1 });
    const result = await refElementSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    // Period 1 = H and He
    expect(expectNumber(enrichment.totalMatches)).toBe(2);
    expect(result.results.map((el) => el.symbol).sort()).toEqual(['H', 'He']);
  });

  it('filters by group', async () => {
    const ctx = createMockContext({ errors: refElementSearch.errors });
    const input = refElementSearch.input.parse({ group: 18 });
    const result = await refElementSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(expectNumber(enrichment.totalMatches)).toBeGreaterThan(0);
    expect(result.results.every((el) => el.category.includes('noble gas'))).toBe(true);
  });

  it('filters by atomic number range', async () => {
    const ctx = createMockContext({ errors: refElementSearch.errors });
    const input = refElementSearch.input.parse({ atomic_number_range: { min: 1, max: 10 } });
    const result = await refElementSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(expectNumber(enrichment.totalMatches)).toBe(10);
    expect(result.results.every((el) => el.number >= 1 && el.number <= 10)).toBe(true);
  });

  it('filters by atomic mass range', async () => {
    const ctx = createMockContext({ errors: refElementSearch.errors });
    const input = refElementSearch.input.parse({ atomic_mass_range: { min: 1, max: 5 } });
    const result = await refElementSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(expectNumber(enrichment.totalMatches)).toBeGreaterThan(0);
    // All results should have atomic mass in range
    for (const el of result.results) {
      if (el.atomic_mass != null) {
        expect(el.atomic_mass).toBeGreaterThanOrEqual(1);
        expect(el.atomic_mass).toBeLessThanOrEqual(5);
      }
    }
  });

  it('throws when no filter provided', async () => {
    const ctx = createMockContext({ errors: refElementSearch.errors });
    const input = refElementSearch.input.parse({});
    expect(() => refElementSearch.handler(input, ctx)).toThrow(/At least one filter/);
  });

  it('sets notice enrichment with no results on no match', async () => {
    const ctx = createMockContext({ errors: refElementSearch.errors });
    // Group 15, period 1 — no element exists there
    const input = refElementSearch.input.parse({ group: 15, period: 1 });
    const result = await refElementSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    expect(expectNumber(enrichment.totalMatches)).toBe(0);
    expect(result.results).toHaveLength(0);
    expect(enrichment.notice).toBeTruthy();
  });

  it('formats results listing each element', () => {
    const output = {
      results: [
        {
          number: 2,
          symbol: 'He',
          name: 'Helium',
          atomic_mass: 4.0026,
          melting_point_k: 0.95,
          boiling_point_k: 4.22,
          density_g_per_cm3: 0.0001785,
          electronegativity_pauling: null,
          atomic_mass_estimated: false,
          category: 'noble gas',
        },
        {
          number: 10,
          symbol: 'Ne',
          name: 'Neon',
          atomic_mass: 20.18,
          melting_point_k: 24.56,
          boiling_point_k: 27.07,
          density_g_per_cm3: 0.0008999,
          electronegativity_pauling: null,
          atomic_mass_estimated: false,
          category: 'noble gas',
        },
      ],
    };
    const blocks = refElementSearch.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('2');
    expect(text).toContain('He');
    expect(text).toContain('Helium');
    expect(text).toContain('Ne');
    expect(text).toContain('Neon');
    expect(text).toContain('noble gas');
  });

  it('exact category match: "transition metal" does not return post-transition metals', async () => {
    const ctx = createMockContext({ errors: refElementSearch.errors });
    const input = refElementSearch.input.parse({ category: 'transition metal' });
    const result = await refElementSearch.handler(input, ctx);
    // All results must be transition metals, not post-transition metals
    expect(result.results.every((el) => el.category === 'transition metal')).toBe(true);
    expect(result.results.some((el) => el.category === 'post-transition metal')).toBe(false);
  });

  it('appliedFilters enrichment echoes active filters', async () => {
    const ctx = createMockContext({ errors: refElementSearch.errors });
    const input = refElementSearch.input.parse({ period: 2, group: 1 });
    await refElementSearch.handler(input, ctx);
    const enrichment = getEnrichment(ctx);
    const appliedFilters = expectRecord(enrichment.appliedFilters);
    expect(appliedFilters.period).toBe(2);
    expect(appliedFilters.group).toBe(1);
  });

  it.each([
    ['alkali metal', 'alkali metals', '  Alkali Metals  ', 6],
    ['alkaline earth metal', 'alkaline earth metals', '  ALKALINE EARTH METALS ', 6],
    ['transition metal', 'transition metals', '  Transition Metals  ', 34],
    ['post-transition metal', 'post-transition metals', ' Post-Transition Metals ', 16],
    ['metalloid', 'metalloids', '  Metalloids ', 8],
    ['reactive nonmetal', 'reactive nonmetals', '  Reactive Nonmetals ', 11],
    ['noble gas', 'noble gases', '  Noble Gases  ', 7],
    ['lanthanide', 'lanthanides', '  Lanthanides ', 15],
    ['actinide', 'actinides', '  Actinides ', 15],
  ] as const)(
    'matches %s in singular, plural, mixed-case, and whitespace-padded forms (#70)',
    async (singular, plural, padded, expectedCount) => {
      for (const query of [singular, plural, padded]) {
        const result = await runToolContract(refElementSearch, { category: query });
        expect(result.isError).toBeFalsy();
        const sc = result.structuredContent as {
          results: Array<{ category: string }>;
          totalMatches: number;
          appliedFilters: { category: string };
        };
        expect(sc.totalMatches).toBe(expectedCount);
        expect(sc.results).toHaveLength(expectedCount);
        expect(sc.results.every((el) => el.category === singular)).toBe(true);
        // appliedFilters retains raw caller input
        expect(sc.appliedFilters.category).toBe(query);
      }
    },
  );

  it('maps halogen and halogens to all 6 group-17 elements and composes with other filters (#70)', async () => {
    for (const query of ['halogen', 'halogens', '  Halogens  ']) {
      const result = await runToolContract(refElementSearch, { category: query });
      expect(result.isError).toBeFalsy();
      const sc = result.structuredContent as {
        results: Array<{ number: number; symbol: string; category: string }>;
        totalMatches: number;
        appliedFilters: { category: string };
      };
      expect(sc.totalMatches).toBe(6);
      expect(sc.results.map((el) => el.symbol)).toEqual(['F', 'Cl', 'Br', 'I', 'At', 'Ts']);
      // Preserves stored category values (reactive nonmetal / metalloid)
      expect(sc.results.find((el) => el.symbol === 'F')?.category).toBe('reactive nonmetal');
      expect(sc.results.find((el) => el.symbol === 'At')?.category).toBe('metalloid');
      expect(sc.appliedFilters.category).toBe(query);
      const text = expectText(result.content);
      expect(text).toContain('Fluorine');
      expect(text).toContain('Tennessine');
    }

    // Intersects halogen with period filter
    const period2 = await runToolContract(refElementSearch, { category: 'halogens', period: 2 });
    expect(period2.structuredContent).toMatchObject({
      totalMatches: 1,
      results: [{ symbol: 'F', name: 'Fluorine' }],
    });

    // Intersects halogen with conflicting group filter → 0 matches
    const conflict = await runToolContract(refElementSearch, { category: 'halogen', group: 18 });
    expect(conflict.structuredContent).toMatchObject({ totalMatches: 0, results: [] });
  });

  it('never matches empty stems for short category strings "s" and "es" (#70)', async () => {
    const esRes = await runToolContract(refElementSearch, { category: 'es' });
    expect(esRes.structuredContent).toMatchObject({ totalMatches: 0, results: [] });

    const sRes = await runToolContract(refElementSearch, { category: 's' });
    const sc = sRes.structuredContent as {
      totalMatches: number;
      results: Array<{ category: string }>;
    };
    expect(sc.totalMatches).toBeLessThan(118);
    expect(sc.results.every((el) => el.category.toLowerCase().includes('s'))).toBe(true);
  });

  it('lists all 9 valid categories plus halogen in zero-result category notice while keeping raw appliedFilters and escaping caller text (#70)', async () => {
    const rawCategory = '  nonexistent\tcategory  ';
    const result = await runToolContract(refElementSearch, { category: rawCategory });
    expect(result.isError).toBeFalsy();
    const sc = result.structuredContent as {
      results: unknown[];
      totalMatches: number;
      appliedFilters: { category: string };
      notice: string;
    };
    expect(sc.totalMatches).toBe(0);
    expect(sc.results).toHaveLength(0);
    expect(sc.appliedFilters.category).toBe(rawCategory);
    expect(sc.notice).toContain('nonexistent\\u{0009}category');
    for (const valid of [
      'alkali metal',
      'alkaline earth metal',
      'transition metal',
      'post-transition metal',
      'metalloid',
      'reactive nonmetal',
      'noble gas',
      'lanthanide',
      'actinide',
      'halogen',
    ]) {
      expect(sc.notice).toContain(valid);
    }
    const text = expectAllText(result.content);
    expect(text).toContain('nonexistent');
    expect(text).toContain('0009');
    expect(text).not.toContain('\t');
    expect(text).toContain('halogen');
    expect(text).toContain('alkali metal');
  });
});
