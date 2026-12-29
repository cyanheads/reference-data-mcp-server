/**
 * @fileoverview HTTP status code service — lookup by code or description keyword.
 * @module services/http-status/http-status-service
 */

import type { Context } from '@cyanheads/mcp-ts-core';
import type { HttpRegistryStatus, HttpStatusCode } from '../../data/http-status-codes.js';
import { DATASET_VERSION, httpStatusCodes } from '../../data/http-status-codes.js';

export type { HttpRegistryStatus, HttpStatusCode };
export { DATASET_VERSION };

export interface HttpStatusResult {
  alternatives?: Array<{ code: number; reason_phrase: string; category: string }>;
  cacheable: boolean;
  category: string;
  code: number;
  description: string;
  reason_phrase: string;
  registry_status: HttpRegistryStatus;
  rfc: string;
  rfc_section: string | null;
}

// RFC 1945, 2616 (headings and the section 6.1.1 list), 4918 and 7231 phrases, plus common names for 429.
const aliases = new Map<number, string[]>([
  [302, ['Moved Temporarily']],
  [408, ['Request Time-out']],
  [413, ['Payload Too Large', 'Request Entity Too Large']],
  [414, ['Request-URI Too Long', 'Request-URI Too Large']],
  [416, ['Requested Range Not Satisfiable']],
  [422, ['Unprocessable Entity']],
  [429, ['rate limit', 'rate limited', 'rate limiting', 'rate limit exceeded']],
  [504, ['Gateway Time-out']],
]);

function searchKey(text: string): string {
  return text
    .toLowerCase()
    .replaceAll(/[‘’]/g, "'")
    .replaceAll(/[\s_\p{Dash_Punctuation}]+/gu, ' ')
    .trim();
}

const entries = httpStatusCodes.map((status) => ({
  status,
  phrase: searchKey(status.reason_phrase),
  names: (aliases.get(status.code) ?? []).map(searchKey),
  description: searchKey(status.description),
  category: searchKey(status.category),
}));

function exactName(entry: (typeof entries)[number], key: string): boolean {
  return entry.phrase === key || entry.names.includes(key);
}

export class HttpStatusService {
  private readonly byCode = new Map(entries.map((entry) => [entry.status.code, entry]));

  lookup(query: string | number, ctx: Context): HttpStatusResult | undefined {
    ctx.log.debug('HTTP status lookup', { query });
    const text = String(query).trim();
    if (typeof query === 'number' || /^\d+$/.test(text)) {
      const status = this.getByCode(Number(text));
      return status && { ...status };
    }

    // Parse the code before folding punctuation. A pasted phrase must agree with its code.
    const line = /^(?:HTTP(?:\/\d(?:\.\d)?)?\s+)?(\d{3})(?:\s+(\S.*))?$/iu.exec(text);
    if (line) {
      const entry = this.byCode.get(Number(line[1]));
      if (!entry || (line[2] !== undefined && !exactName(entry, searchKey(line[2])))) return;
      return { ...entry.status };
    }

    const key = searchKey(text);
    if (!key) return;
    // Each row enters only its strongest tier. The registry is in code order.
    const exact: HttpStatusCode[] = [];
    const phrases: HttpStatusCode[] = [];
    const descriptions: HttpStatusCode[] = [];
    const categories: HttpStatusCode[] = [];
    for (const entry of entries) {
      if (exactName(entry, key)) exact.push(entry.status);
      else if (entry.phrase.includes(key)) phrases.push(entry.status);
      else if (entry.description.includes(key)) descriptions.push(entry.status);
      else if (entry.category.includes(key)) categories.push(entry.status);
    }
    const matches = [...exact, ...phrases, ...descriptions, ...categories];

    const primary = matches[0];
    if (!primary) return;

    const altMatches = matches.slice(1).map((s) => ({
      code: s.code,
      reason_phrase: s.reason_phrase,
      category: s.category,
    }));

    const result: HttpStatusResult = { ...primary };
    if (altMatches.length > 0) result.alternatives = altMatches;
    return result;
  }

  getByCode(code: number): HttpStatusCode | undefined {
    return this.byCode.get(code)?.status;
  }
}

// --- Init/accessor pattern ---

let _service: HttpStatusService | undefined;

export function initHttpStatusService(): void {
  _service = new HttpStatusService();
}

export function getHttpStatusService(): HttpStatusService {
  if (!_service)
    throw new Error('HttpStatusService not initialized — call initHttpStatusService() in setup()');
  return _service;
}
