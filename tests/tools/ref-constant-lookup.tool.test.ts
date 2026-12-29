/**
 * @fileoverview Tests for the ref_constant_lookup tool.
 * @module tests/tools/ref-constant-lookup.tool.test
 */

import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { quantities } from '@/data/codata-2022.js';
import { constants } from '@/data/physical-constants.js';
import { refConstantLookup } from '@/mcp-server/tools/definitions/ref-constant-lookup.tool.js';
import {
  getConstantsService,
  initConstantsService,
} from '@/services/constants/constants-service.js';
import { expectAllText, expectText } from '../test-helpers.js';

beforeAll(() => {
  initConstantsService();
});

describe('refConstantLookup', () => {
  it.each([
    ['mu', 'vacuum magnetic permeability', 'fuzzy'],
    ['MU', 'vacuum magnetic permeability', 'fuzzy'],
    ['m_u', 'atomic mass constant', 'exact_symbol'],
    ['M_u', 'molar mass constant', 'exact_symbol'],
    ['m_p', 'proton mass', 'exact_symbol'],
    ['m_P', 'Planck mass', 'exact_symbol'],
    ['Planck mass m_P', 'Planck mass', 'exact_name'],
    ['g_n', 'standard acceleration of gravity', 'exact_symbol'],
    ['G_N', 'gravitational constant', 'exact_symbol'],
    ['h_bar', 'reduced Planck constant', 'exact_name'],
    ['R_∞', 'Rydberg constant', 'exact_name'],
    ['ε_0', 'vacuum electric permittivity', 'exact_name'],
    ['STP', 'molar volume of ideal gas (STP)', 'fuzzy'],
    ['273.15 K', 'molar volume of ideal gas (STP)', 'fuzzy'],
    ['wavelength', 'Compton wavelength', 'fuzzy'],
    ['Planck constant in eV s', 'Planck constant in eV/Hz', 'exact_name'],
    ['electron magnetic moment', 'electron mag. mom.', 'exact_name'],
    ['proton gyromagnetic ratio', 'proton gyromag. ratio', 'exact_name'],
    [
      'electron magnetic moment to Bohr magneton ratio',
      'electron mag. mom. to Bohr magneton ratio',
      'exact_name',
    ],
    ['atomic unit of magnetic flux density', 'atomic unit of mag. flux density', 'exact_name'],
  ])('resolves %s to %s', async (query, name, match_strategy) => {
    const result = await runToolContract(refConstantLookup, { query });
    expect(result.structuredContent).toMatchObject({ name, match_strategy });
    expect(expectAllText(result.content)).toContain(`# ${name}`);
  });

  it.each(['a_mu', 'g_e', 'm_h', 'k_e'])(
    'declines the unindexed symbol %s instead of matching letters across its underscore',
    async (query) => {
      const result = await runToolContract(refConstantLookup, { query });
      expect(result.structuredContent).toMatchObject({ error: { data: { reason: 'no_match' } } });
      expect(expectAllText(result.content)).toContain('no_match');
    },
  );

  it.each([
    ['h', 'J s', 'exact (defined)'],
    ['R_K', 'Ω', 'exact (derived: h/e²)'],
    ['α', 'dimensionless', '1.6 × 10⁻¹⁰'],
    ['a₀', 'm', '1.6 × 10⁻¹⁰'],
    ['μ_N', 'J T⁻¹', '3.1 × 10⁻¹⁰'],
    ['r_e', 'm', '4.7 × 10⁻¹⁰'],
    ['electron g factor', 'dimensionless', '1.8 × 10⁻¹³'],
  ])(
    'keeps published precision and equivalent curated units for %s',
    async (query, unit, uncertainty_relative) => {
      const result = await runToolContract(refConstantLookup, { query });
      expect(result.structuredContent).toMatchObject({ unit, uncertainty_relative });
      const text = expectAllText(result.content);
      expect(text).toContain(unit);
      expect(text).toContain(uncertainty_relative);
    },
  );

  it.each([
    ['dashes', (size: number) => `Planck${'—'.repeat(size)}constant h!`],
    ['wrong suffix', (size: number) => `electron mass ${'r'.repeat(size)}`],
    ['internal break', (size: number) => `${'x'.repeat(size / 2)}\n${'x'.repeat(size / 2)}`],
    ['final break', (size: number) => `${'x'.repeat(size)}\n`],
    ['underscores', (size: number) => `${'_'.repeat(size)}!`],
    ['combining marks', (size: number) => `e${'\u0301\u0327'.repeat(size / 2)}`],
  ] as const)(
    'normalizes long near misses in linear CPU time (%s)',
    (_, make) => {
      const service = getConstantsService();
      const ctx = createMockContext();
      function micros(size: number) {
        const q = make(size);
        expect(service.lookup(q, ctx, 10, 0)).toBeUndefined();
        const calls = Math.ceil(80000 / size);
        let least = Infinity;
        for (let i = 0; i < 3; i++) {
          const start = process.threadCpuUsage();
          for (let j = 0; j < calls; j++) service.lookup(q, ctx, 10, 0);
          const { user, system } = process.threadCpuUsage(start);
          least = Math.min(least, (user + system) / calls);
        }
        return least;
      }
      const base = micros(5000);
      for (const size of [20000, 80000, 320000])
        expect(micros(size) / base).toBeLessThan((4 * size) / 5000);
    },
    0,
  );

  it.each(['Planck constant\th', 'Planck constant\nh', 'Planck constant\u2003h'])(
    'splits the trailing symbol on whitespace in %s',
    async (query) => {
      const result = await runToolContract(refConstantLookup, { query });
      expect(result.structuredContent).toMatchObject({ symbol: 'h', match_strategy: 'exact_name' });
      expect(expectAllText(result.content)).toContain('exact_name');
    },
  );

  it.each([
    ['Planck constant h', 'h'],
    ['speed of light in vacuum c', 'c'],
    ['electron mass m_e', 'm_e'],
    ['Avogadro constant N_A', 'N_A'],
    ['Newtonian constant of gravitation G', 'G'],
    ['standard gravity g', 'g_n'],
    ['Boltzmann constant k', 'k_B'],
    ['atomic mass constant u', 'm_u'],
    ['Planck’s constant  𝒉', 'h'],
    ['vacuum mag. permeability µ₀', 'μ₀'],
    ['Stefan–Boltzmann constant', 'σ'],
    ['Planck constant ', 'h'],
    ['ħ', 'ℏ'],
    ['µ₀', 'μ₀'],
    ['ε0', 'ε₀'],
    ['μ0', 'μ₀'],
    ['a0', 'a₀'],
    ['kB', 'k_B'],
    ['R_∞', 'R∞'],
    ['ＮＡ', 'N_A'],
    ['NA', 'N_A'],
    ['Ｇ', 'G'],
    ['𝑮', 'G'],
    ['ｇ', 'g_n'],
    ['ℏ ', 'ℏ'],
    ['c ', 'c'],
  ])('normalizes %s and preserves canonical provenance', async (query, symbol) => {
    const result = await runToolContract(refConstantLookup, { query });
    const strategy = query.trim() === symbol ? 'exact_symbol' : 'exact_name';
    expect(result.structuredContent).toMatchObject({ symbol, match_strategy: strategy });
    const text = expectAllText(result.content);
    expect(text).toContain(strategy);
    expect(text).toContain(symbol);
  });

  it.each([
    'Planck constant G',
    'electron mass R',
    'standard gravity G',
    'standard gravity Ｇ',
    'gravitational constant g',
    'ravit',
    '_',
    ' — ',
    ' ',
  ])('declines %s with recovery on both surfaces', async (query) => {
    const result = await runToolContract(refConstantLookup, { query });
    expect(result.structuredContent).toMatchObject({
      error: {
        data: { reason: 'no_match', recovery: { hint: expect.stringContaining('electron mass') } },
      },
    });
    const text = expectAllText(result.content);
    expect(text).toContain('no_match');
    expect(text).toContain('electron mass');
  });

  it.each([
    ['F', 96485.33212331001],
    ['R', 8.31446261815324],
    ['σ', 5.6703744191844294e-8],
    ['R_K', 25812.807459304506],
    ['K_J', 483597848416983.6],
    ['Φ₀', 2.0678338484619295e-15],
    ['V_m', 0.022413969545014137],
    ['b', 0.0028977719551851727],
    ['ℏ', 1.0545718176461565e-34],
  ] as const)('returns the nearest double for %s', async (query, value) => {
    const result = await runToolContract(refConstantLookup, { query });
    expect(result.structuredContent).toMatchObject({ value, exact: true, uncertainty: null });
    expect(result.structuredContent).toMatchObject({ value_truncated: false });
    expect(expectAllText(result.content)).toContain(String(value));
  });

  it.each([
    ['electron g factor', -2.00231930436092, 'dimensionless', 3.6e-13, false],
    ['Boltzmann constant in eV/K', 8.617333262e-5, 'eV K⁻¹', null, true],
    ['Hartree energy', 4.359744722206e-18, 'J', 4.8e-30, false],
    ['muon mass', 1.883531627e-28, 'kg', 4.2e-36, false],
    ['unified atomic mass unit', 1.66053906892e-27, 'kg', 5.2e-37, false],
    ['Loschmidt constant (273.15 K, 100 kPa)', 2.651645804e25, 'm⁻³', null, true],
    ['Loschmidt constant (273.15 K, 101.325 kPa)', 2.686780111e25, 'm⁻³', null, true],
    ['molar volume of ideal gas (273.15 K, 100 kPa)', 0.02271095464, 'm³ mol⁻¹', null, true],
  ] as const)(
    'retains source metadata for %s',
    async (query, value, unit, uncertainty, value_truncated) => {
      const result = await runToolContract(refConstantLookup, { query });
      expect(result.structuredContent).toMatchObject({
        name: query,
        value,
        unit,
        uncertainty,
        value_truncated,
        exact: uncertainty === null,
        match_strategy: 'exact_name',
        symbol: null,
        description: null,
      });
      const text = expectAllText(result.content);
      for (const field of [
        query,
        String(value),
        unit,
        'Symbol:** unavailable',
        'Description:** unavailable',
      ])
        expect(text).toContain(field);
      expect(text).not.toContain('null');
      if (value_truncated) expect(text).toContain('truncated');
      if (uncertainty !== null) expect(text).toContain(String(uncertainty));
    },
  );

  it('pages mass alternatives without shifting the primary', async () => {
    const names = new Set<string>();
    for (let offset = 0; offset <= 120; offset += 10) {
      const result = await runToolContract(refConstantLookup, { query: 'mass', offset });
      expect(result.structuredContent).toMatchObject({
        name: 'electron mass',
        total_matches: 113,
        match_strategy: 'fuzzy',
      });
      const text = expectAllText(result.content);
      expect(text).toContain('113');
      const { related } = refConstantLookup.output.parse(result.structuredContent);
      expect(related).toHaveLength(Math.min(10, Math.max(113 - offset, 0)));
      for (const item of related) {
        expect(item.name).not.toBe('electron mass');
        expect(text).toContain(item.name);
        expect(text).toContain(item.symbol ?? 'symbol unavailable');
        names.add(item.name);
      }
      if (offset < 110) {
        expect(result.structuredContent).toMatchObject({ nextOffset: offset + 10 });
        expect(text).toContain(`Next Offset:** ${offset + 10}`);
      } else {
        expect(result.structuredContent).not.toHaveProperty('nextOffset');
        expect(text).not.toContain('Next Offset');
      }
    }
    expect(names.size).toBe(113);
  });

  it.each([
    ['mass', 'electron mass'],
    ['radius', 'Bohr radius'],
    ['permittivity', 'vacuum electric permittivity'],
    ['electron', 'elementary charge'],
    ['k', 'Boltzmann constant'],
    ['u', 'atomic mass constant'],
  ])('retains the curated primary for %s', async (query, name) => {
    const result = await runToolContract(refConstantLookup, { query });
    expect(result.structuredContent).toMatchObject({ name });
    expect(expectAllText(result.content)).toContain(name);
  });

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
      value_truncated: false,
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
      value_truncated: false,
      unit: 'kg',
      uncertainty: 0.01,
      uncertainty_relative: '8.1e-6',
      description: 'A test constant.',
      codata_id: 'some-constant',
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
    expect(result.value).toBe(0.022413969545014137);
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
      // The full table includes Rydberg conversions and conventional electrical values.
      expect(relatedNames).toEqual(
        query === 'Rydberg constant'
          ? [
              'Rydberg constant times c in Hz',
              'Rydberg constant times hc in eV',
              'Rydberg constant times hc in J',
            ]
          : [`conventional value of ${query}`],
      );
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

  it('covers the complete NIST listing with distinct slugs', () => {
    expect(quantities).toHaveLength(355);
    expect(quantities.filter((q) => q.value_truncated)).toHaveLength(53);
    expect(quantities.filter((q) => q.uncertainty === null)).toHaveLength(81);
    expect(quantities.filter((q) => q.value < 0)).toHaveLength(33);
    expect(quantities.filter((q) => q.unit === 'dimensionless')).toHaveLength(93);
    expect(constants).toHaveLength(355);
    expect(new Set(constants.map((c) => c.codata_id)).size).toBe(355);
    expect(constants.filter((c) => c.symbol !== null)).toHaveLength(32);
  });

  it.each(quantities)(
    'resolves the NIST name $name exactly',
    async ({ name: query, value, unit, uncertainty }) => {
      const result = await runToolContract(refConstantLookup, { query, limit: 1 });
      const displayUnit =
        query === 'Planck constant' ? 'J s' : query === 'von Klitzing constant' ? 'Ω' : unit;
      expect(result.structuredContent).toMatchObject({
        value,
        unit: displayUnit,
        uncertainty,
        match_strategy: 'exact_name',
      });
      expect(expectAllText(result.content)).toContain(String(value));
    },
  );

  it.each([{ limit: 0 }, { offset: -1 }, { limit: 1.5 }])(
    'rejects invalid pagination %j',
    async (params) => {
      const result = await runToolContract(refConstantLookup, { query: 'mass', ...params });
      expect(result.structuredContent).toMatchObject({ error: { code: -32602 } });
      expect(expectAllText(result.content)).toContain(Object.keys(params)[0]!);
    },
  );

  it.each(constants)(
    'resolves $codata_id verbatim and space-separated as exact_name while keeping canonical symbols exact_symbol (#72)',
    async (c) => {
      const slug = c.codata_id;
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
      if (c.symbol === null) return;
      const bySymbol = await runToolContract(refConstantLookup, { query: c.symbol });
      expect(bySymbol.isError).toBeFalsy();
      expect(bySymbol.structuredContent).toMatchObject({
        name: c.name,
        match_strategy: 'exact_symbol',
      });
    },
  );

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
