/**
 * @fileoverview Unicode lookup service: reads a query into code points (literal text, U+ notation,
 * decimal numbers or names), then builds the whole-input summary and selected page from the
 * bundled Unicode Character Database and UTS #39 tables.
 * @module services/unicode/unicode-service
 */

import { validationError } from '@cyanheads/mcp-ts-core/errors';
import { codePointHex, codePointsOf, escapeCallerToken, isDisplaySafe } from './display-escape.js';
import { assignClusterIndices } from './grapheme-clusters.js';
import type {
  CodePointRecord,
  CodePointType,
  InspectResult,
  LookupMode,
  NormalizationStrings,
  ParsedQuery,
  RecordMode,
} from './types.js';
import {
  type CodePointProperties,
  loadUnicodeTables,
  type NormalizationForms,
  type UnicodeTables,
} from './unicode-tables.js';

/** Records on one page at most; a larger `limit` is clamped with a notice. */
const PAGE_CAP = 128;

const MAX_CODE_POINT = 0x10ffff;
const MAX_HEX_DIGITS = 6;
const MAX_DECIMAL_DIGITS = 7;

/**
 * Advice that works for every shape `looksLikeCodePointToken` flags: `by: "code_point"` rejects
 * the HTML character references and the unbraced backslash-u escape, so the notice names U+
 * notation (which auto reads) and `by: "decimal"` instead.
 */
const LITERAL_TEXT_NOTICE =
  'Inspected as literal text. To look up a code point instead, write it as U+ followed by its hexadecimal digits, or pass its decimal number with by "decimal".';

/** TAB, LF, CR, and SPACE: the separators every reader expects in text, never flagged invisible. */
const VISIBLE_SEPARATORS = new Set([0x09, 0x0a, 0x0d, 0x20]);

/** Code point label prefixes for the types that carry no Name (Unicode §4.8, Table 4-8). */
const LABEL_PREFIXES: Partial<Record<CodePointType, string>> = {
  control: 'control',
  private_use: 'private-use',
  surrogate: 'surrogate',
  noncharacter: 'noncharacter',
  reserved: 'reserved',
};

// --- Query grammar: hand scanners over UTF-16 code units, each linear; no regex sees caller text ---

const isAsciiWhitespace = (unit: number) =>
  unit === 0x09 || unit === 0x0a || unit === 0x0d || unit === 0x20;
const isSeparator = (unit: number) => isAsciiWhitespace(unit) || unit === 0x2c;
const isDecimalDigit = (unit: number) => unit >= 0x30 && unit <= 0x39;
const isHexDigit = (unit: number) =>
  isDecimalDigit(unit) || (unit >= 0x41 && unit <= 0x46) || (unit >= 0x61 && unit <= 0x66);
/** ASCII letter folded to lowercase; any other unit is left distinct from every letter. */
const lower = (unit: number) => unit | 0x20;

/** True when `text[start, end)` is non-empty and every unit satisfies `test`. */
function everyUnit(text: string, start: number, end: number, test: (unit: number) => boolean) {
  if (end <= start) return false;
  for (let i = start; i < end; i++) if (!test(text.charCodeAt(i))) return false;
  return true;
}

/** The runs of `text` between separators (ASCII whitespace and commas). */
function splitTokens(text: string): string[] {
  const tokens: string[] = [];
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    if (isSeparator(text.charCodeAt(i))) {
      if (start !== -1) tokens.push(text.slice(start, i));
      start = -1;
    } else if (start === -1) {
      start = i;
    }
  }
  if (start !== -1) tokens.push(text.slice(start));
  return tokens;
}

/** The value of `text[start, end)` as 1–6 hex digits, or null. */
function hexDigits(text: string, start: number, end: number): number | null {
  if (end - start > MAX_HEX_DIGITS || !everyUnit(text, start, end, isHexDigit)) return null;
  return Number.parseInt(text.slice(start, end), 16);
}

/** `U+H…`, with `U` in either case. */
const isUPlusToken = (token: string) =>
  lower(token.charCodeAt(0)) === 0x75 && token.charCodeAt(1) === 0x2b;

/**
 * Where a `by: "code_point"` token's digits sit, as `[start, end)`: after `U+` or `0x`, inside
 * `\u{…}`, or the whole token when it has no prefix.
 */
function hexDigitSpan(token: string): [start: number, end: number] {
  const first = token.charCodeAt(0);
  const second = lower(token.charCodeAt(1));
  if (isUPlusToken(token) || (first === 0x30 && second === 0x78)) return [2, token.length];
  if (
    first === 0x5c &&
    second === 0x75 &&
    token.charCodeAt(2) === 0x7b &&
    token.charCodeAt(token.length - 1) === 0x7d
  ) {
    return [3, token.length - 1];
  }
  return [0, token.length];
}

/** A `by: "code_point"` token's value: `U+H…`, `0xH…`, `\u{H…}`, or bare `H…`, 1–6 hex digits. */
function hexTokenValue(token: string): number | null {
  const [start, end] = hexDigitSpan(token);
  return hexDigits(token, start, end);
}

/**
 * Why `token` does not read in `by`'s notation: more digits than a code point takes (six hex,
 * seven decimal) with every one a digit of that notation, or not a number in it at all.
 */
function unreadableReason(token: string, by: 'code_point' | 'decimal'): string {
  if (by === 'decimal') {
    return token.length > MAX_DECIMAL_DIGITS && everyUnit(token, 0, token.length, isDecimalDigit)
      ? `has ${token.length} decimal digits; a code point has at most ${MAX_DECIMAL_DIGITS}`
      : 'is not a decimal code point';
  }
  const [start, end] = hexDigitSpan(token);
  const digits = end - start;
  return digits > MAX_HEX_DIGITS && everyUnit(token, start, end, isHexDigit)
    ? `has ${digits} hex digits; a code point has at most ${MAX_HEX_DIGITS}`
    : 'is not a hexadecimal code point';
}

/** A `by: "decimal"` token's value: 1–7 decimal digits, nothing else. */
function decimalTokenValue(token: string): number | null {
  if (token.length > MAX_DECIMAL_DIGITS || !everyUnit(token, 0, token.length, isDecimalDigit)) {
    return null;
  }
  return Number(token);
}

/**
 * Auto mode's code point reading: at least one token, and every token `U+` followed by one or more
 * hex digits. The digit count and range are left to `readTokens`, so `U+0000041` fails as notation
 * rather than passing silently as text.
 */
function isUPlusNotation(tokens: readonly string[]): boolean {
  return (
    tokens.length > 0 &&
    tokens.every((token) => isUPlusToken(token) && everyUnit(token, 2, token.length, isHexDigit))
  );
}

const hasBackslashU = (token: string, start: number) =>
  token.charCodeAt(start) === 0x5c && lower(token.charCodeAt(start + 1)) === 0x75;

/** A single backslash escape or a run of contiguous fixed-width unbraced escapes. */
function looksLikeBackslashEscape(token: string): boolean {
  if (token.charCodeAt(2) === 0x7b) {
    return token.endsWith('}') && everyUnit(token, 3, token.length - 1, isHexDigit);
  }
  if (everyUnit(token, 2, token.length, isHexDigit)) return true;
  if (token.length % 6 !== 0) return false;
  for (let start = 0; start < token.length; start += 6) {
    if (!hasBackslashU(token, start) || !everyUnit(token, start + 2, start + 6, isHexDigit)) {
      return false;
    }
  }
  return true;
}

/** A numeric character reference or a run of complete, semicolon-terminated references. */
function looksLikeNumericReference(token: string): boolean {
  let start = 0;
  while (start < token.length) {
    if (token.charCodeAt(start) !== 0x26 || token.charCodeAt(start + 1) !== 0x23) return false;
    const hex = lower(token.charCodeAt(start + 2)) === 0x78;
    const digits = start + (hex ? 3 : 2);
    const terminator = token.indexOf(';', digits);
    const isDigit = hex ? isHexDigit : isDecimalDigit;
    if (terminator === -1) return start === 0 && everyUnit(token, digits, token.length, isDigit);
    if (!everyUnit(token, digits, terminator, isDigit)) return false;
    start = terminator + 1;
  }
  return true;
}

/** Recognize a notation-shaped token for the advisory without decoding or range-checking it. */
function looksLikeCodePointToken(token: string): boolean {
  const first = token.charCodeAt(0);
  const second = token.charCodeAt(1);
  if (isUPlusToken(token) || (first === 0x30 && lower(second) === 0x78)) {
    return everyUnit(token, 2, token.length, isHexDigit);
  }
  if (hasBackslashU(token, 0)) return looksLikeBackslashEscape(token);
  if (first === 0x26 && second === 0x23) return looksLikeNumericReference(token);
  if (everyUnit(token, 0, token.length, isDecimalDigit)) return true;
  // Bare hex must contain both a digit and a letter, so words like "cafe" stay silent.
  if (token.length < 4 || token.length > MAX_HEX_DIGITS) return false;
  if (!everyUnit(token, 0, token.length, isHexDigit)) return false;
  for (let i = 0; i < token.length; i++) {
    if (isDecimalDigit(token.charCodeAt(i))) return true;
  }
  return false;
}

/** Reads every token as a code point; one malformed or out-of-range token fails the whole call. */
function readTokens(tokens: readonly string[], by: 'code_point' | 'decimal'): number[] {
  if (tokens.length === 0) {
    throw validationError(
      `by "${by}" needs at least one token; the query holds only spaces or commas.`,
      { reason: 'invalid_code_point' },
    );
  }
  return tokens.map((token, i) => {
    const n = i + 1;
    const value = by === 'code_point' ? hexTokenValue(token) : decimalTokenValue(token);
    if (value === null) {
      throw validationError(
        `Token ${n} (${escapeCallerToken(token)}) ${unreadableReason(token, by)}.`,
        { reason: 'invalid_code_point', token: n },
      );
    }
    if (value > MAX_CODE_POINT) {
      throw validationError(
        `Token ${n} (${escapeCallerToken(token)}) is ${value}, above 1114111 (U+10FFFF), the largest code point.`,
        { reason: 'invalid_code_point', token: n },
      );
    }
    return value;
  });
}

/**
 * Reads `query` into the code points it names. Throws a `ValidationError` with reason
 * `invalid_code_point` (and the 1-based `token` when one is at fault) for malformed notation, a
 * query holding no tokens, or a value above U+10FFFF. Needs no tables.
 */
export function parseQuery(query: string, by: Exclude<LookupMode, 'name'>): ParsedQuery {
  switch (by) {
    case 'text':
      return { interpretedAs: 'text', codePoints: codePointsOf(query), notices: [] };
    case 'code_point':
    case 'decimal':
      return { interpretedAs: by, codePoints: readTokens(splitTokens(query), by), notices: [] };
    case 'auto': {
      const tokens = splitTokens(query);
      if (isUPlusNotation(tokens)) {
        return {
          interpretedAs: 'code_point',
          codePoints: readTokens(tokens, 'code_point'),
          notices: [],
        };
      }
      return {
        interpretedAs: 'text',
        codePoints: codePointsOf(query),
        notices:
          tokens.length > 0 && tokens.every(looksLikeCodePointToken) ? [LITERAL_TEXT_NOTICE] : [],
      };
    }
  }
}

// --- Record building ---

const utf16Length = (codePoint: number) => (codePoint < 0x10000 ? 1 : 2);
const hex2 = (byte: number) => byte.toString(16).toUpperCase().padStart(2, '0');
const notation = (codePoint: number) => `U+${codePointHex(codePoint)}`;

/** Unicode basic type from General_Category, with Noncharacter_Code_Point splitting Cn. */
function codePointType({ generalCategory, noncharacter }: CodePointProperties): CodePointType {
  switch (generalCategory) {
    case 'Cc':
      return 'control';
    case 'Cf':
    case 'Zl':
    case 'Zp':
      return 'format';
    case 'Co':
      return 'private_use';
    case 'Cs':
      return 'surrogate';
    case 'Cn':
      return noncharacter ? 'noncharacter' : 'reserved';
    default:
      return 'graphic';
  }
}

/** `<control-0009>` and kin; only types that carry no Name have a label. */
function codePointLabel(type: CodePointType, codePoint: number): string {
  const prefix = LABEL_PREFIXES[type];
  if (prefix === undefined) {
    throw new Error(`${notation(codePoint)} is ${type} but the bundled tables give it no name.`);
  }
  return `<${prefix}-${codePointHex(codePoint)}>`;
}

/** Default_Ignorable ∪ White_Space ∪ Cc, minus TAB, LF, CR, and SPACE. */
function isInvisible(codePoint: number, properties: CodePointProperties): boolean {
  return (
    (properties.defaultIgnorable || properties.whiteSpace || properties.generalCategory === 'Cc') &&
    !VISIBLE_SEPARATORS.has(codePoint)
  );
}

/** UTF-8 bytes by the standard bit layout; null for a surrogate, which UTF-8 cannot encode. */
function utf8Bytes(codePoint: number): number[] | null {
  if (codePoint >= 0xd800 && codePoint <= 0xdfff) return null;
  if (codePoint < 0x80) return [codePoint];
  const tail = (shift: number) => 0x80 | ((codePoint >> shift) & 0x3f);
  if (codePoint < 0x800) return [0xc0 | (codePoint >> 6), tail(0)];
  if (codePoint < 0x10000) return [0xe0 | (codePoint >> 12), tail(6), tail(0)];
  return [0xf0 | (codePoint >> 18), tail(12), tail(6), tail(0)];
}

/** UTF-16 code units as 4-digit uppercase hex separated by a space; a surrogate is its own unit. */
function utf16Hex(codePoint: number): string {
  if (codePoint < 0x10000) return codePointHex(codePoint);
  const offset = codePoint - 0x10000;
  return `${codePointHex(0xd800 + (offset >> 10))} ${codePointHex(0xdc00 + (offset & 0x3ff))}`;
}

function normalizationStrings(forms: NormalizationForms): NormalizationStrings {
  return {
    nfc: forms.nfc.map(notation),
    nfd: forms.nfd.map(notation),
    nfkc: forms.nfkc.map(notation),
    nfkd: forms.nfkd.map(notation),
  };
}

export class UnicodeService {
  readonly #tables: UnicodeTables;

  constructor(tables: UnicodeTables) {
    this.#tables = tables;
  }

  /** Resolve names only on request. Auto still inspects literal text even on an exact name. */
  lookup({
    query,
    by,
    offset,
    limit,
    records,
  }: {
    query: string;
    by: LookupMode;
    offset: number;
    limit: number;
    records: RecordMode;
  }) {
    const parsed: ParsedQuery =
      by === 'name'
        ? { codePoints: this.#tables.findByName(query), interpretedAs: 'name', notices: [] }
        : parseQuery(query, by);
    if (
      by === 'auto' &&
      parsed.interpretedAs === 'text' &&
      !parsed.notices.length &&
      this.#tables.suggestsName(query)
    ) {
      parsed.notices.push(
        'Inspected as literal text. Pass by "name" to look up the character with this Unicode name or alias.',
      );
    }
    const page = this.inspect(
      parsed.codePoints,
      offset,
      limit,
      records,
      parsed.interpretedAs === 'name',
    );
    return {
      ...page,
      interpretedAs: parsed.interpretedAs,
      notices: [...parsed.notices, ...page.notices],
    };
  }

  /** Summarize the full sequence and materialize only the selected page. Name hits stand alone. */
  inspect(
    codePoints: readonly number[],
    offset: number,
    limit: number,
    selection: RecordMode = 'all',
    independent = false,
  ): InspectResult {
    const total = codePoints.length;
    const pageSize = Math.min(limit, PAGE_CAP);
    const notices: string[] = [];
    if (limit > PAGE_CAP) {
      notices.push(
        `limit ${limit} exceeds the cap of ${PAGE_CAP}; this page holds at most ${PAGE_CAP} code points.`,
      );
    }
    const clusters = independent ? null : assignClusterIndices(codePoints, this.#tables);
    const records: CodePointRecord[] = [];
    const invisibleIndices: number[] = [];
    const bidiControlIndices: number[] = [];
    const nfkcChangedIndices: number[] = [];
    const asciiLookalikeIndices: number[] = [];
    const scripts = new Set<string>();
    let selected = 0;
    let utf16Total = 0;
    let utf8Total: number | null = 0;

    for (const [index, codePoint] of codePoints.entries()) {
      const properties = this.#tables.properties(codePoint);
      const invisible = isInvisible(codePoint, properties);
      const changed = this.#tables.hasNfkcChange(codePoint);
      const prototype = this.#tables.asciiLookalike(codePoint);
      if (properties.script !== 'Common' && properties.script !== 'Inherited')
        scripts.add(properties.script);
      if (prototype !== null) asciiLookalikeIndices.push(index);
      if (invisible) invisibleIndices.push(index);
      if (properties.bidiControl) bidiControlIndices.push(index);
      if (changed) nfkcChangedIndices.push(index);
      const include = selection === 'all' || invisible || properties.bidiControl || changed;
      if (include && selected >= offset && records.length < pageSize) {
        const clusterIndex = clusters === null ? index : clusters[index];
        if (clusterIndex === undefined) {
          throw new Error(`The grapheme segmenter assigned no cluster to code point ${index}.`);
        }
        records.push(
          this.#record(codePoint, properties, index, utf16Total, clusterIndex, prototype),
        );
      }
      if (include) selected++;
      utf16Total += utf16Length(codePoint);
      const bytes = utf8Bytes(codePoint);
      utf8Total = bytes === null || utf8Total === null ? null : utf8Total + bytes.length;
    }

    if (selection === 'flagged' && selected === 0) {
      notices.push('No flagged code points. Pass records "all" to inspect every code point.');
    } else if (offset >= selected) {
      notices.push(
        selection === 'flagged'
          ? `offset ${offset} is past the ${selected} flagged code point(s). Pass offset 0 to start from the beginning.`
          : `offset ${offset} is past the last code point (index ${total - 1}); pass offset 0 to start from the beginning.`,
      );
    }
    const truncated = offset + records.length < selected;
    return {
      summary: {
        code_point_count: total,
        grapheme_cluster_count: clusters === null ? total : (clusters.at(-1) ?? -1) + 1,
        ascii_lookalike_indices: asciiLookalikeIndices,
        scripts: [...scripts],
        utf16_length: utf16Total,
        utf8_length: utf8Total,
        // Only a surrogate makes the UTF-8 length null, and only a surrogate makes text ill-formed.
        well_formed: utf8Total !== null,
        invisible_indices: invisibleIndices,
        bidi_control_indices: bidiControlIndices,
        nfkc_changed_indices: nfkcChangedIndices,
      },
      codePoints: records,
      truncated,
      nextOffset: truncated ? offset + records.length : null,
      notices,
    };
  }

  #record(
    codePoint: number,
    properties: CodePointProperties,
    index: number,
    utf16Offset: number,
    clusterIndex: number,
    prototype: string | null,
  ): CodePointRecord {
    const tables = this.#tables;
    const type = codePointType(properties);
    const name = tables.name(codePoint);
    return {
      index,
      utf16_offset: utf16Offset,
      cluster_index: clusterIndex,
      code_point: notation(codePoint),
      char: isDisplaySafe(type, properties) ? String.fromCodePoint(codePoint) : null,
      decimal: codePoint,
      name,
      label: name === null ? codePointLabel(type, codePoint) : null,
      aliases: tables.aliases(codePoint),
      ascii_lookalike: prototype,
      category: properties.generalCategory,
      category_name: tables.categoryName(properties.generalCategory),
      code_point_type: type,
      block: tables.block(codePoint),
      script: properties.script,
      is_whitespace: properties.whiteSpace,
      is_default_ignorable: properties.defaultIgnorable,
      is_bidi_control: properties.bidiControl,
      is_invisible: isInvisible(codePoint, properties),
      utf8: utf8Bytes(codePoint)?.map(hex2).join(' ') ?? null,
      utf16: utf16Hex(codePoint),
      normalization: normalizationStrings(tables.normalization(codePoint)),
    };
  }
}

// --- Init/accessor pattern ---

let _service: UnicodeService | undefined;

/** Decodes the bundled Unicode tables once; throws on a malformed table. Call from setup(). */
export function initUnicodeService(): void {
  _service = new UnicodeService(loadUnicodeTables());
}

export function getUnicodeService(): UnicodeService {
  if (!_service) {
    throw new Error('UnicodeService not initialized — call initUnicodeService() in setup()');
  }
  return _service;
}
