/**
 * @fileoverview Tests for the ref_unit_convert tool.
 * @module tests/tools/ref-unit-convert.tool.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import convert from 'convert-units';
import { beforeAll, describe, expect, it } from 'vitest';
import { refUnitConvert } from '@/mcp-server/tools/definitions/ref-unit-convert.tool.js';
import { initUnitsService } from '@/services/units/units-service.js';
import { expectAllText, expectText } from '../test-helpers.js';

beforeAll(() => {
  initUnitsService();
});

/** Run the handler and return the thrown error, or fail when it returns. */
function thrownBy(raw: { value: number; from: string; to: string }): unknown {
  const ctx = createMockContext({ errors: refUnitConvert.errors });
  try {
    refUnitConvert.handler(refUnitConvert.input.parse(raw), ctx);
  } catch (err) {
    return err;
  }
  throw new Error(`Expected ${JSON.stringify(raw)} to fail`);
}

const expectedAliases = [
  'mph',
  'mi/h',
  'kph',
  'KiB',
  'MiB',
  'GiB',
  'TiB',
  'kg/m³',
  'g/cm³',
  'g/cc',
  'lb/ft³',
  'lb/in³',
];
const expectedCustom = [
  'atm',
  'mmHg',
  'cal',
  'kcal',
  'BTU',
  'eV',
  'hp',
  'st',
  'gal-imp',
  'nmi',
  'kg/m3',
  'g/cm3',
  'g/mL',
  'g/L',
  'lb/ft3',
  'lb/in3',
];

/** Description measure names → returned measure names. */
const DESCRIBED_MEASURES: Record<string, string> = {
  length: 'length',
  density: 'density',
  area: 'area',
  mass: 'mass',
  volume: 'volume',
  'volume flow rate': 'volumeFlowRate',
  count: 'each',
  temperature: 'temperature',
  time: 'time',
  speed: 'speed',
  pace: 'pace',
  pressure: 'pressure',
  current: 'current',
  voltage: 'voltage',
  energy: 'energy',
  power: 'power',
  'reactive power': 'reactivePower',
  'apparent power': 'apparentPower',
  'reactive energy': 'reactiveEnergy',
  frequency: 'frequency',
  illuminance: 'illuminance',
  'digital storage': 'digital',
  'parts per': 'partsPer',
  angle: 'angle',
};

/** Per-measure unit lists in the tool description: "length (mm, cm, …), …, and angle (…)". */
function describedUnitLists(): Map<string, string[]> {
  const supports = refUnitConvert.description.split('Supports: ')[1]!.split('. Incompatible')[0]!;
  const lists = new Map<string, string[]>();
  for (const [, name, items] of supports.matchAll(/(?:and )?([a-z][a-z ]*) \(([^)]+)\)/g)) {
    // An item is a spelling list ("m/h or mi/h") optionally glossed after " = " or " — ".
    const spellings = items!
      .split(', ')
      .flatMap((item) => item.split(/ = | — /)[0]!.split(' or '))
      .map((s) => s.trim());
    lists.set(name!, spellings);
  }
  return lists;
}

describe('refUnitConvert', () => {
  it.each([
    ['h', 'min', 60, '60.0000', 'time'],
    ['ha', 'ac', 2.4710514233241505, '2.4711', 'area'],
    ['A', 'mA', 1000, '1000.00', 'current'],
    ['l/s', 'gal/min', 15.850323140625001, '15.8503', 'volumeFlowRate'],
  ])(
    'converts %s to %s on both response surfaces',
    async (from, to, expected, rounded, measure) => {
      const result = await runToolContract(refUnitConvert, { value: 1, from, to });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toEqual({
        value: 1,
        from_unit: from,
        to_unit: to,
        result: expected,
        result_precision: rounded,
        measure,
      });
      expect(expectText(result.content)).toBe(
        `**1 ${from}** = **${rounded} ${to}**\nFull precision: ${expected}\nMeasure: ${measure}`,
      );
    },
  );

  it('converts kilometers to miles', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 1, from: 'km', to: 'mi' });
    const result = await refUnitConvert.handler(input, ctx);
    expect(result.value).toBe(1);
    expect(result.from_unit).toBe('km');
    expect(result.to_unit).toBe('mi');
    expect(result.result).toBeCloseTo(0.621371, 4);
    expect(result.measure).toBe('length');
    expect(result.result_precision).toBeTruthy();
  });

  it('converts kilograms to pounds', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 1, from: 'kg', to: 'lb' });
    const result = await refUnitConvert.handler(input, ctx);
    expect(result.result).toBeCloseTo(2.20462, 3);
    expect(result.measure).toBe('mass');
  });

  it('converts Celsius to Fahrenheit (non-linear)', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 0, from: 'C', to: 'F' });
    const result = await refUnitConvert.handler(input, ctx);
    expect(result.result).toBeCloseTo(32, 2);
    expect(result.measure).toBe('temperature');
  });

  it('converts 100 Celsius to Fahrenheit', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 100, from: 'C', to: 'F' });
    const result = await refUnitConvert.handler(input, ctx);
    expect(result.result).toBeCloseTo(212, 2);
  });

  it('converts liters to gallons', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 1, from: 'l', to: 'gal' });
    const result = await refUnitConvert.handler(input, ctx);
    expect(result.result).toBeCloseTo(0.264172, 4);
    expect(result.measure).toBe('volume');
  });

  it('converts watts to kilowatts', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 1000, from: 'W', to: 'kW' });
    const result = await refUnitConvert.handler(input, ctx);
    expect(result.result).toBeCloseTo(1, 4);
    expect(result.measure).toBe('power');
  });

  it('throws for unrecognized from unit', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 1, from: 'xyzzy_unit', to: 'km' });
    expect(() => refUnitConvert.handler(input, ctx)).toThrow(/Unrecognized unit/);
  });

  it('throws for unrecognized to unit', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 1, from: 'km', to: 'xyzzy_unit' });
    expect(() => refUnitConvert.handler(input, ctx)).toThrow(/Unrecognized unit/);
  });

  it('throws for mismatched measures', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 1, from: 'km', to: 'kg' });
    expect(() => refUnitConvert.handler(input, ctx)).toThrow(/Cannot convert/);
  });

  it('throws for temperature below absolute zero', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: -600, from: 'F', to: 'K' });
    expect(() => refUnitConvert.handler(input, ctx)).toThrow(/absolute zero/i);
  });

  it('accepts -273.15 C (absolute zero, exact boundary)', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: -273.15, from: 'C', to: 'K' });
    const result = await refUnitConvert.handler(input, ctx);
    expect(result.result).toBeCloseTo(0, 1);
  });

  it('accepts -459.67 F (absolute zero in Fahrenheit, should not be rejected)', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: -459.67, from: 'F', to: 'C' });
    const result = await refUnitConvert.handler(input, ctx);
    expect(result.result).toBeCloseTo(-273.15, 1);
  });

  it('below_absolute_zero error message states the input kelvin equivalent clearly', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: -300, from: 'C', to: 'F' });
    expect(() => refUnitConvert.handler(input, ctx)).toThrow(
      /converts to.*K.*below absolute zero/i,
    );
  });

  it('formats output with value, units, result, and measure', () => {
    const output = {
      value: 1,
      from_unit: 'km',
      to_unit: 'mi',
      result: 0.621371192237334,
      result_precision: '0.6214',
      measure: 'length',
    };
    const blocks = refUnitConvert.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('1 km');
    expect(text).toContain('mi');
    expect(text).toContain('0.6214');
    expect(text).toContain('0.621371192237334');
    expect(text).toContain('length');
  });

  it('converts the library spelling m/h as mile per hour (unchanged by the aliases)', async () => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const input = refUnitConvert.input.parse({ value: 60, from: 'm/h', to: 'km/h' });
    const result = await refUnitConvert.handler(input, ctx);
    expect(result).toEqual({
      value: 60,
      from_unit: 'm/h',
      to_unit: 'km/h',
      result: 96.56064,
      result_precision: '96.5606',
      measure: 'speed',
    });
  });

  it('accepts mph and echoes it on both surfaces (#40)', async () => {
    const result = await runToolContract(refUnitConvert, { value: 60, from: 'mph', to: 'km/h' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      value: 60,
      from_unit: 'mph',
      to_unit: 'km/h',
      result: 96.56064,
      result_precision: '96.5606',
      measure: 'speed',
    });
    expect(expectText(result.content)).toContain('**60 mph** = **96.5606 km/h**');
  });

  it.each([
    ['km/h', 'kph', 60],
    ['mph', 'kph', 96.56064],
    ['mi/h', 'm/h', 60],
    ['kph', 'mi/h', 37.28227153424004],
  ])('converts 60 %s to %s with the caller spelling echoed (#40)', async (from, to, expected) => {
    const ctx = createMockContext({ errors: refUnitConvert.errors });
    const result = await refUnitConvert.handler(
      refUnitConvert.input.parse({ value: 60, from, to }),
      ctx,
    );
    expect(result).toMatchObject({ from_unit: from, to_unit: to, measure: 'speed' });
    expect(result.result).toBeCloseTo(expected, 9);
  });

  it('names the caller spelling in incompatible_units for an alias (#40)', () => {
    expect(thrownBy({ value: 60, from: 'mph', to: 'kg' })).toMatchObject({
      code: JsonRpcErrorCode.ValidationError,
      data: { reason: 'incompatible_units' },
      message: expect.stringContaining('Cannot convert "mph" (speed) to "kg" (mass)'),
    });
  });

  it.each(['MPH', 'Mph', 'KPH', 'kmh', 'constructor', '__proto__', 'toString'])(
    'rejects %j as unknown_unit',
    (unit) => {
      expect(thrownBy({ value: 1, from: unit, to: 'km/h' })).toMatchObject({
        data: { reason: 'unknown_unit' },
        message: expect.stringContaining(`Unrecognized unit "${unit}"`),
      });
    },
  );

  it('aliases only spellings absent from every convert-units measure', () => {
    const libraryUnits = convert().possibilities();
    for (const alias of ['mph', 'mi/h', 'kph']) expect(libraryUnits).not.toContain(alias);
  });

  it('converts every unit spelling the definition advertises', async () => {
    const lists = describedUnitLists();
    expect([...lists.keys()].sort()).toEqual(Object.keys(DESCRIBED_MEASURES).sort());
    expect(Object.values(DESCRIBED_MEASURES).sort()).toEqual(
      [...convert().measures(), 'density'].sort(),
    );
    const fieldExamples = [refUnitConvert.input.shape.from, refUnitConvert.input.shape.to].flatMap(
      (field) => [...(field.description ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]!),
    );
    const recovery = refUnitConvert.errors!.find((e) => e.reason === 'unknown_unit')!.recovery;
    const recoveryList = recovery.split(': ')[1]!.split('. ')[0]!.split(', ');
    const advertised = new Set([...[...lists.values()].flat(), ...fieldExamples, ...recoveryList]);
    expect([...advertised]).toEqual(expect.arrayContaining(['mph', 'kph', 'm/h', 'mi/h']));
    for (const [name, spellings] of lists) {
      for (const unit of spellings) {
        const ctx = createMockContext({ errors: refUnitConvert.errors });
        const result = await refUnitConvert.handler(
          refUnitConvert.input.parse({ value: 1, from: unit, to: unit }),
          ctx,
        );
        expect(result.measure, `${unit} listed under ${name}`).toBe(DESCRIBED_MEASURES[name]);
      }
    }
    for (const unit of advertised) {
      const ctx = createMockContext({ errors: refUnitConvert.errors });
      const input = refUnitConvert.input.parse({ value: 1, from: unit, to: unit });
      expect(await refUnitConvert.handler(input, ctx), unit).toMatchObject({ result: 1 });
    }
  });

  it('unknown_unit carries a short message and a recovery naming one spelling per described measure', async () => {
    const result = await runToolContract(refUnitConvert, {
      value: 1,
      from: 'xyzzy_unit',
      to: 'km',
    });
    expect(result.isError).toBe(true);
    const error = (
      result.structuredContent as {
        error: { message: string; data: { reason: string; recovery: { hint: string } } };
      }
    ).error;
    expect(error.message).toBe('Unrecognized unit "xyzzy_unit".');
    expect(error.data.reason).toBe('unknown_unit');
    const { hint } = error.data.recovery;
    expect(hint).toContain('use "C" not "°C"');
    expect(expectText(result.content)).toContain(`Recovery: ${hint}`);
    const measures = new Set<string>();
    for (const unit of hint.split(': ')[1]!.split('. ')[0]!.split(', ')) {
      const ctx = createMockContext({ errors: refUnitConvert.errors });
      const converted = await refUnitConvert.handler(
        refUnitConvert.input.parse({ value: 1, from: unit, to: unit }),
        ctx,
      );
      measures.add(converted.measure);
    }
    expect([...measures].sort()).toEqual(Object.values(DESCRIBED_MEASURES).sort());
  });

  it.each(['from', 'to'] as const)(
    'escapes an unrecognized %s spelling in both messages',
    async (key) => {
      const result = await runToolContract(refUnitConvert, {
        value: 1,
        from: 'km',
        to: 'mi',
        [key]: 'm\u202Eö',
      });
      const message = 'Unrecognized unit "m\\u{202E}ö".';
      expect(result.structuredContent).toMatchObject({
        error: { message, data: { reason: 'unknown_unit' } },
      });
      expect(expectText(result.content)).toContain(message);
    },
  );

  describe('results at the edge of the double range', () => {
    it('declares result_out_of_range as a notice-level ValidationError', () => {
      expect(refUnitConvert.errors!.find((e) => e.reason === 'result_out_of_range')).toMatchObject({
        code: JsonRpcErrorCode.ValidationError,
        severity: 'notice',
      });
    });

    it.each([
      // Linear, one system: the next km value past the last whose metre count fits.
      [1.797693134862316e305, 'km', 'm', 'Converting 1.797693134862316e+305 km to m'],
      [-1.797693134862316e305, 'km', 'm', 'Converting -1.797693134862316e+305 km to m'],
      // Temperature transform: the next C value past the last whose F reading fits.
      [9.987184082568422e307, 'C', 'F', 'Converting 9.987184082568422e+307 C to F'],
      // Alias spellings across systems (mile per hour → km/h ratio), echoed as sent.
      [1.1170347264862676e308, 'mph', 'kph', 'Converting 1.1170347264862676e+308 mph to kph'],
      [-1.1170347264862676e308, 'mph', 'kph', 'Converting -1.1170347264862676e+308 mph to kph'],
    ])(
      'fails %d %s to %s as result_out_of_range on both surfaces',
      async (value, from, to, lead) => {
        const result = await runToolContract(refUnitConvert, { value, from, to });
        expect(result.isError).toBe(true);
        const { error } = result.structuredContent as {
          error: {
            code: number;
            message: string;
            data: { reason: string; recovery: { hint: string } };
          };
        };
        const message = `${lead} gives a result outside the range a number can hold.`;
        expect(error.code).toBe(JsonRpcErrorCode.ValidationError);
        expect(error.message).toBe(message);
        expect(error.data.reason).toBe('result_out_of_range');
        expect(error.data.recovery.hint).toContain('smaller magnitude');
        expect(error.data.recovery.hint).toContain('larger unit');
        const text = expectText(result.content);
        expect(text).toContain(`Error: ${message}`);
        expect(text).toContain(`Recovery: ${error.data.recovery.hint}`);
        expect(text).toContain('(reason result_out_of_range');
      },
    );

    it.each([
      [1.7976931348623156e305, 'km', 'm', 1.7976931348623155e308],
      [-1.7976931348623156e305, 'km', 'm', -1.7976931348623155e308],
      [9.98718408256842e307, 'C', 'F', 1.7976931348623155e308],
      [1.1170347264862674e308, 'mph', 'kph', Number.MAX_VALUE],
    ])(
      'still converts %d %s to %s, the largest finite result on its path',
      async (value, from, to, expected) => {
        const result = await runToolContract(refUnitConvert, { value, from, to });
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toMatchObject({
          value,
          from_unit: from,
          to_unit: to,
          result: expected,
        });
      },
    );

    it.each([
      [1e308, 6.213712121212122e307, '6.213712121212122e+307'],
      [-1e308, -6.213712121212122e307, '-6.213712121212122e+307'],
    ])(
      'converts %d km to mi, whose result fits though km → m does not',
      async (value, expected, printed) => {
        const result = await runToolContract(refUnitConvert, { value, from: 'km', to: 'mi' });
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toEqual({
          value,
          from_unit: 'km',
          to_unit: 'mi',
          result: expected,
          result_precision: printed,
          measure: 'length',
        });
        expect(expectText(result.content)).toContain(`Full precision: ${printed}`);
      },
    );

    it('reports a hugely negative temperature as below_absolute_zero, never out of range', () => {
      expect(thrownBy({ value: -1e308, from: 'C', to: 'F' })).toMatchObject({
        data: { reason: 'below_absolute_zero' },
      });
    });
  });

  describe('library conventions characterization', () => {
    it.each([
      [500, 'GB', 'TB', 0.48828125, 'digital'],
      [1, 'KB', 'B', 1024, 'digital'],
      [1, 'month', 'd', 30.4375, 'time'],
      [1, 'year', 'd', 365.25, 'time'],
      [1, 'mu', 's', 1e-6, 'time'],
      [1, 'gal', 'l', 3.7854117954011186, 'volume'],
    ])('preserves convert-units %d %s → %s (%d)', async (value, from, to, expected, measure) => {
      const result = await runToolContract(refUnitConvert, { value, from, to });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        value,
        from_unit: from,
        to_unit: to,
        measure,
      });
      expect((result.structuredContent as { result: number }).result).toBeCloseTo(expected, 10);
      expect(result.structuredContent).not.toHaveProperty('notice');
    });

    it.each(['cup', 'bar', 'torr', 'week', 'month', 'year', 'knot', 'glas', 'kanna'])(
      'keeps exact library abbreviation %s without emitting a notice',
      async (unit) => {
        const result = await runToolContract(refUnitConvert, { value: 2, from: unit, to: unit });
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toMatchObject({
          value: 2,
          from_unit: unit,
          to_unit: unit,
          result: 2,
        });
        expect(result.structuredContent).not.toHaveProperty('notice');
      },
    );
  });

  describe('IEC aliases and full unit description (#68)', () => {
    it.each([
      ['KiB', 'B', 1, 1024, '1024.00'],
      ['MiB', 'KiB', 1, 1024, '1024.00'],
      ['GiB', 'MiB', 1, 1024, '1024.00'],
      ['TiB', 'GiB', 1, 1024, '1024.00'],
      ['GiB', 'GB', 5, 5, '5.0000'],
    ])(
      'converts %s → %s identically to binary KB–TB with caller spelling echoed and no notice',
      async (from, to, value, expected, rounded) => {
        const result = await runToolContract(refUnitConvert, { value, from, to });
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toEqual({
          value,
          from_unit: from,
          to_unit: to,
          result: expected,
          result_precision: rounded,
          measure: 'digital',
        });
        expect(expectText(result.content)).toBe(
          `**${value} ${from}** = **${rounded} ${to}**\nFull precision: ${expected}\nMeasure: digital`,
        );
      },
    );

    it.each(['kib', 'KIB', 'mib', 'gib', 'tib'])(
      'rejects %j as case-sensitive unknown_unit',
      (unit) => {
        expect(thrownBy({ value: 1, from: unit, to: 'B' })).toMatchObject({
          data: { reason: 'unknown_unit' },
        });
      },
    );

    it('lists every convert-units unit, alias, and custom unit in description without nested parens', () => {
      const supports = refUnitConvert.description
        .split('Supports: ')[1]!
        .split('. Incompatible')[0]!;
      // Verify no nested parentheses inside any measure group
      let depth = 0;
      for (const ch of supports) {
        if (ch === '(') depth++;
        else if (ch === ')') depth--;
        expect(depth, 'nested or unbalanced parens in Supports clause').toBeGreaterThanOrEqual(0);
        expect(depth, 'nested parens in Supports clause').toBeLessThanOrEqual(1);
      }
      expect(depth).toBe(0);

      const lists = describedUnitLists();
      const described = new Set([...lists.values()].flat());
      for (const unit of [...convert().possibilities(), ...expectedAliases, ...expectedCustom]) {
        expect(described.has(unit), `missing from tool description: ${unit}`).toBe(true);
      }

      expect(refUnitConvert.description).toContain('1 KB = 1024 B');
      expect(refUnitConvert.description).toContain('US customary');
      expect(refUnitConvert.description).toContain('30.4375 d');
      expect(refUnitConvert.description).toContain('365.25 d');
      expect(refUnitConvert.description).toContain('mu = microsecond');
    });
  });

  describe('custom units and their library counterparts', () => {
    it.each([
      [12, 'nmi', 'km', 22.224, 'length'],
      [1.852, 'km', 'nmi', 1, 'length'],
      [1, 'nmi', 'mi', 1.150779484848485, 'length'],
      [1, 'nmi', 'm', 1852, 'length'],
      [7.287, 'g/cm³', 'kg/m³', 7287, 'density'],
      [1000, 'kg/m3', 'g/cm3', 1, 'density'],
      [1, 'g/cc', 'g/L', 1000, 'density'],
      [1000, 'g/L', 'g/mL', 1, 'density'],
      [1, 'g/mL', 'kg/m3', 1000, 'density'],
      [1, 'g/cm3', 'lb/ft3', 62.42796057614462, 'density'],
      [1, 'lb/ft³', 'kg/m3', 16.018463373960138, 'density'],
      [1, 'g/cm3', 'lb/in3', 0.03612729200008369, 'density'],
      [1, 'lb/in³', 'kg/m3', 27679.904710203125, 'density'],
      [1e308, 'g/cc', 'g/mL', 1e308, 'density'],
      [12, 'mi', 'km', 19.312127382011923, 'length'],
      [1852, 'm', 'mi', 1.150779484848485, 'length'],
      [1, 'knot', 'km/h', 1.851999278976, 'speed'],
      [1, 'm/h', 'km/h', 1.609344, 'speed'],
      [1, 'atm', 'torr', 760, 'pressure'],
      [1, 'atm', 'Pa', 101325, 'pressure'],
      [101325, 'Pa', 'atm', 1, 'pressure'],
      [1, 'mmHg', 'Pa', 133.322387415, 'pressure'],
      [1, 'mmHg', 'torr', 1.0000001424663214, 'pressure'],
      [1, 'cal', 'J', 4.184, 'energy'],
      [1, 'kcal', 'cal', 1000, 'energy'],
      [1, 'kcal', 'J', 4184, 'energy'],
      [1, 'BTU', 'J', 1055.05585262, 'energy'],
      [1055.05585262, 'J', 'BTU', 1, 'energy'],
      [1, 'eV', 'J', 1.602176634e-19, 'energy'],
      [1.602176634e-19, 'J', 'eV', 1, 'energy'],
      [1, 'hp', 'W', 745.6998715822702, 'power'],
      [745.6998715822702, 'W', 'hp', 1, 'power'],
      [1, 'st', 'lb', 14, 'mass'],
      [1, 'st', 'kg', 6.350288, 'mass'],
      [1, 'gal-imp', 'l', 4.54609, 'volume'],
      [4.54609, 'l', 'gal-imp', 1, 'volume'],
      [1, 'gal-imp', 'gal', 1.2009499218877657, 'volume'],
    ])(
      'converts %d %s → %s accurately on both surfaces with no notice',
      async (value, from, to, expected, measure) => {
        const result = await runToolContract(refUnitConvert, { value, from, to });
        expect(result.isError).toBeFalsy();
        const sc = result.structuredContent as {
          value: number;
          from_unit: string;
          to_unit: string;
          result: number;
          result_precision: string;
          measure: string;
        };
        expect(sc).toMatchObject({ value, from_unit: from, to_unit: to, measure });
        expect(sc).not.toHaveProperty('notice');
        expect(sc.result).toBeCloseTo(expected, 9);
        const text = expectText(result.content);
        expect(text).toContain(`**${value} ${from}** = **${sc.result_precision} ${to}**`);
        expect(text).toContain(`Measure: ${measure}`);
      },
    );

    it.each([
      ['atm', 'kg', 'pressure', 'mass'],
      ['st', 'l', 'mass', 'volume'],
      ['hp', 'J', 'power', 'energy'],
      ['gal-imp', 'm', 'volume', 'length'],
    ])(
      'fails cross-measure %s → %s with incompatible_units naming both measures',
      (from, to, fromMeasure, toMeasure) => {
        expect(thrownBy({ value: 1, from, to })).toMatchObject({
          code: JsonRpcErrorCode.ValidationError,
          data: { reason: 'incompatible_units' },
          message: expect.stringContaining(
            `Cannot convert "${from}" (${fromMeasure}) to "${to}" (${toMeasure})`,
          ),
        });
      },
    );

    it.each([
      [1e308, 'atm', 'atm', 1e308],
      [1e-310, 'eV', 'eV', 1e-310],
      [1e308, 'atm', 'bar', 1.01325e308],
      [-1e308, 'atm', 'bar', -1.01325e308],
      [1e308, 'bar', 'atm', 9.869232667160129e307],
      [1e308, 'cal', 'kcal', 1e305],
    ])('preserves extreme finite conversion %d %s → %s', async (value, from, to, expected) => {
      const result = await runToolContract(refUnitConvert, { value, from, to });
      expect(result.isError).toBeFalsy();
      expect((result.structuredContent as { result: number }).result).toBe(expected);
    });

    it.each([
      [1e308, 'J', 'eV'],
      [1e308, 'kcal', 'cal'],
      [-1e308, 'kcal', 'cal'],
    ])('fails %d %s → %s with result_out_of_range', (value, from, to) => {
      expect(thrownBy({ value, from, to })).toMatchObject({
        code: JsonRpcErrorCode.ValidationError,
        data: { reason: 'result_out_of_range' },
      });
    });

    it('still rejects below-absolute-zero identity temperature (-500 F → F)', () => {
      expect(thrownBy({ value: -500, from: 'F', to: 'F' })).toMatchObject({
        data: { reason: 'below_absolute_zero' },
      });
    });

    it('has zero symbol collisions with convert-units or UNIT_ALIASES', () => {
      const libraryUnits = convert().possibilities();
      for (const unit of expectedCustom) {
        expect(libraryUnits).not.toContain(unit);
        expect(expectedAliases).not.toContain(unit);
      }
      for (const alias of expectedAliases) {
        expect(libraryUnits).not.toContain(alias);
      }
    });

    it.each(['ATM', 'mmhg', 'CAL', 'btu', 'ev', 'HP', 'ST', 'GAL-IMP'])(
      'rejects wrong-case custom abbreviation %j as unknown_unit',
      (unit) => {
        expect(thrownBy({ value: 1, from: unit, to: 'Pa' })).toMatchObject({
          data: { reason: 'unknown_unit' },
        });
      },
    );

    it.each([
      ['g/cc', 'kg', 1, 'incompatible_units', 'same physical quantity'],
      ['nmi', 'kg', 1, 'incompatible_units', 'same physical quantity'],
      ['lb/in³', 'kg/m3', 1e308, 'result_out_of_range', 'smaller magnitude'],
      ['nmi', 'm', 1e308, 'result_out_of_range', 'smaller magnitude'],
      ['g/ml', 'g/L', 1, 'unknown_unit', 'kg/m3'],
    ])(
      'reports %s → %s errors and recovery on both surfaces',
      async (from, to, value, reason, hint) => {
        const result = await runToolContract(refUnitConvert, { value, from, to });
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toMatchObject({
          error: { data: { reason, recovery: { hint: expect.stringContaining(hint) } } },
        });
        const text = expectAllText(result.content);
        expect(text).toContain(reason);
        expect(text).toContain(hint);
      },
    );

    it.each(['NMI', 'NM', 'nm', 'Nm', 'M', 'g/l', 'kg/M³', 'cm³', 'm³', ''])(
      'rejects unsupported spelling %j',
      (to) => {
        expect(thrownBy({ value: 1, from: 'kg/m3', to })).toMatchObject({
          data: { reason: 'unknown_unit' },
          message: expect.stringContaining(`"${to}"`),
        });
      },
    );

    it('documents custom unit variant glosses in description', () => {
      expect(refUnitConvert.description).toContain('thermochemical');
      expect(refUnitConvert.description).toContain('IT BTU');
      expect(refUnitConvert.description).toContain('mechanical horsepower');
      expect(refUnitConvert.description).toContain('conventional 0 °C');
    });
  });

  describe('full unit name resolution (#59)', () => {
    it('resolves fahrenheit → celsius, echoes caller spellings, and emits one combined notice on both surfaces', async () => {
      const result = await runToolContract(refUnitConvert, {
        value: 72,
        from: 'fahrenheit',
        to: 'celsius',
      });
      expect(result.isError).toBeFalsy();
      const sc = result.structuredContent as {
        value: number;
        from_unit: string;
        to_unit: string;
        result: number;
        result_precision: string;
        measure: string;
        notice?: string;
      };
      expect(sc.value).toBe(72);
      expect(sc.from_unit).toBe('fahrenheit');
      expect(sc.to_unit).toBe('celsius');
      expect(sc.measure).toBe('temperature');
      expect(sc.result).toBeCloseTo(22.22222222222222, 10);
      expect(sc.notice).toContain("'fahrenheit' → F");
      expect(sc.notice).toContain("'celsius' → C");
      const text = expectAllText(result.content);
      expect(text).toContain('**72 fahrenheit** = **22.2222 celsius**');
      expect(text).toContain(`> ${sc.notice}`);
    });

    it('emits notice naming only the full-name side when one side is an abbreviation', async () => {
      const result = await runToolContract(refUnitConvert, {
        value: 1,
        from: 'kilometers',
        to: 'mi',
      });
      expect(result.isError).toBeFalsy();
      const sc = result.structuredContent as {
        notice?: string;
        from_unit: string;
        to_unit: string;
      };
      expect(sc.from_unit).toBe('kilometers');
      expect(sc.to_unit).toBe('mi');
      expect(sc.notice).toContain("'kilometers' → km");
      expect(sc.notice).not.toContain('→ mi');
      expect(expectAllText(result.content)).toContain(`> ${sc.notice}`);
    });

    it('deduplicates notice entry when both sides pass the identical full name', async () => {
      const result = await runToolContract(refUnitConvert, {
        value: 100,
        from: 'fahrenheit',
        to: 'fahrenheit',
      });
      expect(result.isError).toBeFalsy();
      const sc = result.structuredContent as { result: number; notice?: string };
      expect(sc.result).toBe(100);
      expect(sc.notice?.match(/'fahrenheit' → F/g)).toHaveLength(1);
    });

    it.each([
      ['liters', 'l', 'volume', 1],
      ['litres', 'l', 'volume', 1],
      ['milliliters', 'ml', 'volume', 1],
      ['gallons', 'gal', 'volume', 1],
      ['square meters', 'm2', 'area', 1],
      ['square metres', 'm2', 'area', 1],
      ['Kilometers', 'km', 'length', 1],
      ['kilometers per hour', 'km/h', 'speed', 1],
      ['degrees Celsius', 'C', 'temperature', 1],
      ['degree Kelvin', 'K', 'temperature', 1],
      ['Rankine', 'R', 'temperature', 1],
      ['tonnes', 'mt', 'mass', 1],
      ['tonne', 'mt', 'mass', 1],
      ['tons', 't', 'mass', 1],
      ['ton', 't', 'mass', 1],
      ['knots', 'knot', 'speed', 1],
      ['degree per second', 'deg/s', 'frequency', 1],
      ['atmospheres', 'atm', 'pressure', 1],
      ['millimeters of mercury', 'mmHg', 'pressure', 1],
      ['millimetres of mercury', 'mmHg', 'pressure', 1],
      ['calories', 'cal', 'energy', 1],
      ['kilocalories', 'kcal', 'energy', 1],
      ['British thermal units', 'BTU', 'energy', 1],
      ['electronvolts', 'eV', 'energy', 1],
      ['horsepower', 'hp', 'power', 1],
      ['stones', 'st', 'mass', 1],
      ['imperial gallons', 'gal-imp', 'volume', 1],
      ['Nautical Mile', 'nmi', 'length', 1],
      ['NAUTICAL MILES', 'nmi', 'length', 1],
      ['grams per cubic centimetre', 'g/cm3', 'density', 1],
      ['kilogram per cubic meter', 'kg/m3', 'density', 1],
      ['gram per millilitre', 'g/mL', 'density', 1],
      ['grams per liter', 'g/L', 'density', 1],
      ['pounds per cubic inch', 'lb/in3', 'density', 1],
      ['pound per cubic foot', 'lb/ft3', 'density', 1],
    ])(
      'resolves full name %j → %s (%s) with a notice',
      async (fullName, canonical, measure, expected) => {
        const result = await runToolContract(refUnitConvert, {
          value: 1,
          from: fullName,
          to: canonical,
        });
        expect(result.isError).toBeFalsy();
        const sc = result.structuredContent as {
          from_unit: string;
          to_unit: string;
          result: number;
          measure: string;
          notice?: string;
        };
        expect(sc).toMatchObject({
          from_unit: fullName,
          to_unit: canonical,
          result: expected,
          measure,
        });
        expect(sc.notice).toContain(`'${fullName}' → ${canonical}`);
        expect(expectAllText(result.content)).toContain(`> ${sc.notice}`);
      },
    );

    it.each([
      'centimeter',
      'centimeters',
      'centimetre',
      'centimetres',
      'matsked',
      'matskedar',
      'per second',
    ])('rejects ambiguous or unstripped name %j as unknown_unit', (unit) => {
      expect(thrownBy({ value: 1, from: unit, to: 'm' })).toMatchObject({
        code: JsonRpcErrorCode.ValidationError,
        data: { reason: 'unknown_unit' },
      });
    });

    it('rejects incompatible full-name measures and below-absolute-zero full-name temperatures', () => {
      expect(thrownBy({ value: 1, from: 'kilometers', to: 'kilograms' })).toMatchObject({
        data: { reason: 'incompatible_units' },
        message: expect.stringContaining(
          'Cannot convert "kilometers" (length) to "kilograms" (mass)',
        ),
      });
      expect(thrownBy({ value: -500, from: 'fahrenheit', to: 'celsius' })).toMatchObject({
        data: { reason: 'below_absolute_zero' },
      });
    });

    it('keeps inputSchema keys unchanged', () => {
      expect(Object.keys(refUnitConvert.input.shape)).toEqual(['value', 'from', 'to']);
    });
  });

  describe('inputAliases (#58)', () => {
    const canonicalInput = { value: 100, from: 'km', to: 'mi' };
    const callRaw = (args: Record<string, unknown>) =>
      runToolContract(
        refUnitConvert,
        args as Parameters<typeof runToolContract<typeof refUnitConvert>>[1],
      );

    it.each([
      ['from_unit', { value: 100, from_unit: 'km', to: 'mi' }],
      ['to_unit', { value: 100, from: 'km', to_unit: 'mi' }],
      ['from_unit + to_unit', { value: 100, from_unit: 'km', to_unit: 'mi' }],
    ])('resolves %s identically to canonical keys via runToolContract', async (_label, aliased) => {
      const canonical = await runToolContract(refUnitConvert, canonicalInput);
      const result = await callRaw(aliased);
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toEqual(canonical.structuredContent);
      expect(expectAllText(result.content)).toBe(expectAllText(canonical.content));
    });

    it.each([
      ['from + from_unit', { value: 100, from: 'km', from_unit: 'km', to: 'mi' }],
      ['to + to_unit', { value: 100, from: 'km', to: 'mi', to_unit: 'mi' }],
    ])('rejects alias + canonical collision (%s)', async (_label, colliding) => {
      const result = await callRaw(colliding);
      expect(result.isError).toBe(true);
      expect(expectAllText(result.content)).toContain('is an alias of');
    });

    it('keeps advertised inputSchema keys unchanged', () => {
      expect(Object.keys(refUnitConvert.input.shape)).toEqual(['value', 'from', 'to']);
    });
  });
});
