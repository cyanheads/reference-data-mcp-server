/**
 * @fileoverview MIME type service — lookup by type string or file extension.
 * @module services/mime/mime-service
 */

import type { Context } from '@cyanheads/mcp-ts-core';
import mimeDb from 'mime-db';
import { deprecatedTypes, MEDIA_TYPES_DATE } from '../../data/media-types.js';
import { readPackageVersion } from '../package-version.js';

/** Both inputs to extension resolution and registration status. */
export const DATASET_VERSION = `mime-db ${readPackageVersion('mime-db')}, IANA media types retrieved ${MEDIA_TYPES_DATE}`;

/** File extensions from the individual registrations at https://www.iana.org/assignments/media-types/. */
const extensionRegistrations = new Map<string, string[]>([
  ['application/yaml', ['yaml', 'yml']],
  ['audio/flac', ['flac']],
  ['video/matroska', ['mkv']],
  ['audio/matroska', ['mka']],
  ['video/matroska-3d', ['mk3d']],
  ['application/vnd.microsoft.portable-executable', ['exe', 'dll']],
  ['application/vnd.debian.binary-package', ['deb', 'udeb']],
  ['application/vnd.jupyter', ['ipynb']],
  ['application/zstd', ['zst']],
  ['application/cbor', ['cbor']],
  ['application/vnd.apache.parquet', ['parquet']],
  // IANA explicitly calls .db ambiguous.
  ['application/vnd.sqlite3', ['sqlite', 'sqlite3']],
  ['application/vnd.apache.arrow.file', ['arrow']],
  ['application/geopackage+sqlite3', ['gpkg']],
  ['application/sarif+json', ['sarif', 'sarif.json']],
]);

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
  alternatives?: Array<{ type: string; source: string | null; deprecated: boolean }>;
  compressible: boolean | null;
  deprecated: boolean;
  extensions: string[];
  replaced_by: string | null;
  source: string | null;
  type: string;
}

export class MimeService {
  private readonly entries = new Map(Object.entries(mimeDb));
  private readonly byExtension = new Map<string, string[]>();

  constructor() {
    for (const [type, replacement] of deprecatedTypes) {
      if (!this.entries.has(type)) this.entries.set(type, { source: 'iana' });
      if (replacement && !this.entries.has(replacement))
        this.entries.set(replacement, { source: 'iana' });
    }
    const compressibility = new Map<string, boolean>();
    for (const [type, { extensions, compressible }] of Object.entries(mimeDb)) {
      // octet-stream is a catch-all label, so its value says nothing about one format.
      if (compressible === undefined || type === 'application/octet-stream') continue;
      for (const ext of extensions ?? []) compressibility.set(ext, compressible);
    }
    for (const [type, extensions] of extensionRegistrations) {
      const entry = this.entries.get(type);
      // The format is the same under its older type, so a value recorded there still applies.
      const compressible =
        entry?.compressible ??
        extensions.map((ext) => compressibility.get(ext)).find((known) => known !== undefined);
      this.entries.set(type, {
        ...entry,
        ...(compressible !== undefined && { compressible }),
        source: 'iana',
        extensions: [...new Set([...(entry?.extensions ?? []), ...extensions])],
      });
    }
    for (const [type, info] of this.entries) {
      for (const ext of info.extensions ?? []) {
        const existing = this.byExtension.get(ext) ?? [];
        existing.push(type);
        this.byExtension.set(ext, existing);
      }
    }
    for (const types of this.byExtension.values()) {
      types.sort((a, b) => {
        const diff =
          mimeScore(b, this.entries.get(b)?.source) - mimeScore(a, this.entries.get(a)?.source);
        return diff !== 0 ? diff : a < b ? -1 : a > b ? 1 : 0;
      });
    }
  }

  lookup(query: string, ctx: Context): MimeResult | undefined {
    ctx.log.debug('MIME lookup', { query });
    const trimmed = query.trim().toLowerCase();
    const normalized = trimmed.startsWith('.') ? trimmed.slice(1) : trimmed;
    const direct = normalized.includes('/');
    const candidates = direct ? undefined : this.byExtension.get(normalized);
    const type = direct ? normalized.split(';', 1)[0]?.trim() : candidates?.[0];
    if (!type) return;
    const info = this.entries.get(type);
    if (!info) return;

    const result: MimeResult = {
      type,
      extensions: [...(info.extensions ?? [])],
      compressible: info.compressible ?? null,
      source: info.source ?? null,
      deprecated: deprecatedTypes.has(type),
      replaced_by: deprecatedTypes.get(type) ?? null,
    };
    if (candidates && candidates.length > 1) {
      result.alternatives = candidates.slice(1).map((name) => ({
        type: name,
        source: this.entries.get(name)?.source ?? null,
        deprecated: deprecatedTypes.has(name),
      }));
    }
    return result;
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
