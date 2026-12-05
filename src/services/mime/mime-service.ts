/**
 * @fileoverview MIME type service — lookup by type string or file extension.
 * @module services/mime/mime-service
 */

import type { Context } from '@cyanheads/mcp-ts-core';
import mimeDb from 'mime-db';
import { readPackageVersion } from '../package-version.js';

/** Version of the bundled `mime-db` dataset. */
export const DATASET_VERSION = `mime-db ${readPackageVersion('mime-db')}`;

type MimeEntry = { extensions?: string[]; compressible?: boolean; source?: string };
const db = mimeDb as Record<string, MimeEntry>;

function facetScore(subtype: string): number {
  if (subtype.startsWith('prs.')) return 100;
  if (subtype.startsWith('x-')) return 200;
  if (subtype.startsWith('x.')) return 300;
  if (subtype.startsWith('vnd.')) return 400;
  return 900;
}

function sourceScore(source: string | undefined): number {
  switch (source) {
    case 'nginx':
      return 10;
    case 'apache':
      return 20;
    case 'iana':
      return 40;
    default:
      return 30;
  }
}

function typeScore(type: string): number {
  switch (type) {
    case 'application':
      return 1;
    case 'font':
    case 'audio':
      return 2;
    case 'video':
      return 3;
    default:
      return 0;
  }
}

/**
 * Scores a MIME type candidate using the jshttp/mime-types `mimeScore` algorithm:
 * `application/octet-stream` scores `0`; otherwise RFC 6838 facet + source + top-level type +
 * length tie-breaker (`1 - type.length / 100`). Higher scores win as canonical.
 */
export function mimeScore(mimeType: string, source?: string): number {
  if (mimeType === 'application/octet-stream') return 0;
  const slash = mimeType.indexOf('/');
  const type = slash === -1 ? mimeType : mimeType.slice(0, slash);
  const subtype = slash === -1 ? '' : mimeType.slice(slash + 1);
  return facetScore(subtype) + sourceScore(source) + typeScore(type) + (1 - mimeType.length / 100);
}

export interface MimeResult {
  alternatives?: Array<{ type: string; source: string | null }>;
  compressible: boolean | null;
  extensions: string[];
  source: string | null;
  type: string;
}

export class MimeService {
  private readonly byExtension: Map<string, string[]>; // ext → [mime types]

  constructor() {
    this.byExtension = new Map();
    for (const [type, info] of Object.entries(db)) {
      for (const ext of info.extensions ?? []) {
        const existing = this.byExtension.get(ext) ?? [];
        existing.push(type);
        this.byExtension.set(ext, existing);
      }
    }
    for (const types of this.byExtension.values()) {
      if (types.length > 1) {
        types.sort((a, b) => {
          const diff = mimeScore(b, db[b]?.source) - mimeScore(a, db[a]?.source);
          return diff !== 0 ? diff : a < b ? -1 : a > b ? 1 : 0;
        });
      }
    }
  }

  lookup(query: string, ctx: Context): MimeResult | undefined {
    ctx.log.debug('MIME lookup', { query });

    // Normalize: strip leading dot
    const normalized = query.startsWith('.') ? query.slice(1) : query;

    // Check if it looks like a MIME type (contains '/')
    if (normalized.includes('/')) {
      // Strip MIME parameters (e.g., "; charset=utf-8") before lookup — agents commonly
      // pass full Content-Type strings directly.
      const baseType = (normalized.split(';')[0] ?? normalized).trim().toLowerCase();
      const info = db[baseType];
      if (!info) return;
      return {
        type: baseType,
        extensions: info.extensions ?? [],
        compressible: info.compressible ?? null,
        source: info.source ?? null,
      };
    }

    // Extension lookup
    const ext = normalized.toLowerCase();
    const types = this.byExtension.get(ext);
    if (!types) return;

    const primary = types[0];
    if (!primary) return;
    const primaryInfo = db[primary];
    const alternatives = types.slice(1).map((t) => ({
      type: t,
      source: db[t]?.source ?? null,
    }));

    const mimeResult: MimeResult = {
      type: primary,
      extensions: primaryInfo?.extensions ?? [ext],
      compressible: primaryInfo?.compressible ?? null,
      source: primaryInfo?.source ?? null,
    };
    if (alternatives.length > 0) mimeResult.alternatives = alternatives;
    return mimeResult;
  }
}

// --- Init/accessor pattern ---

let _service: MimeService | undefined;

export function initMimeService(): void {
  _service = new MimeService();
}

export function getMimeService(): MimeService {
  if (!_service) throw new Error('MimeService not initialized — call initMimeService() in setup()');
  return _service;
}
