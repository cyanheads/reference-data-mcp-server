/**
 * @fileoverview Units conversion service — wraps convert-units library.
 * @module services/units/units-service
 */

import type { Context } from '@cyanheads/mcp-ts-core';
import convert from 'convert-units';
import { safeNormalize } from '../unicode/safe-normalize.js';
import { unitCatalog } from './unit-catalog.js';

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

interface ResolvedUnit {
  measure: string;
  unit: string;
  viaName: boolean;
}

function formatPrecision(n: number): string {
  if (n === 0) return '0';
  if (Math.abs(n) >= 1000) return n.toFixed(2);
  if (Math.abs(n) >= 1) return n.toFixed(4);
  if (Math.abs(n) >= 0.001) return n.toFixed(6);
  return n.toExponential(4);
}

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
  measures: Map<string, string>;
} {
  const measures = new Map<string, string>();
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
    measures.set(abbr, measure);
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

  for (const { abbr, measure, singular, plural } of unitCatalog.units) {
    registerNames(abbr, measure, singular, plural);
  }
  registerNames('mm3', 'volume', 'microliter', 'microliters');
  registerNames('mm3/s', 'volumeFlowRate', 'microliter per second', 'microliters per second');
  // convert-units names mt "Metric Tonne(s)" and t "Ton(s)".
  addCandidate('tonne', 'mt');
  addCandidate('tonnes', 'mt');
  addCandidate('metric ton', 'mt');
  addCandidate('metric tons', 'mt');
  addCandidate('light-year', 'ly');
  addCandidate('light-years', 'ly');

  const fullNameMap = new Map<string, string>();
  for (const [name, targets] of candidates) {
    // Drop ambiguous names (matsked and matskedar refer to both krm and msk).
    if (targets.size === 1) {
      const [only] = targets;
      if (only !== undefined) fullNameMap.set(name, only);
    }
  }

  return { measures, fullNameMap };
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
  private readonly measures: Map<string, string>;
  private readonly fullNameMap: Map<string, string>;

  constructor() {
    const tables = buildLookupTables();
    this.measures = tables.measures;
    this.fullNameMap = tables.fullNameMap;
  }

  private resolveUnit(input: string): ResolvedUnit | null {
    // NFC folds the ångström sign (U+212B) and a decomposed Å into the registered letter. A caret
    // before a power and the dot operator (U+22C5) are typed forms of m² and N·m.
    const raw = safeNormalize(input.trim(), 'NFC')
      .replace(/\^(?=[23](?!\d))/g, '')
      .replaceAll('\u22C5', '·');
    const exact = unitCatalog.exact.get(raw);
    const unit = exact ?? this.fullNameMap.get(raw.toLowerCase());
    if (unit === undefined) return null;
    const measure = this.measures.get(unit);
    if (measure === undefined) throw new Error(`Unregistered unit target "${unit}".`);
    return { unit, measure, viaName: exact === undefined };
  }

  convert(
    value: number,
    from: string,
    to: string,
    ctx: Context,
  ): ConversionOutcome | ConversionError {
    ctx.log.debug('Unit convert', { value, from, to });

    // Exact symbols and aliases take precedence over case-insensitive full names.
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
      const scaled = unitCatalog.scaled(value, fromUnit, toUnit);
      if (scaled !== undefined) {
        result = scaled;
      } else {
        result = convert(value).from(fromUnit).to(toUnit);
        if (
          measure !== 'temperature' &&
          (!Number.isFinite(result) || Math.abs(result) < 2 ** -1022)
        ) {
          result = value * convert(1).from(fromUnit).to(toUnit);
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
