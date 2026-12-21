/**
 * @fileoverview Tool for converting a numeric value between compatible units of measure.
 * @module mcp-server/tools/definitions/ref-unit-convert
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { escapeCallerText } from '@/services/unicode/display-escape.js';
import { getUnitsService } from '@/services/units/units-service.js';

export const refUnitConvert = tool('ref_unit_convert', {
  title: 'Unit Conversion',
  description:
    'Convert a numeric value between compatible units of measure. Supports: length (mm, cm, m, km, in, ft, ft-us, yd, mi, nmi = international nautical mile / 1852 m), area (mm2, cm2, m2, ha, km2, in2, yd2, ft2, ac, mi2), mass (mcg, mg, g, kg, mt = metric tonne / 1000 kg, oz, lb, st = avoirdupois stone / 14 lb, t = US short ton / 907.18 kg), density (kg/m3 or kg/m³, g/cm3 or g/cm³ or g/cc, g/mL, g/L, lb/ft3 or lb/ft³, lb/in3 or lb/in³ — avoirdupois pounds), volume (mm3, cm3, ml, cl, dl, l, kl, m3, km3, krm, tsk, msk, kkp, glas, kanna — Swedish metric culinary volumes, tsp, Tbs, in3, fl-oz, cup, pnt, qt, gal — US customary liquid volumes, gal-imp = imperial gallon / 4.54609 l, ft3, yd3), volume flow rate (mm3/s, cm3/s, ml/s, cl/s, dl/s, l/s, l/min, l/h, kl/s, kl/min, kl/h, m3/s, m3/min, m3/h, km3/s, tsp/s, Tbs/s, in3/s, in3/min, in3/h, fl-oz/s, fl-oz/min, fl-oz/h, cup/s, pnt/s, pnt/min, pnt/h, qt/s, gal/s, gal/min, gal/h — US customary liquid flow rates, ft3/s, ft3/min, ft3/h, yd3/s, yd3/min, yd3/h), count (ea, dz), temperature (C, F, K, R — non-linear conversions handled), time (ns, mu = microsecond, ms, s, min, h, d, week, month = Julian 30.4375 d, year = Julian 365.25 d), speed (m/s, km/h, kph, mph, m/h or mi/h = mile per hour, knot, ft/s), pace (min/km, s/m, min/mi, s/ft), pressure (Pa, kPa, MPa, hPa, bar, torr, atm = standard atmosphere / 101325 Pa, mmHg = conventional 0 °C millimeter of mercury / 133.322387415 Pa, psi, ksi), current (A, mA, kA), voltage (V, mV, kV), energy (J, kJ, mWh, Wh, kWh, MWh, GWh, cal = thermochemical calorie / 4.184 J, kcal = thermochemical kilocalorie / 4184 J, BTU = IT BTU / 1055.05585262 J, eV = electronvolt / 1.602176634e-19 J), power (W, mW, kW, MW, GW, hp = mechanical horsepower / 745.69987158227022 W), reactive power (mVAR, VAR, kVAR, MVAR, GVAR), apparent power (mVA, VA, kVA, MVA, GVA), reactive energy (mVARh, VARh, kVARh, MVARh, GVARh), frequency (mHz, Hz, kHz, MHz, GHz, THz, rpm, deg/s, rad/s), illuminance (lx, ft-cd), digital storage (b, Kb, Mb, Gb, Tb, B, KB or KiB, MB or MiB, GB or GiB, TB or TiB — binary powers of 1024; 1 KB = 1024 B), parts per (ppm, ppb, ppt, ppq), and angle (deg, rad, grad, arcmin, arcsec). Incompatible units (e.g., km to kg) return an error identifying the quantity mismatch. Also accepts case-insensitive full unit names (singular or plural, -er/-re variants, e.g., "fahrenheit", "liters", "square meters", "tonnes"), resolving them to canonical abbreviations with a notice; abbreviations and aliases are case-sensitive and emit no notice.',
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
        'Use standard unit abbreviations or full names: km, m2, kg, kg/m3, l, l/s, ea, C, s, mph, min/km, Pa, A, V, kWh, W, VAR, VA, VARh, Hz, lx, GB, ppm, deg. Check for typos or degree symbols (use "C" not "°C").',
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
            `Cannot convert "${outcome.from}" (${outcome.from_measure}) to "${outcome.to}" (${outcome.to_measure}) — different physical quantities. Ensure both units measure the same quantity.`,
          );
        case 'below_absolute_zero':
          throw ctx.fail(
            'below_absolute_zero',
            `Temperature ${outcome.value} ${outcome.from} converts to ${outcome.kelvin_equivalent.toFixed(2)} K, which is below absolute zero (0 K = -273.15 °C = -459.67 °F).`,
          );
        case 'result_out_of_range':
          throw ctx.fail(
            'result_out_of_range',
            `Converting ${outcome.value} ${outcome.from} to ${outcome.to} gives a result outside the range a number can hold.`,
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
      `**${result.value} ${result.from_unit}** = **${result.result_precision} ${result.to_unit}**`,
      `Full precision: ${result.result}`,
      `Measure: ${result.measure}`,
    ];
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
