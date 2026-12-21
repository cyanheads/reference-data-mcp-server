/**
 * @fileoverview Tests for the ref_element_lookup tool.
 * @module tests/tools/ref-element-lookup.tool.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { refElementLookup } from '@/mcp-server/tools/definitions/ref-element-lookup.tool.js';
import { initElementsService } from '@/services/elements/elements-service.js';
import { expectText } from '../test-helpers.js';

beforeAll(() => {
  initElementsService();
});

describe('refElementLookup', () => {
  it('looks up Carbon by name', async () => {
    const ctx = createMockContext({ errors: refElementLookup.errors });
    const input = refElementLookup.input.parse({ query: 'carbon' });
    const result = await refElementLookup.handler(input, ctx);
    expect(result.number).toBe(6);
    expect(result.symbol).toBe('C');
    expect(result.name).toBe('Carbon');
    expect(result.period).toBe(2);
    expect(result.block).toBe('p');
    expect(result.phase_at_stp).toBe('Solid');
    expect(result.radioactive).toBe(false);
    expect(result.natural).toBe(true);
    expect(result.dataset_version).toBeTruthy();
  });

  it('looks up Tungsten by symbol', async () => {
    const ctx = createMockContext({ errors: refElementLookup.errors });
    const input = refElementLookup.input.parse({ query: 'W', by: 'symbol' });
    const result = await refElementLookup.handler(input, ctx);
    expect(result.number).toBe(74);
    expect(result.symbol).toBe('W');
    expect(result.name).toBe('Tungsten');
  });

  it('looks up Gold by atomic number string', async () => {
    const ctx = createMockContext({ errors: refElementLookup.errors });
    const input = refElementLookup.input.parse({ query: '79', by: 'number' });
    const result = await refElementLookup.handler(input, ctx);
    expect(result.number).toBe(79);
    expect(result.symbol).toBe('Au');
    expect(result.name).toBe('Gold');
  });

  it('auto mode resolves by number first', async () => {
    const ctx = createMockContext({ errors: refElementLookup.errors });
    const input = refElementLookup.input.parse({ query: '1' });
    const result = await refElementLookup.handler(input, ctx);
    expect(result.number).toBe(1);
    expect(result.symbol).toBe('H');
  });

  it.each([
    ['  ', 'auto'],
    ['F e', 'symbol'],
    ['ir on', 'auto'],
    ['heliu', 'name'],
    ['Fe', 'name'],
    ['iron', 'symbol'],
  ] as const)('keeps %j unmatched in %s mode', async (query, by) => {
    const result = await runToolContract(refElementLookup, { query, by });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: {
        data: {
          reason: 'no_match',
          recovery: { hint: expect.stringContaining('ref_element_search') },
        },
      },
    });
    expect(expectText(result.content)).toContain('(reason no_match');
  });

  it.each([
    [' Fe ', 'auto', 'Fe', 'Iron', 26],
    ['\tfE\n', 'symbol', 'Fe', 'Iron', 26],
    [' iron ', 'auto', 'Fe', 'Iron', 26],
    ['\u00a0IRON\u00a0', 'name', 'Fe', 'Iron', 26],
    [' Aluminium ', 'auto', 'Al', 'Aluminum', 13],
    [' Caesium ', 'name', 'Cs', 'Cesium', 55],
    [' Sulphur ', 'name', 'S', 'Sulfur', 16],
    [' heliu ', 'auto', 'He', 'Helium', 2],
  ] as const)('ignores outer whitespace in %j (%s)', async (query, by, symbol, name, number) => {
    const result = await runToolContract(refElementLookup, { query, by });
    expect(result.structuredContent).toMatchObject({ symbol, name, number });
    expect(expectText(result.content)).toContain(`# ${symbol} — ${name} (Z=${number})`);
  });

  it('looks up a zero-padded atomic number on both response surfaces', async () => {
    const result = await runToolContract(refElementLookup, { query: '006', by: 'number' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({ number: 6, symbol: 'C', name: 'Carbon' });
    expect(expectText(result.content)).toContain('# C — Carbon (Z=6)');
  });

  it('returns null for sparse fields on synthetic elements (#73)', async () => {
    const result = await runToolContract(refElementLookup, { query: '118', by: 'number' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      number: 118,
      symbol: 'Og',
      name: 'Oganesson',
      atomic_mass: 295.216,
      electronegativity_pauling: null,
      density_g_per_cm3: null,
      melting_point_k: null,
      boiling_point_k: null,
      phase_at_stp: 'Expected to be a Gas',
      radioactive: true,
      natural: false,
    });
    expect(result.structuredContent).not.toHaveProperty('electron_configuration_semantic');
    const text = expectText(result.content);
    expect(text).toContain('**Density:** N/A');
    expect(text).toContain('**Melting point:** N/A');
    expect(text).toContain('**Boiling point:** N/A');
    expect(text).toContain('**Phase at STP:** Expected to be a Gas');
  });

  it('matches PubChem numeric values for W, Ta, Ra, Pb, and He (#73)', async () => {
    const cases = [
      { query: 'W', expected: { symbol: 'W', boiling_point_k: 5828 } },
      { query: 'Ta', expected: { symbol: 'Ta', density_g_per_cm3: 16.4 } },
      { query: 'Ra', expected: { symbol: 'Ra', density_g_per_cm3: 5, boiling_point_k: 1413 } },
      { query: 'Pb', expected: { symbol: 'Pb', electronegativity_pauling: 2.33 } },
      { query: 'He', expected: { symbol: 'He', melting_point_k: 0.95 } },
    ] as const;

    for (const { query, expected } of cases) {
      const result = await runToolContract(refElementLookup, { query, by: 'symbol' });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject(expected);
    }
  });

  it('validates all 118 elements against output schema, preserves Z=110–118 predicted phases and #21 antiquity (#73)', async () => {
    const categories = new Set<string>();
    for (let z = 1; z <= 118; z++) {
      const result = await runToolContract(refElementLookup, { query: String(z), by: 'number' });
      expect(result.isError).toBeFalsy();
      const parsed = refElementLookup.output.parse(result.structuredContent);
      categories.add(parsed.category);
      if (z >= 110 && z <= 117) {
        expect(parsed.phase_at_stp).toBe('Expected to be a Solid');
      } else if (z === 118) {
        expect(parsed.phase_at_stp).toBe('Expected to be a Gas');
      }
    }
    expect(categories.size).toBe(9);

    // #21 antiquity behavior preserved for Carbon, Zinc, and Bismuth
    for (const sym of ['C', 'Zn', 'Bi']) {
      const res = await runToolContract(refElementLookup, { query: sym, by: 'symbol' });
      expect(res.structuredContent).toMatchObject({
        discovery_year: null,
        discovery_scientists: 'Ancient',
      });
      expect(expectText(res.content)).toContain('**Discovered:** Known since antiquity');
    }
  });

  it('throws for unrecognized query', async () => {
    const ctx = createMockContext({ errors: refElementLookup.errors });
    const input = refElementLookup.input.parse({ query: 'notanelement12345' });
    expect(() => refElementLookup.handler(input, ctx)).toThrow(/No element matched/);
  });

  it.each(['6abc', '74.9', '1e2', '+6', '-6', ' 6', '6 ', ' 26 ', '6\n', '０６', '119'])(
    'returns no_match for atomic-number query %j in both modes',
    async (query) => {
      for (const by of ['auto', 'number'] as const) {
        const result = await runToolContract(refElementLookup, { query, by });
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({
          error: {
            code: JsonRpcErrorCode.NotFound,
            data: {
              reason: 'no_match',
              recovery: { hint: expect.stringContaining('ref_element_search') },
            },
          },
        });
        const text = expectText(result.content);
        expect(text).toContain('No element matched');
        expect(text).toContain('ref_element_search');
        expect(text).toContain('(reason no_match');
      }
    },
  );

  it('escapes caller text in both no_match messages', async () => {
    const result = await runToolContract(refElementLookup, { query: 'O\u202Exygén' });
    const message = 'No element matched "O\\u{202E}xygén".';
    expect(result.structuredContent).toMatchObject({
      error: { message: expect.stringContaining(message), data: { reason: 'no_match' } },
    });
    expect(expectText(result.content)).toContain(message);
  });

  it('resolves the IUPAC spelling Aluminium via the auto branch (#34)', async () => {
    const ctx = createMockContext({ errors: refElementLookup.errors });
    const input = refElementLookup.input.parse({ query: 'Aluminium' });
    const result = await refElementLookup.handler(input, ctx);
    expect(result.symbol).toBe('Al');
    expect(result.number).toBe(13);
    expect(result.name).toBe('Aluminum');
  });

  it('resolves Caesium with explicit by:"name" (#34 — the branch most likely to be missed)', async () => {
    const ctx = createMockContext({ errors: refElementLookup.errors });
    const input = refElementLookup.input.parse({ query: 'Caesium', by: 'name' });
    const result = await refElementLookup.handler(input, ctx);
    expect(result.symbol).toBe('Cs');
    expect(result.number).toBe(55);
  });

  it('resolves the British spelling Sulphur (#34)', async () => {
    const ctx = createMockContext({ errors: refElementLookup.errors });
    const input = refElementLookup.input.parse({ query: 'Sulphur' });
    const result = await refElementLookup.handler(input, ctx);
    expect(result.symbol).toBe('S');
    expect(result.number).toBe(16);
  });

  it('leaves an unrelated fuzzy name lookup unaffected by the alias map (#34 control)', async () => {
    const ctx = createMockContext({ errors: refElementLookup.errors });
    // A prefix fuzzy match with no alias-map entry must still resolve via startsWith.
    const input = refElementLookup.input.parse({ query: 'heliu' });
    const result = await refElementLookup.handler(input, ctx);
    expect(result.symbol).toBe('He');
    expect(result.name).toBe('Helium');
  });

  it('formats output with symbol, name, and atomic number', () => {
    const output = {
      number: 6,
      symbol: 'C',
      name: 'Carbon',
      atomic_mass: 12.011,
      atomic_mass_estimated: false,
      electron_configuration: '[He] 2s2 2p2',
      group: 14,
      period: 2,
      block: 'p',
      category: 'reactive nonmetal',
      electronegativity_pauling: 2.55,
      density_g_per_cm3: 2.267,
      melting_point_k: 3823,
      boiling_point_k: 4098,
      discovery_year: null,
      discovery_scientists: null,
      appearance: 'black (graphite) or clear (diamond)',
      phase_at_stp: 'Solid',
      radioactive: false,
      natural: true,
      dataset_version: 'PubChem Periodic Table (2026)',
    };
    const blocks = refElementLookup.format!(output);
    expect(blocks.length).toBeGreaterThan(0);
    const text = expectText(blocks);
    expect(text).toContain('C');
    expect(text).toContain('Carbon');
    expect(text).toContain('Z=6');
    expect(text).toContain('12.011');
    expect(text).toContain('PubChem Periodic Table (2026)');
  });

  it('formats antiquity elements as "Known since antiquity"', () => {
    const output = {
      number: 6,
      symbol: 'C',
      name: 'Carbon',
      atomic_mass: 12.011,
      atomic_mass_estimated: false,
      electron_configuration: '[He] 2s2 2p2',
      group: 14,
      period: 2,
      block: 'p',
      category: 'reactive nonmetal',
      electronegativity_pauling: 2.55,
      density_g_per_cm3: 2.267,
      melting_point_k: 3823,
      boiling_point_k: 4098,
      discovery_year: null,
      discovery_scientists: 'Ancient',
      appearance: 'black (graphite) or clear (diamond)',
      phase_at_stp: 'Solid',
      radioactive: false,
      natural: true,
      dataset_version: 'PubChem Periodic Table (2026)',
    };
    const blocks = refElementLookup.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('Known since antiquity');
    expect(text).not.toContain('Ancient by Ancient');
  });

  it('formats null properties as N/A', () => {
    const output = {
      number: 118,
      symbol: 'Og',
      name: 'Oganesson',
      atomic_mass: null,
      atomic_mass_estimated: true,
      electron_configuration: '[Rn]7s2 7p6 5f14 6d10 (predicted)',
      group: 18,
      period: 7,
      block: 'p',
      category: 'noble gas',
      electronegativity_pauling: null,
      density_g_per_cm3: null,
      melting_point_k: null,
      boiling_point_k: null,
      discovery_year: 2002,
      discovery_scientists: 'Oganessian et al.',
      appearance: null,
      phase_at_stp: 'Expected to be a Gas',
      radioactive: true,
      natural: false,
      dataset_version: 'PubChem Periodic Table (2026)',
    };
    const blocks = refElementLookup.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('N/A');
    expect(text).toContain('Og');
    expect(text).toContain('Oganesson');
  });
});
