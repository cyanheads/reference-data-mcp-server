/**
 * @fileoverview Tool for converting a numeric value between compatible units of measure.
 * @module mcp-server/tools/definitions/ref-unit-convert
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { escapeCallerText } from '@/services/unicode/display-escape.js';
import { unitCatalog } from '@/services/units/unit-catalog.js';
import { getUnitsService } from '@/services/units/units-service.js';

const measureLabels = new Map([
  ['volumeFlowRate', 'volume flow rate'],
  ['each', 'count'],
  ['reactivePower', 'reactive power'],
  ['apparentPower', 'apparent power'],
  ['reactiveEnergy', 'reactive energy'],
  ['digital', 'digital storage'],
  ['partsPer', 'parts per'],
]);

const conventions = new Map([
  ['nmi', 'international nautical mile / 1852 m'],
  ['nanometer', 'name only'],
  ['ly', 'Julian light-year'],
  ['mt', 'metric tonne / 1000 kg'],
  ['st', 'avoirdupois stone / 14 lb'],
  ['t', 'US short ton / 907.18474 kg'],
  ['long-ton', '2240 lb'],
  ['lb', 'avoirdupois pound'],
  ['gr', 'grain'],
  ['ozt', 'troy ounce'],
  ['ct', 'metric carat / 0.2 g'],
  ['gal-imp', 'imperial gallon / 4.54609 l'],
  ['gal', 'US customary gallon / 3.785411784 l'],
  ['krm', 'Swedish 1 ml'],
  ['tsk', 'Swedish 5 ml'],
  ['msk', 'Swedish 15 ml'],
  ['kkp', 'Swedish 150 ml'],
  ['glas', 'Swedish 200 ml'],
  ['kanna', 'Swedish 2.617 l'],
  ['month', 'Julian 30.4375 d'],
  ['year', 'Julian 365.25 d'],
  ['m/h', 'mile per hour'],
  ['atm', 'standard atmosphere / 101325 Pa'],
  ['mmHg', 'conventional 0 °C millimeter of mercury / 133.322387415 Pa'],
  ['inHg', '25.4 mmHg'],
  ['cal', 'thermochemical calorie / 4.184 J'],
  ['kcal', 'thermochemical kilocalorie / 4184 J'],
  ['BTU', 'IT BTU / 1055.05585262 J'],
  ['therm', 'US therm / 105480400 J'],
  ['eV', 'electronvolt / 1.602176634e-19 J'],
  ['hp', 'mechanical horsepower / 745.69987158227022 W'],
  ['g_n', 'standard gravity / 9.80665 m/s²'],
  ['TB', 'binary powers of 1024; 1 KB = 1024 B'],
]);

function supportedUnits(): string {
  const groups = new Map<string, string[]>();
  for (const { abbr, measure } of unitCatalog.units) {
    const list = groups.get(measure) ?? [];
    const convention = conventions.get(abbr);
    const forms = unitCatalog.forms(abbr).join(' or ');
    list.push(convention ? `${forms} = ${convention}` : forms);
    groups.set(measure, list);
  }
  return [...groups]
    .map(([measure, list]) => `${measureLabels.get(measure) ?? measure} (${list.join(', ')})`)
    .join(', ');
}

export const refUnitConvert = tool('ref_unit_convert', {
  title: 'Unit Conversion',
  description: `Convert a numeric value between compatible units of measure. Supports: ${supportedUnits()}. Incompatible units (including torque and energy) return an error identifying the quantity mismatch. US customary liquid volumes and flow rates apply except where marked. Time uses mu = microsecond. Accepts case-insensitive full names (singular or plural, -er/-re variants, e.g., "fahrenheit", "microlitres", "square centimeters", "tonnes"), resolving them with a notice. Symbols and aliases are case-sensitive and emit no notice. Powers may be typed m², m2 or m^2. Use nanometer by name. Distinguish kn (knot) from kN (kilonewton).`,
  annotations: { readOnlyHint: true, openWorldHint: false },

  input: z.object({
    value: z.number().describe('Numeric quantity to convert.'),
    from: z
      .string()
      .describe(
        'Source unit abbreviation, alias, or full name (e.g., "km", "C", "mph", "kWh", "kg", "fahrenheit", "liters").',
      ),
    to: z
      .string()
      .describe(
        'Target unit abbreviation, alias, or full name (e.g., "mi", "F", "m/s", "kJ", "lb", "celsius", "gallons").',
      ),
  }),

  inputAliases: {
    from_unit: 'from',
    to_unit: 'to',
  },

  output: z.object({
    value: z.number().describe('Input value as provided.'),
    from_unit: z.string().describe('Source unit as provided.'),
    to_unit: z.string().describe('Target unit as provided.'),
    result: z.number().describe('Converted value (full precision float).'),
    result_precision: z.string().describe('Human-readable rounded form of the result.'),
    measure: z
      .string()
      .describe('Physical quantity being measured (e.g., "length", "mass", "temperature").'),
  }),

  // Agent-facing context: signals when one or both units were resolved from full names
  // rather than exact abbreviations or aliases.
  enrichment: {
    notice: z
      .string()
      .optional()
      .describe(
        'Present only when one or both units were resolved from full unit names rather than exact abbreviations or aliases. Names each resolved unit and its canonical abbreviation.',
      ),
  },

  enrichmentTrailer: {
    notice: {
      render: (notice) => (notice === undefined ? '' : `> ${escapeMarkdownInline(notice)}`),
    },
  },

  errors: [
    {
      reason: 'incompatible_units',
      severity: 'notice',
      code: JsonRpcErrorCode.ValidationError,
      when: 'The source and target units measure different physical quantities.',
      recovery:
        'Ensure both from and to units measure the same physical quantity (e.g., both length, both mass, both temperature).',
    },
    {
      reason: 'unknown_unit',
      severity: 'notice',
      code: JsonRpcErrorCode.ValidationError,
      when: 'One or both units are not recognized abbreviations, aliases, or unambiguous full unit names.',
      recovery:
        'Use case-sensitive unit symbols or full names: km, m2, kg, kg/m3, L, L/s, ea, °C, s, mph, min/km, Pa, A, V, kWh, W, VAR, VA, VARh, Hz, lx, GB, ppm, deg, N, N.m, m/s². Spell out nanometer or nautical mile to avoid ambiguity.',
    },
    {
      reason: 'below_absolute_zero',
      severity: 'notice',
      code: JsonRpcErrorCode.ValidationError,
      when: 'The input temperature is below absolute zero (0 K = -273.15 °C = -459.67 °F).',
      recovery:
        'Provide a temperature at or above absolute zero. Absolute zero is 0 K, -273.15 C, or -459.67 F.',
    },
    {
      reason: 'result_out_of_range',
      code: JsonRpcErrorCode.ValidationError,
      when: 'The converted result, in either sign, is larger in magnitude than the largest double-precision number (1.7976931348623157e308).',
      recovery:
        'Convert a value of smaller magnitude, or convert to a larger unit (e.g., km instead of mm) so the result fits.',
      severity: 'notice',
    },
  ],

  handler(input, ctx) {
    const outcome = getUnitsService().convert(input.value, input.from, input.to, ctx);
    if ('error' in outcome) {
      switch (outcome.error) {
        case 'unknown_unit':
          throw ctx.fail('unknown_unit', `Unrecognized unit "${escapeCallerText(outcome.unit)}".`);
        case 'incompatible_units':
          throw ctx.fail(
            'incompatible_units',
            `Cannot convert "${escapeCallerText(outcome.from)}" (${outcome.from_measure}) to "${escapeCallerText(outcome.to)}" (${outcome.to_measure}) — different physical quantities. Ensure both units measure the same quantity.`,
          );
        case 'below_absolute_zero':
          throw ctx.fail(
            'below_absolute_zero',
            `Temperature ${outcome.value} ${escapeCallerText(outcome.from)} converts to ${outcome.kelvin_equivalent.toFixed(2)} K, which is below absolute zero (0 K = -273.15 °C = -459.67 °F).`,
          );
        case 'result_out_of_range':
          throw ctx.fail(
            'result_out_of_range',
            `Converting ${outcome.value} ${escapeCallerText(outcome.from)} to ${escapeCallerText(outcome.to)} gives a result outside the range a number can hold.`,
          );
      }
    }

    if (outcome.resolvedNames.length > 0) {
      const mappings = outcome.resolvedNames
        .map(({ input: raw, canonical }) => `'${escapeCallerText(raw)}' → ${canonical}`)
        .join(', ');
      ctx.enrich.notice(
        `Full-name match: resolved ${mappings}. Use canonical abbreviations for direct lookups.`,
      );
    }

    return outcome.result;
  },

  format: (result) => {
    const lines = [
      `**${result.value} ${escapeCallerText(result.from_unit)}** = **${result.result_precision} ${escapeCallerText(result.to_unit)}**`,
      `Full precision: ${result.result}`,
      `Measure: ${result.measure}`,
    ];
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
