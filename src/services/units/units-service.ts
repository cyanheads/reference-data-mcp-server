/**
 * @fileoverview Units conversion service — wraps convert-units library.
 * @module services/units/units-service
 */

import type { Context } from '@cyanheads/mcp-ts-core';
import convert from 'convert-units';

export interface ConversionResult {
  from_unit: string;
  measure: string;
  result: number;
  result_precision: string;
  to_unit: string;
  value: number;
}

export interface ResolvedUnitName {
  canonical: string;
  input: string;
}

export interface ConversionOutcome {
  resolvedNames: ResolvedUnitName[];
  result: ConversionResult;
}

interface CustomUnit {
  base: string;
  factor: number;
  measure: string;
  plural: string;
  singular: string;
}

interface ResolvedUnit {
  measure: string;
  unit: string;
  viaName: boolean;
}

function formatPrecision(n: number): string {
  if (Math.abs(n) >= 1000) return n.toFixed(2);
  if (Math.abs(n) >= 1) return n.toFixed(4);
  if (Math.abs(n) >= 0.001) return n.toFixed(6);
  return n.toExponential(4);
}

/**
 * Everyday spellings convert-units lacks, mapped to its own unit ("m/h" is its mile per hour;
 * digital KB–TB are already powers of 1024, so IEC KiB–TiB map directly to them). Exact and
 * case-sensitive like library units (`mW` and `MW` differ), and a Map so prototype keys such as
 * "constructor" never match. Only spellings absent from every library measure belong here.
 */
const UNIT_ALIASES = new Map<string, string>([
  ['mph', 'm/h'],
  ['mi/h', 'm/h'],
  ['kph', 'km/h'],
  ['KiB', 'KB'],
  ['MiB', 'MB'],
  ['GiB', 'GB'],
  ['TiB', 'TB'],
]);

/**
 * Linear custom units absent from convert-units 2.3.4, defined by exact or NIST/CODATA factors
 * against a same-measure library base unit.
 */
const CUSTOM_UNITS = new Map<string, CustomUnit>([
  [
    'atm',
    {
      measure: 'pressure',
      base: 'Pa',
      factor: 101325,
      singular: 'atmosphere',
      plural: 'atmospheres',
    },
  ],
  [
    'mmHg',
    {
      measure: 'pressure',
      base: 'Pa',
      factor: 133.322387415,
      singular: 'millimeter of mercury',
      plural: 'millimeters of mercury',
    },
  ],
  [
    'cal',
    {
      measure: 'energy',
      base: 'J',
      factor: 4.184,
      singular: 'calorie',
      plural: 'calories',
    },
  ],
  [
    'kcal',
    {
      measure: 'energy',
      base: 'J',
      factor: 4184,
      singular: 'kilocalorie',
      plural: 'kilocalories',
    },
  ],
  [
    'BTU',
    {
      measure: 'energy',
      base: 'J',
      factor: 1055.05585262,
      singular: 'British thermal unit',
      plural: 'British thermal units',
    },
  ],
  [
    'eV',
    {
      measure: 'energy',
      base: 'J',
      factor: 1.602176634e-19,
      singular: 'electronvolt',
      plural: 'electronvolts',
    },
  ],
  [
    'hp',
    {
      measure: 'power',
      base: 'W',
      // Exact IEEE-754 value of 550 * 0.45359237 * 9.80665 * 0.3048 (= 745.69987158227022 W)
      factor: 745.6998715822702,
      singular: 'horsepower',
      plural: 'horsepower',
    },
  ],
  [
    'st',
    {
      measure: 'mass',
      base: 'lb',
      factor: 14,
      singular: 'stone',
      plural: 'stones',
    },
  ],
  [
    'gal-imp',
    {
      measure: 'volume',
      base: 'l',
      factor: 4.54609,
      singular: 'imperial gallon',
      plural: 'imperial gallons',
    },
  ],
]);

/** Expand US/UK `-er`/`-re` spellings so mixed library names (`Meter`, `Litre`, `Kilometre`) match both ways. */
function spellingVariants(name: string): string[] {
  const variants = new Set<string>([name]);
  for (const form of [...variants]) {
    if (form.includes('meter')) variants.add(form.replaceAll('meter', 'metre'));
    if (form.includes('metre')) variants.add(form.replaceAll('metre', 'meter'));
  }
  for (const form of [...variants]) {
    if (form.includes('liter')) variants.add(form.replaceAll('liter', 'litre'));
    if (form.includes('litre')) variants.add(form.replaceAll('litre', 'liter'));
  }
  return [...variants];
}

function buildLookupTables(): {
  fullNameMap: Map<string, string>;
  libraryMeasures: Map<string, string>;
} {
  const libraryMeasures = new Map<string, string>();
  const candidates = new Map<string, Set<string>>();

  const addCandidate = (name: string, abbr: string): void => {
    let targets = candidates.get(name);
    if (!targets) {
      targets = new Set<string>();
      candidates.set(name, targets);
    }
    targets.add(abbr);
  };

  const registerNames = (abbr: string, measure: string, singular: string, plural: string): void => {
    const forms = new Set<string>([singular.toLowerCase(), plural.toLowerCase()]);
    // Strip leading "degree "/"degrees " on temperature units only so deg/s ("degree per second")
    // never aliases "per second".
    if (measure === 'temperature') {
      for (const form of [...forms]) {
        if (form.startsWith('degrees ')) forms.add(form.slice('degrees '.length));
        else if (form.startsWith('degree ')) forms.add(form.slice('degree '.length));
      }
    }
    for (const form of forms) {
      for (const variant of spellingVariants(form)) {
        addCandidate(variant, abbr);
      }
    }
  };

  for (const unit of convert().list()) {
    libraryMeasures.set(unit.abbr, unit.measure);
    registerNames(unit.abbr, unit.measure, unit.singular, unit.plural);
  }
  for (const [abbr, unit] of CUSTOM_UNITS) {
    registerNames(abbr, unit.measure, unit.singular, unit.plural);
  }
  // convert-units names mt "Metric Tonne(s)" and t "Ton(s)"; expose bare "tonne(s)" for mt.
  addCandidate('tonne', 'mt');
  addCandidate('tonnes', 'mt');

  const fullNameMap = new Map<string, string>();
  for (const [name, targets] of candidates) {
    // Drop ambiguous names (e.g., centimeter(s) → cm/cm2, matsked(ar) → krm/msk).
    if (targets.size === 1) {
      const [only] = targets;
      if (only !== undefined) fullNameMap.set(name, only);
    }
  }

  return { libraryMeasures, fullNameMap };
}

export type ConversionError =
  | { error: 'unknown_unit'; unit: string; which: 'from' | 'to' }
  | {
      error: 'incompatible_units';
      from: string;
      to: string;
      from_measure: string;
      to_measure: string;
    }
  | { error: 'below_absolute_zero'; from: string; value: number; kelvin_equivalent: number }
  | { error: 'result_out_of_range'; value: number; from: string; to: string };

export class UnitsService {
  private readonly libraryMeasures: Map<string, string>;
  private readonly fullNameMap: Map<string, string>;

  constructor() {
    const tables = buildLookupTables();
    this.libraryMeasures = tables.libraryMeasures;
    this.fullNameMap = tables.fullNameMap;
  }

  private resolveUnit(raw: string): ResolvedUnit | null {
    const libraryMeasure = this.libraryMeasures.get(raw);
    if (libraryMeasure !== undefined) {
      return { unit: raw, measure: libraryMeasure, viaName: false };
    }

    const custom = CUSTOM_UNITS.get(raw);
    if (custom !== undefined) {
      return { unit: raw, measure: custom.measure, viaName: false };
    }

    const aliasTarget = UNIT_ALIASES.get(raw);
    if (aliasTarget !== undefined) {
      const aliasMeasure = this.libraryMeasures.get(aliasTarget);
      if (aliasMeasure !== undefined) {
        return { unit: aliasTarget, measure: aliasMeasure, viaName: false };
      }
    }

    const canonical = this.fullNameMap.get(raw.toLowerCase());
    if (canonical !== undefined) {
      const measure = this.libraryMeasures.get(canonical) ?? CUSTOM_UNITS.get(canonical)?.measure;
      if (measure !== undefined) {
        return { unit: canonical, measure, viaName: true };
      }
    }

    return null;
  }

  convert(
    value: number,
    from: string,
    to: string,
    ctx: Context,
  ): ConversionOutcome | ConversionError {
    ctx.log.debug('Unit convert', { value, from, to });

    // Lookup order: exact library/custom abbr → exact UNIT_ALIASES → case-insensitive full name.
    // Results and errors echo the caller's spelling.
    const fromResolved = this.resolveUnit(from);
    const toResolved = this.resolveUnit(to);

    if (!fromResolved) {
      return { error: 'unknown_unit', unit: from, which: 'from' };
    }

    if (!toResolved) {
      return { error: 'unknown_unit', unit: to, which: 'to' };
    }

    if (fromResolved.measure !== toResolved.measure) {
      return {
        error: 'incompatible_units',
        from,
        to,
        from_measure: fromResolved.measure,
        to_measure: toResolved.measure,
      };
    }

    const fromUnit = fromResolved.unit;
    const toUnit = toResolved.unit;
    const measure = fromResolved.measure;

    // Physical validation: reject temperatures below absolute zero before any identity shortcut.
    if (measure === 'temperature') {
      let kelvin_equivalent: number;
      try {
        kelvin_equivalent = convert(value).from(fromUnit).to('K');
      } catch {
        kelvin_equivalent = NaN;
      }
      // Use a small epsilon to absorb float imprecision (e.g., -459.67 F = 0 K exactly but
      // the library may compute a tiny negative value like -1.4e-13).
      if (!Number.isNaN(kelvin_equivalent) && kelvin_equivalent < -1e-9) {
        return { error: 'below_absolute_zero', from, value, kelvin_equivalent };
      }
    }

    let result: number;
    if (fromUnit === toUnit) {
      // Identity short-circuit avoids intermediate base overflow (1e308 atm → atm) or underflow
      // (1e-310 eV → eV).
      result = value;
    } else {
      const fromCustom = CUSTOM_UNITS.get(fromUnit);
      const toCustom = CUSTOM_UNITS.get(toUnit);

      if (!fromCustom && !toCustom) {
        try {
          result = convert(value).from(fromUnit).to(toUnit);
        } catch (err) {
          throw new Error(
            `Unit conversion from "${from}" to "${to}" failed: ${err instanceof Error ? err.message : String(err)}. Ensure both units measure the same quantity.`,
            { cause: err },
          );
        }

        /**
         * convert-units scales to its anchor unit first (km → m), which overflows for some values
         * whose result still fits (1e308 km is 6.2e307 mi). Every measure but temperature is linear,
         * so the result is the value times the one-unit factor; only a result that is itself beyond
         * a double fails. Temperature's shift-and-scale path overflows only when its result does.
         */
        if (!Number.isFinite(result) && measure !== 'temperature') {
          result = value * convert(1).from(fromUnit).to(toUnit);
        }
      } else {
        const fromBase = fromCustom?.base ?? fromUnit;
        const fromFactor = fromCustom?.factor ?? 1;
        const toBase = toCustom?.base ?? toUnit;
        const toFactor = toCustom?.factor ?? 1;

        const inFromBase = value * fromFactor;
        if (Number.isFinite(inFromBase)) {
          const inToBase =
            fromBase === toBase ? inFromBase : convert(inFromBase).from(fromBase).to(toBase);
          result = inToBase / toFactor;
        } else {
          result = Number.POSITIVE_INFINITY;
        }

        if (!Number.isFinite(result)) {
          const unitRatio = fromBase === toBase ? 1 : convert(1).from(fromBase).to(toBase);
          result = value * ((fromFactor * unitRatio) / toFactor);
        }
      }
    }

    if (!Number.isFinite(result)) {
      return { error: 'result_out_of_range', value, from, to };
    }

    const resolvedNames: ResolvedUnitName[] = [];
    if (fromResolved.viaName) {
      resolvedNames.push({ input: from, canonical: fromUnit });
    }
    if (toResolved.viaName && to !== from) {
      resolvedNames.push({ input: to, canonical: toUnit });
    }

    return {
      result: {
        value,
        from_unit: from,
        to_unit: to,
        result,
        result_precision: formatPrecision(result),
        measure,
      },
      resolvedNames,
    };
  }
}

// --- Init/accessor pattern ---

let _service: UnitsService | undefined;

export function initUnitsService(): void {
  _service = new UnitsService();
}

export function getUnitsService(): UnitsService {
  if (!_service)
    throw new Error('UnitsService not initialized — call initUnitsService() in setup()');
  return _service;
}
