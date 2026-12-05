/**
 * @fileoverview Tests for the ref_constant_lookup tool.
 * @module tests/tools/ref-constant-lookup.tool.test
 */

import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { constants } from '@/data/physical-constants.js';
import { refConstantLookup } from '@/mcp-server/tools/definitions/ref-constant-lookup.tool.js';
import { initConstantsService } from '@/services/constants/constants-service.js';
import { expectText } from '../test-helpers.js';

beforeAll(() => {
  initConstantsService();
});

describe('refConstantLookup', () => {
  it('returns speed of light by exact name', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'speed of light' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.name).toContain('light');
    expect(result.value).toBeGreaterThan(0);
    expect(result.symbol).toBeTruthy();
    expect(result.unit).toBeTruthy();
    expect(result.dataset_version).toBeTruthy();
  });

  it('resolves by symbol shorthand', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'c' });
    const result = await refConstantLookup.handler(input, ctx);
    // speed of light symbol is 'c'
    expect(result.value).toBeGreaterThan(0);
    expect(result.symbol).toBeTruthy();
  });

  it('reports match_strategy "exact_symbol" for a case-sensitive symbol hit', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    // Capital G is the gravitational constant — a case-sensitive symbol match.
    const input = refConstantLookup.input.parse({ query: 'G' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.symbol).toBe('G');
    expect(result.match_strategy).toBe('exact_symbol');
  });

  it('reports match_strategy "exact_name" for an exact name/alias hit', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'speed of light' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.match_strategy).toBe('exact_name');
  });

  it('reports match_strategy "fuzzy" for a partial query', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    // "electron" is not an exact constant name — it partial-matches several.
    const input = refConstantLookup.input.parse({ query: 'electron' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.match_strategy).toBe('fuzzy');
  });

  it('resolves Planck constant by name', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'Planck constant' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.name.toLowerCase()).toContain('planck');
    expect(result.value).toBeGreaterThan(0);
    expect(result.exact).toBe(true); // 2019 SI redefinition made it exact
    // A mixed-case *name* must report exact_name, not exact_symbol (#38).
    expect(result.match_strategy).toBe('exact_name');
  });

  it('labels a mixed-case name query exact_name, not exact_symbol (#38)', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    // "Rydberg constant" is a capitalized name alias — before #38 it resolved through the
    // case-sensitive symbol index and was mislabeled exact_symbol.
    const byName = await refConstantLookup.handler(
      refConstantLookup.input.parse({ query: 'Rydberg constant' }),
      ctx,
    );
    expect(byName.name).toBe('Rydberg constant');
    expect(byName.match_strategy).toBe('exact_name');

    // The canonical symbol still reports exact_symbol and resolves the same constant.
    const bySymbol = await refConstantLookup.handler(
      refConstantLookup.input.parse({ query: 'R∞' }),
      ctx,
    );
    expect(bySymbol.name).toBe('Rydberg constant');
    expect(bySymbol.match_strategy).toBe('exact_symbol');
  });

  it('returns exact: true for defined constants', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'speed of light' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.exact).toBe(true);
    expect(result.uncertainty).toBeNull();
  });

  it('throws for unrecognized query', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'xyzzy_nonexistent_constant_12345' });
    expect(() => refConstantLookup.handler(input, ctx)).toThrow(/No physical constant matched/);
  });

  it('resolves capital G to gravitational constant (not standard gravity)', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'G' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.name).toBe('gravitational constant');
    expect(result.symbol).toBe('G');
    expect(result.value).toBeCloseTo(6.674e-11, 5);
  });

  it('resolves lowercase g to standard gravity (not gravitational constant)', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'g' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.name).toBe('standard acceleration of gravity');
    expect(result.value).toBeCloseTo(9.80665, 4);
  });

  it('returns related constants for direct name lookup', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'speed of light' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.related).toBeInstanceOf(Array);
    expect(result.related.length).toBeGreaterThan(0);
  });

  it('returns related constants for fuzzy match', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'electron' });
    const result = await refConstantLookup.handler(input, ctx);
    // "electron" should fuzzy-match several electron-related constants
    expect(result.name).toBeTruthy();
    expect(result.related).toBeInstanceOf(Array);
  });

  it('formats output with name, value, unit, and symbol', () => {
    const output = {
      name: 'speed of light in vacuum',
      symbol: 'c',
      value: 299792458,
      unit: 'm s⁻¹',
      uncertainty: null,
      uncertainty_relative: 'exact (defined)',
      description: 'The speed of light.',
      codata_id: 'CODATA-c',
      exact: true,
      match_strategy: 'exact_name' as const,
      dataset_version: 'CODATA 2022',
      related: [{ name: 'Planck constant', symbol: 'h' }],
    };
    const blocks = refConstantLookup.format!(output);
    expect(blocks.length).toBeGreaterThan(0);
    expect(blocks[0]!.type).toBe('text');
    const text = expectText(blocks);
    expect(text).toContain('speed of light in vacuum');
    expect(text).toContain('299792458');
    expect(text).toContain('m s⁻¹');
    expect(text).toContain('CODATA 2022');
    expect(text).toContain('Planck constant');
    // match_strategy must render to satisfy format-parity.
    expect(text).toContain('exact_name');
  });

  it('formats a fuzzy match with a caution annotation', () => {
    const output = {
      name: 'some constant',
      symbol: 'X',
      value: 1.23,
      unit: 'kg',
      uncertainty: 0.01,
      uncertainty_relative: '8.1e-6',
      description: 'A test constant.',
      codata_id: null,
      exact: false,
      match_strategy: 'fuzzy' as const,
      dataset_version: 'CODATA 2022',
      related: [],
    };
    const blocks = refConstantLookup.format!(output);
    const text = expectText(blocks);
    expect(text).not.toContain('Related constants');
    expect(text).toContain('fuzzy');
  });

  it('molar volume of ideal gas carries the 1 atm value with a matching pressure label', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'molar volume' });
    const result = await refConstantLookup.handler(input, ctx);
    expect(result.name).toBe('molar volume of ideal gas (STP)');
    expect(result.value).toBe(0.02241396954);
    expect(result.uncertainty_relative).toBe('exact (at 273.15 K, 101.325 kPa / 1 atm)');
    expect(result.exact).toBe(true);
  });

  it('drops single-letter/substring false positives from related[] (molar volume)', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'molar volume' });
    const result = await refConstantLookup.handler(input, ctx);
    const relatedNames = result.related.map((r) => r.name);
    // Previously matched via the 'e'/'g'/'me' substrings of "molar volume of ideal gas".
    expect(relatedNames).not.toContain('elementary charge');
    expect(relatedNames).not.toContain('gravitational constant');
    expect(relatedNames).not.toContain('electron mass');
    // A genuine whole-token relation still surfaces (shares {molar, gas}).
    expect(relatedNames).toContain('molar gas constant');
  });

  it('keeps genuine related constants for speed of light (shared {vacuum} token)', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    const input = refConstantLookup.input.parse({ query: 'speed of light' });
    const result = await refConstantLookup.handler(input, ctx);
    const relatedNames = result.related.map((r) => r.name);
    expect(result.related.length).toBeGreaterThan(0);
    expect(
      relatedNames.some(
        (n) => n === 'vacuum electric permittivity' || n === 'vacuum magnetic permeability',
      ),
    ).toBe(true);
    // Old substring false positives (via "ligHt"/"Elementary"/"Gravitational") are gone.
    expect(relatedNames).not.toContain('Planck constant');
    expect(relatedNames).not.toContain('elementary charge');
    expect(relatedNames).not.toContain('gravitational constant');
  });

  it('drops the domain-generic "constant" token so "X constant" entries no longer collide (#36)', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    // Before #36: "constant" appeared in 14 of 32 names but was not a stopword, so
    // any two "X constant" entries scored ≥1 on that shared word alone and returned
    // the first three "constant"-named entries in dataset array order.
    for (const query of ['Rydberg constant', 'von Klitzing constant', 'Josephson constant']) {
      const input = refConstantLookup.input.parse({ query });
      const result = await refConstantLookup.handler(input, ctx);
      const relatedNames = result.related.map((r) => r.name);
      // The old array-order trio — physically unrelated, matched only via "constant".
      expect(relatedNames).not.toContain('Planck constant');
      expect(relatedNames).not.toContain('reduced Planck constant');
      expect(relatedNames).not.toContain('Avogadro constant');
      // None of these three shares a real domain token with any other entry, so
      // an empty related[] is the correct result (better than noise, per #33).
      expect(result.related).toHaveLength(0);
    }
  });

  it('preserves genuine "constant" relations that share a real domain token (#36)', async () => {
    const ctx = createMockContext({ errors: refConstantLookup.errors });
    // Planck ↔ reduced Planck via the shared "planck" token — must survive.
    const planck = await refConstantLookup.handler(
      refConstantLookup.input.parse({ query: 'Planck constant' }),
      ctx,
    );
    expect(planck.related.map((r) => r.name)).toContain('reduced Planck constant');

    // molar gas constant ↔ molar volume of ideal gas via {molar, gas} — must survive.
    const molarGas = await refConstantLookup.handler(
      refConstantLookup.input.parse({ query: 'molar gas constant' }),
      ctx,
    );
    expect(molarGas.related.map((r) => r.name)).toContain('molar volume of ideal gas (STP)');
  });

  it('resolves all 32 constants as exact_name by exact NIST CODATA 2022 allascii.txt name (#72)', async () => {
    const nistCases: Array<[string, string]> = [
      ['speed of light in vacuum', 'c'],
      ['Planck constant', 'h'],
      ['reduced Planck constant', 'ℏ'],
      ['elementary charge', 'e'],
      ['Avogadro constant', 'N_A'],
      ['Boltzmann constant', 'k_B'],
      ['Newtonian constant of gravitation', 'G'],
      ['electron mass', 'm_e'],
      ['proton mass', 'm_p'],
      ['neutron mass', 'm_n'],
      ['vacuum electric permittivity', 'ε₀'],
      ['vacuum mag. permeability', 'μ₀'],
      ['fine-structure constant', 'α'],
      ['Rydberg constant', 'R∞'],
      ['Faraday constant', 'F'],
      ['molar gas constant', 'R'],
      ['Stefan-Boltzmann constant', 'σ'],
      ['Wien wavelength displacement law constant', 'b'],
      ['atomic mass constant', 'm_u'],
      ['Bohr radius', 'a₀'],
      ['Bohr magneton', 'μ_B'],
      ['nuclear magneton', 'μ_N'],
      ['electron volt', 'eV'],
      ['molar volume of ideal gas (273.15 K, 101.325 kPa)', 'V_m'],
      ['standard acceleration of gravity', 'g_n'],
      ['standard atmosphere', 'atm'],
      ['proton-electron mass ratio', 'm_p/m_e'],
      ['Compton wavelength', 'λ_C'],
      ['classical electron radius', 'r_e'],
      ['von Klitzing constant', 'R_K'],
      ['Josephson constant', 'K_J'],
      ['mag. flux quantum', 'Φ₀'],
    ];
    expect(nistCases).toHaveLength(32);

    for (const [nistName, expectedSymbol] of nistCases) {
      const result = await runToolContract(refConstantLookup, { query: nistName });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        symbol: expectedSymbol,
        match_strategy: 'exact_name',
      });
      expect(expectText(result.content)).toContain('exact_name');
    }
  });

  it('resolves all 30 non-null codata_id slugs verbatim and space-separated as exact_name while keeping canonical symbols exact_symbol (#72)', async () => {
    const withCodataId = constants.filter((c) => c.codata_id !== null);
    expect(withCodataId).toHaveLength(30);

    for (const c of withCodataId) {
      const slug = c.codata_id!;
      const spaced = slug.replaceAll('-', ' ');
      for (const query of [slug, spaced]) {
        const result = await runToolContract(refConstantLookup, { query });
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toMatchObject({
          name: c.name,
          symbol: c.symbol,
          codata_id: slug,
          match_strategy: 'exact_name',
        });
      }
      const bySymbol = await runToolContract(refConstantLookup, { query: c.symbol });
      expect(bySymbol.isError).toBeFalsy();
      expect(bySymbol.structuredContent).toMatchObject({
        name: c.name,
        match_strategy: 'exact_symbol',
      });
    }
  });

  it('returns CODATA 2022 values and uncertainties for neutron mass and proton-electron mass ratio (#63)', async () => {
    const neutron = await runToolContract(refConstantLookup, { query: 'neutron mass' });
    expect(neutron.isError).toBeFalsy();
    expect(neutron.structuredContent).toMatchObject({
      name: 'neutron mass',
      value: 1.67492750056e-27,
      uncertainty: 8.5e-37,
      uncertainty_relative: '5.1 × 10⁻¹⁰',
      exact: false,
    });
    const neutronText = expectText(neutron.content);
    expect(neutronText).toContain('1.67492750056e-27');
    expect(neutronText).toContain('5.1 × 10⁻¹⁰');

    const ratio = await runToolContract(refConstantLookup, {
      query: 'proton-electron mass ratio',
    });
    expect(ratio.isError).toBeFalsy();
    expect(ratio.structuredContent).toMatchObject({
      name: 'proton-electron mass ratio',
      value: 1836.152673426,
      uncertainty: 3.2e-8,
      uncertainty_relative: '1.7 × 10⁻¹¹',
      exact: false,
    });
    const ratioText = expectText(ratio.content);
    expect(ratioText).toContain('1836.152673426');
    expect(ratioText).toContain('1.7 × 10⁻¹¹');
  });
});
