/**
 * @fileoverview Tests for the ref_mime_type tool.
 * @module tests/tools/ref-mime-type.tool.test
 */

import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { refMimeType } from '@/mcp-server/tools/definitions/ref-mime-type.tool.js';
import { initMimeService, mimeScore } from '@/services/mime/mime-service.js';
import { expectText } from '../test-helpers.js';

beforeAll(() => {
  initMimeService();
});

describe('refMimeType', () => {
  it.each([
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
    ['application/vnd.sqlite3', ['sqlite', 'sqlite3']],
    ['application/vnd.apache.arrow.file', ['arrow']],
    ['application/geopackage+sqlite3', ['gpkg']],
    ['application/sarif+json', ['sarif', 'sarif.json']],
  ] as const)('uses the IANA extensions for %s in both directions', async (type, extensions) => {
    for (const query of [
      `${type}; charset=utf-8`,
      ...extensions.map((ext) => ` .${ext.toUpperCase()} `),
    ]) {
      const result = await runToolContract(refMimeType, { query });
      expect(result.structuredContent).toMatchObject({
        type,
        extensions,
        source: 'iana',
        deprecated: false,
        replaced_by: null,
      });
      const text = expectText(result.content);
      expect(text).toContain(type);
      for (const ext of extensions) expect(text).toContain(`.${ext}`);
    }
  });

  it.each([
    ['application/font-woff', 'font/woff'],
    ['application/javascript', 'text/javascript'],
    ['text/ecmascript', 'text/javascript'],
    ['application/vnd.geo+json', 'application/geo+json'],
    ['application/vnd.ibm.afplinedata', 'application/vnd.afpc.afplinedata'],
    ['image/x-emf', 'image/emf'],
    ['message/s-http', null],
    ['image/hsj2', null],
  ] as const)('reports IANA deprecation for %s', async (type, replaced_by) => {
    const result = await runToolContract(refMimeType, { query: type.toUpperCase() });
    expect(result.structuredContent).toMatchObject({ type, deprecated: true, replaced_by });
    const [first] = expectText(result.content).split('\n');
    expect(first).toContain(replaced_by ?? 'no replacement');
    expect(first).toContain('deprecated');
  });

  it.each([
    ['.yaml', true, 'Yes'],
    ['.yml', true, 'Yes'],
    ['.ipynb', true, 'Yes'],
    ['.mkv', false, 'No'],
    ['.mk3d', false, 'No'],
    ['.flac', null, 'Unknown'],
    ['.exe', null, 'Unknown'],
    ['.deb', null, 'Unknown'],
    ['.zst', null, 'Unknown'],
  ] as const)(
    'keeps the known compressibility of %s under its registered type',
    async (query, compressible, label) => {
      const result = await runToolContract(refMimeType, { query });
      expect(result.structuredContent).toMatchObject({ source: 'iana', compressible });
      expect(expectText(result.content)).toContain(`**Compressible:** ${label}`);
    },
  );

  it('distinguishes old alternatives from current and unregistered types', async () => {
    const js = await runToolContract(refMimeType, { query: '.js' });
    expect(js.structuredContent).toMatchObject({
      type: 'text/javascript',
      deprecated: false,
      alternatives: [{ type: 'application/javascript', deprecated: true }],
    });
    expect(expectText(js.content)).toMatch(/application\/javascript.*deprecated/);
    const mks = await runToolContract(refMimeType, { query: '.mks' });
    expect(mks.structuredContent).toMatchObject({
      type: 'video/x-matroska',
      deprecated: false,
      replaced_by: null,
    });
    const db = await runToolContract(refMimeType, { query: '.db' });
    expect(db.structuredContent).toMatchObject({ error: { data: { reason: 'no_match' } } });
    const sarif = await runToolContract(refMimeType, { query: '.sarif.json' });
    expect(sarif.structuredContent).toMatchObject({ compressible: true });
  });

  it('looks up application/json by type string', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: 'application/json' });
    const result = await refMimeType.handler(input, ctx);
    expect(result.type).toBe('application/json');
    expect(result.compressible).toBe(true);
    expect(result.extensions).toContain('json');
    expect(result.source).toBeTruthy();
  });

  it('looks up by file extension with leading dot', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: '.json' });
    const result = await refMimeType.handler(input, ctx);
    expect(result.type).toBe('application/json');
    expect(result.extensions).toContain('json');
  });

  it('looks up by file extension without dot', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: 'html' });
    const result = await refMimeType.handler(input, ctx);
    expect(result.type).toContain('html');
    expect(result.compressible).toBe(true);
  });

  it('resolves .jpg to image/jpeg', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: '.jpg' });
    const result = await refMimeType.handler(input, ctx);
    expect(result.type).toBe('image/jpeg');
  });

  it('looks up image/png', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: 'image/png' });
    const result = await refMimeType.handler(input, ctx);
    expect(result.type).toBe('image/png');
    expect(result.compressible).toBe(false);
    expect(result.extensions).toContain('png');
  });

  it('handles sparse payload — type with no extensions', async () => {
    // Some MIME types have no registered extensions
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: 'application/octet-stream' });
    const result = await refMimeType.handler(input, ctx);
    expect(result.type).toBe('application/octet-stream');
    expect(result.extensions).toBeInstanceOf(Array);
    // compressible may be null for octet-stream
    expect(typeof result.compressible === 'boolean' || result.compressible === null).toBe(true);
  });

  it('strips MIME parameters and resolves the base type', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: 'text/plain; charset=utf-8' });
    const result = await refMimeType.handler(input, ctx);
    expect(result.type).toBe('text/plain');
  });

  it('strips MIME parameters for application/json', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: 'application/json; charset=utf-8' });
    const result = await refMimeType.handler(input, ctx);
    expect(result.type).toBe('application/json');
  });

  it('throws for unknown MIME type', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: 'application/xyzzy-nonexistent-9999' });
    expect(() => refMimeType.handler(input, ctx)).toThrow(/not found/i);
  });

  it('throws for unknown extension', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    const input = refMimeType.input.parse({ query: '.xyzzy_unknown_ext' });
    expect(() => refMimeType.handler(input, ctx)).toThrow(/No MIME type found/);
  });

  it('returns alternatives for extension with multiple types', async () => {
    const ctx = createMockContext({ errors: refMimeType.errors });
    // .ts maps to video/mp2t (IANA) — may have alternatives depending on mime-db
    const input = refMimeType.input.parse({ query: '.ts' });
    const result = await refMimeType.handler(input, ctx);
    expect(result.type).toBeTruthy();
    // alternatives is optional — just verify it's an array when present
    if (result.alternatives) {
      expect(Array.isArray(result.alternatives)).toBe(true);
    }
  });

  it('formats output with type, extensions, and compressible', () => {
    const output = {
      type: 'application/json',
      deprecated: false,
      replaced_by: null,
      extensions: ['json'],
      compressible: true,
      source: 'iana',
      dataset_version: 'mime-db 1.54.0',
    };
    const blocks = refMimeType.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('application/json');
    expect(text).toContain('.json');
    expect(text).toContain('Yes');
    expect(text).toContain('iana');
    expect(text).toContain('**Dataset:** mime-db 1.54.0');
  });

  it('formats null compressible as Unknown', () => {
    const output = {
      type: 'application/octet-stream',
      deprecated: false,
      replaced_by: null,
      extensions: ['bin'],
      compressible: null,
      source: 'iana',
      dataset_version: 'mime-db 1.54.0',
    };
    const blocks = refMimeType.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('Unknown');
  });

  it('formats alternatives when present', () => {
    const output = {
      type: 'text/javascript',
      deprecated: false,
      replaced_by: null,
      extensions: ['js'],
      compressible: true,
      source: 'iana',
      alternatives: [{ type: 'application/javascript', source: 'iana', deprecated: true }],
      dataset_version: 'mime-db 1.54.0',
    };
    const blocks = refMimeType.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('Alternative types');
    expect(text).toContain('application/javascript');
  });

  it.each([
    ['.mp4', 'video/mp4', 'iana', ['application/mp4']],
    ['.mp3', 'audio/mpeg', 'iana', ['audio/mp3']],
    ['.zip', 'application/zip', 'iana', ['application/x-zip-compressed']],
    ['.js', 'text/javascript', 'iana', ['application/javascript']],
    ['.dmg', 'application/x-apple-diskimage', 'apache', ['application/octet-stream']],
  ])(
    'ranks canonical primary type and alternatives for %s -> %s',
    async (query, expectedType, expectedSource, expectedAlts) => {
      const result = await runToolContract(refMimeType, { query });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        type: expectedType,
        source: expectedSource,
      });
      const structured = result.structuredContent as {
        alternatives?: Array<{ type: string; source: string | null }>;
      };
      expect(structured.alternatives?.map((a) => a.type)).toEqual(expectedAlts);
      const text = expectText(result.content);
      expect(text).toContain(`**Type:** ${expectedType}`);
      for (const alt of expectedAlts) {
        expect(text).toContain(alt);
      }
    },
  );

  it.each([
    ['.jpg', 'image/jpeg'],
    ['.xml', 'application/xml'],
    ['.rtf', 'application/rtf'],
    ['.wav', 'audio/wav'],
    ['.json', 'application/json'],
    ['.html', 'text/html'],
    ['.css', 'text/css'],
    ['.svg', 'image/svg+xml'],
    ['.pdf', 'application/pdf'],
    ['.webp', 'image/webp'],
    ['.wasm', 'application/wasm'],
    ['.ts', 'video/mp2t'],
    ['.md', 'text/markdown'],
    ['.ico', 'image/vnd.microsoft.icon'],
  ])(
    'preserves canonical resolution for control extension %s -> %s',
    async (query, expectedType) => {
      const result = await runToolContract(refMimeType, { query });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({ type: expectedType });
    },
  );

  it('orders multi-type alternatives descending by mimeScore (wav, exe, prc)', async () => {
    const wav = await runToolContract(refMimeType, { query: '.wav' });
    expect(wav.structuredContent).toMatchObject({
      type: 'audio/wav',
      alternatives: [
        { type: 'audio/wave', source: null },
        { type: 'audio/x-wav', source: 'apache' },
      ],
    });

    const exe = await runToolContract(refMimeType, { query: '.exe' });
    expect(exe.structuredContent).toMatchObject({
      type: 'application/vnd.microsoft.portable-executable',
      alternatives: [
        { type: 'application/x-msdos-program', source: null },
        { type: 'application/x-msdownload', source: 'apache' },
        { type: 'application/octet-stream', source: 'iana' },
      ],
    });

    const prc = await runToolContract(refMimeType, { query: '.prc' });
    expect(prc.structuredContent).toMatchObject({
      type: 'model/prc',
      alternatives: [
        { type: 'application/x-mobipocket-ebook', source: 'apache' },
        { type: 'application/x-pilot', source: 'nginx' },
      ],
    });
  });

  it('computes mimeScore across facets, sources, top-level types, octet-stream, and length tie-breaker', () => {
    expect(mimeScore('application/octet-stream', 'iana')).toBe(0);
    // Facets: prs. (100) < x- (200) < x. (300) < vnd. (400) < standard (900)
    expect(mimeScore('application/prs.a', 'iana')).toBeCloseTo(100 + 40 + 1 + (1 - 17 / 100));
    expect(mimeScore('application/x-a', 'iana')).toBeCloseTo(200 + 40 + 1 + (1 - 15 / 100));
    expect(mimeScore('application/x.a', 'iana')).toBeCloseTo(300 + 40 + 1 + (1 - 15 / 100));
    expect(mimeScore('application/vnd.a', 'iana')).toBeCloseTo(400 + 40 + 1 + (1 - 17 / 100));
    expect(mimeScore('application/a', 'iana')).toBeCloseTo(900 + 40 + 1 + (1 - 13 / 100));
    // Sources: nginx (10) < apache (20) < unset (30) < iana (40)
    expect(mimeScore('text/a', 'nginx')).toBeCloseTo(900 + 10 + 0 + (1 - 6 / 100));
    expect(mimeScore('text/a', 'apache')).toBeCloseTo(900 + 20 + 0 + (1 - 6 / 100));
    expect(mimeScore('text/a', undefined)).toBeCloseTo(900 + 30 + 0 + (1 - 6 / 100));
    expect(mimeScore('text/a', 'iana')).toBeCloseTo(900 + 40 + 0 + (1 - 6 / 100));
    // Types: other (0) < application (1) < font/audio (2) < video (3)
    expect(mimeScore('font/a', 'iana')).toBeCloseTo(900 + 40 + 2 + (1 - 6 / 100));
    expect(mimeScore('audio/a', 'iana')).toBeCloseTo(900 + 40 + 2 + (1 - 7 / 100));
    expect(mimeScore('video/a', 'iana')).toBeCloseTo(900 + 40 + 3 + (1 - 7 / 100));
    // Shorter type wins on identical facet/source/type
    expect(mimeScore('audio/wav')).toBeGreaterThan(mimeScore('audio/wave'));
  });

  it('exposes dataset_version on structuredContent and content (#71)', async () => {
    const result = await runToolContract(refMimeType, { query: 'application/json' });
    expect(result.isError).toBeFalsy();
    const sc = result.structuredContent as { dataset_version?: string };
    expect(sc.dataset_version).toMatch(/^mime-db \d+\.\d+\.\d+/);
    expect(expectText(result.content)).toContain(`**Dataset:** ${sc.dataset_version}`);
  });
});
