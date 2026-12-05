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
          atomic_mass_estimated: false,
          category: 'noble gas',
        },
        {
          number: 10,
          symbol: 'Ne',
          name: 'Neon',
          atomic_mass: 20.18,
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
