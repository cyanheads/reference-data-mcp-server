/**
 * @fileoverview Physical constants service — CODATA 2022 lookup.
 * @module services/constants/constants-service
 */

import type { Context } from '@cyanheads/mcp-ts-core';
import { constants, type PhysicalConstant } from '../../data/physical-constants.js';
import { safeNormalize } from '../unicode/safe-normalize.js';

type MatchStrategy = 'exact_symbol' | 'exact_name' | 'fuzzy';

type ConstantResult = Omit<PhysicalConstant, 'aliases'> & {
  match_strategy: MatchStrategy;
  related: Pick<PhysicalConstant, 'name' | 'symbol'>[];
};

/** Keep case until the symbol lookup has distinguished G from the alias g. */
function normalize(text: string): string {
  return safeNormalize(text, 'NFKC')
    .replaceAll('_', '')
    .replace(/[’‘]/gu, "'")
    .replace(/[\p{Dash}\s]+/gu, ' ')
    .trim();
}

function hasUnderscore(text: string): boolean {
  return safeNormalize(text, 'NFKC').includes('_');
}

/** Symbols that name another constant once their case is folded: m_P would read as the proton mass. */
const CASED_SYMBOLS = new Map([
  ['gravitational constant', 'G_N'],
  ['Planck mass', 'm_P'],
  ['molar mass constant', 'M_u'],
]);

/**
 * Tokens dropped before relatedness scoring: common English stopwords plus
 * "constant" — scoring on it would relate every "X constant" to every other. Only true
 * noise words belong here; domain terms (vacuum, molar, planck, …) stay scorable.
 */
const RELATED_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'at',
  'constant',
  'for',
  'in',
  'is',
  'of',
  'the',
  'to',
]);

/**
 * Tokenize a constant name for relatedness scoring: lowercase, split on
 * non-alphanumerics, keep tokens of length ≥ 3, and drop common stopwords.
 */
function nameTokens(name: string): Set<string> {
  const tokens = new Set<string>();
  for (const token of name.toLowerCase().split(/[^a-z0-9]+/)) {
    if (token.length >= 3 && !RELATED_STOPWORDS.has(token)) tokens.add(token);
  }
  return tokens;
}

/** Exact names, symbols and word starts are indexed once for the bundled table. */
export class ConstantsService {
  private readonly symbols = new Map<string, PhysicalConstant>();
  private readonly names = new Map<string, PhysicalConstant>();
  /** Keys from spellings that carry a subscript or a non-ASCII sign, for queries with an underscore. */
  private readonly subscripts = new Map<string, PhysicalConstant>();
  private readonly entries = constants.map((record) => {
    const keys = [record.name, ...record.aliases, record.codata_id];
    if (record.symbol !== null) {
      this.symbols.set(record.symbol, record);
      // G is case-sensitive even after compatibility normalization. Folded g belongs to gravity.
      if (record.symbol !== 'G') keys.push(record.symbol);
    }
    const cased = CASED_SYMBOLS.get(record.name);
    if (cased) this.symbols.set(cased, record);
    const names = new Set<string>();
    for (const spelling of keys) {
      const key = normalize(spelling).toLowerCase();
      if (/[_\P{ASCII}]/u.test(spelling)) this.subscripts.set(key, record);
      // Without its underscore, m_u reads as the Greek letter mu.
      if (key !== 'mu') names.add(key);
    }
    for (const key of names) {
      const previous = this.names.get(key);
      if (!key || (previous && previous !== record))
        throw new Error(`Ambiguous constant key: ${key}`);
      this.names.set(key, record);
    }
    return { record, names: [...names], tokens: nameTokens(record.name) };
  });

  /** An underscore marks a subscript or a word break, so `a_mu` never matches the word `amu`. */
  private exact(text: string): PhysicalConstant | undefined {
    const symbol = this.symbols.get(text.trim());
    if (symbol) return symbol;
    if (hasUnderscore(text)) {
      return (
        this.subscripts.get(normalize(text).toLowerCase()) ??
        this.names.get(normalize(safeNormalize(text, 'NFKC').replaceAll('_', ' ')).toLowerCase())
      );
    }
    const key = normalize(text);
    return this.symbols.get(key) ?? this.names.get(key.toLowerCase());
  }

  /** Page only the alternatives. The primary and total stay fixed across offsets. */
  lookup(query: string, ctx: Context, limit: number, offset: number): ConstantResult | undefined {
    const raw = query.trim();
    const symbol = this.symbols.get(raw);
    const key = normalize(raw);
    if (!key) return;
    let primary = symbol ?? this.exact(raw);
    let strategy: MatchStrategy = symbol ? 'exact_symbol' : 'exact_name';

    // A full quantity such as "Boltzmann constant in eV/K" outranks a compound.
    if (!primary) {
      let split = raw.length;
      while (split > 0 && !/\s/u.test(raw.charAt(split - 1))) split--;
      const left = split > 0 && this.exact(raw.slice(0, split));
      const right = left && this.exact(raw.slice(split));
      if (left && right) {
        if (left !== right) return;
        primary = left;
      }
    }

    let alternatives: PhysicalConstant[];
    if (primary) {
      const tokens = nameTokens(primary.name);
      const related: Array<{ record: PhysicalConstant; score: number }> = [];
      for (const { record, tokens: other } of this.entries) {
        if (record === primary) continue;
        let score = 0;
        for (const token of tokens) if (other.has(token)) score++;
        if (score > 0) related.push({ record, score });
      }
      alternatives = related.sort((a, b) => b.score - a.score).map(({ record }) => record);
    } else {
      // An unindexed symbol such as g_e must not match the letters "ge" at the start of a word.
      if (hasUnderscore(raw)) return;
      strategy = 'fuzzy';
      const needle = key.toLowerCase();
      const words = [` ${needle}`, `(${needle}`];
      const candidates = this.entries
        .flatMap(({ record, names }) => {
          // A leading match ranks first, then a word in the display name, then a word in an alias.
          let rank = 0;
          for (const [i, name] of names.entries()) {
            if (name.startsWith(needle)) rank = 3;
            else if (words.some((word) => name.includes(word))) rank = Math.max(rank, i ? 1 : 2);
          }
          return rank ? [{ record, curated: record.symbol !== null, rank }] : [];
        })
        .sort((a, b) => Number(b.curated) - Number(a.curated) || b.rank - a.rank);
      primary = candidates[0]?.record;
      if (!primary) return;
      alternatives = candidates.slice(1).map(({ record }) => record);
    }
    const related = alternatives
      .slice(offset, offset + limit)
      .map(({ name, symbol }) => ({ name, symbol }));
    const nextOffset = offset + related.length;
    ctx.enrich({
      total_matches: alternatives.length,
      ...(nextOffset < alternatives.length && { nextOffset }),
    });
    const { aliases: _, ...record } = primary;
    return { ...record, match_strategy: strategy, related };
  }
}

// --- Init/accessor pattern ---

let _service: ConstantsService | undefined;

export function initConstantsService(): void {
  _service = new ConstantsService();
}

export function getConstantsService(): ConstantsService {
  if (!_service)
    throw new Error('ConstantsService not initialized — call initConstantsService() in setup()');
  return _service;
}
