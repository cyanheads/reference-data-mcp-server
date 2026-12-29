/**
 * @fileoverview Elements service — periodic table lookup and search.
 * @module services/elements/elements-service
 */

import type { Context } from '@cyanheads/mcp-ts-core';
import { DATASET_VERSION, elements } from '../../data/periodic-table.js';
import type { ElementRecord, ElementSummary } from './types.js';

export { DATASET_VERSION };

/** One property and display unit for each inclusive range filter. */
export const ranges = [
  ['atomic_number_range', 'number', 'Z', ''],
  ['atomic_mass_range', 'atomic_mass', 'mass', ' u'],
  ['melting_point_k_range', 'melting_point_k', 'melting point', ' K'],
  ['boiling_point_k_range', 'boiling_point_k', 'boiling point', ' K'],
  ['density_range', 'density_g_per_cm3', 'density', ' g/cm³'],
  ['electronegativity_range', 'electronegativity_pauling', 'electronegativity', ''],
] as const;

type RangeKey = (typeof ranges)[number][0];
type Bounds = { min?: number | undefined; max?: number | undefined };

/** Active search filters, preserving caller category spelling. */
export type ElementFilters = { category?: string; group?: number; period?: number } & Partial<
  Record<RangeKey, Bounds>
>;

/**
 * International / IUPAC name spellings that diverge from the dataset's en-US forms, mapped
 * to the stored element's lowercase symbol. The periodic-table dataset stores American
 * spellings (Aluminum, Cesium, Sulfur); the en-GB / IUPAC-preferred variants are neither a
 * prefix nor a superset of them, so the fuzzy `startsWith` fallback cannot bridge the gap.
 * An explicit 3-entry map is right-sized — a per-element alias field would be disproportionate
 * for 3 of 118 rows (see issue #34).
 */
const NAME_ALIASES: ReadonlyMap<string, string> = new Map([
  ['aluminium', 'al'],
  ['caesium', 'cs'],
  ['sulphur', 's'],
]);

export class ElementsService {
  private readonly byNumber: Map<number, ElementRecord>;
  private readonly bySymbol: Map<string, ElementRecord>;
  private readonly byName: Map<string, ElementRecord>;
  private readonly all: ElementRecord[];

  constructor() {
    this.byNumber = new Map();
    this.bySymbol = new Map();
    this.byName = new Map();
    this.all = elements;

    for (const el of this.all) {
      this.byNumber.set(el.number, el);
      this.bySymbol.set(el.symbol.toLowerCase(), el);
      this.byName.set(el.name.toLowerCase(), el);
    }
  }

  lookup(
    query: string | number,
    by: 'auto' | 'name' | 'symbol' | 'number',
    ctx: Context,
  ): ElementRecord | undefined {
    ctx.log.debug('Element lookup', { query, by });

    // Atomic numbers must be all digits before any text normalization.
    if (by === 'number' || by === 'auto') {
      const element = this.getByNumber(query);
      if (element || by === 'number') return element;
    }

    const key = String(query).trim().toLowerCase();
    if (!key) return undefined;
    if (by !== 'name') {
      const element = this.bySymbol.get(key);
      if (element || by === 'symbol') return element;
    }

    const exact = this.byName.get(key);
    if (exact) return exact;
    const alias = NAME_ALIASES.get(key);
    if (alias) return this.bySymbol.get(alias);
    if (by === 'auto') {
      for (const [name, element] of this.byName) {
        if (name.startsWith(key)) return element;
      }
    }
    return undefined;
  }

  /** Named families and exact categories take precedence over word-start partials. */
  private filterByCategory(category: string): ElementRecord[] {
    switch (category) {
      case 'halogen':
      case 'halogens':
        return this.all.filter((el) => el.group === 17);
      case 'metal':
      case 'metals':
        return this.all.filter(
          (el) =>
            el.category.endsWith(' metal') ||
            el.category === 'lanthanide' ||
            el.category === 'actinide',
        );
      case 'nonmetal':
      case 'nonmetals':
      case 'non-metal':
      case 'non-metals':
        return this.all.filter(
          (el) => el.category === 'reactive nonmetal' || el.category === 'noble gas',
        );
      case 'rare earth':
      case 'rare earths':
      case 'rare earth metal':
      case 'rare earth metals':
      case 'rare-earth':
      case 'rare-earths':
      case 'rare-earth metal':
      case 'rare-earth metals':
      case 'rare earth element':
      case 'rare earth elements':
      case 'rare-earth element':
      case 'rare-earth elements':
        return this.all.filter(
          (el) => el.symbol === 'Sc' || el.symbol === 'Y' || el.category === 'lanthanide',
        );
    }
    const exact = this.all.filter(
      (el) =>
        category === el.category ||
        category === el.category + (el.category === 'noble gas' ? 'es' : 's'),
    );
    if (exact.length) return exact;
    const afterSpace = ` ${category}`;
    const afterHyphen = `-${category}`;
    return this.all.filter(
      ({ category: name }) =>
        name.startsWith(category) || name.includes(afterSpace) || name.includes(afterHyphen),
    );
  }

  search(opts: ElementFilters, ctx: Context) {
    ctx.log.debug('Element search', opts);
    const category = opts.category?.trim().toLowerCase();
    const candidates = (category ? this.filterByCategory(category) : this.all).filter(
      (el) =>
        (opts.group == null || el.group === opts.group) &&
        (opts.period == null || el.period === opts.period),
    );
    const missing: string[] = [];
    let matched = candidates;
    for (const [key, property, label] of ranges) {
      const bounds = opts[key];
      if (!bounds) continue;
      // Count independently against the same population even when a prior range has no matches.
      const count = candidates.filter((el) => el[property] == null).length;
      if (count) missing.push(`${label}: ${count}`);
      matched = matched.filter((el) => {
        const value = el[property];
        return (
          value != null &&
          (bounds.min == null || value >= bounds.min) &&
          (bounds.max == null || value <= bounds.max)
        );
      });
    }
    const results: ElementSummary[] = matched.map((el) => ({
      number: el.number,
      symbol: el.symbol,
      name: el.name,
      atomic_mass: el.atomic_mass,
      atomic_mass_estimated: el.atomic_mass_estimated,
      category: el.category,
      melting_point_k: el.melting_point_k,
      boiling_point_k: el.boiling_point_k,
      density_g_per_cm3: el.density_g_per_cm3,
      electronegativity_pauling: el.electronegativity_pauling,
    }));
    return { results, missing };
  }

  /** Look up an atomic number, accepting a string only when it consists of ASCII digits. */
  getByNumber(number: string | number): ElementRecord | undefined {
    if (typeof number === 'number') return this.byNumber.get(number);
    return /^\d+$/.test(number) ? this.byNumber.get(Number(number)) : undefined;
  }
}

// --- Init/accessor pattern ---

let _service: ElementsService | undefined;

export function initElementsService(): void {
  _service = new ElementsService();
}

export function getElementsService(): ElementsService {
  if (!_service)
    throw new Error('ElementsService not initialized — call initElementsService() in setup()');
  return _service;
}
