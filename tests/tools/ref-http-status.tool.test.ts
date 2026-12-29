/**
 * @fileoverview Tests for the ref_http_status tool.
 * @module tests/tools/ref-http-status.tool.test
 */

import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { httpStatusCodes } from '@/data/http-status-codes.js';
import { refHttpStatus } from '@/mcp-server/tools/definitions/ref-http-status.tool.js';
import { initHttpStatusService } from '@/services/http-status/http-status-service.js';
import { expectText } from '../test-helpers.js';

beforeAll(() => {
  initHttpStatusService();
});

describe('refHttpStatus', () => {
  it.each([
    ['rate limit', 429, [402]],
    ['redirect', 307, [308, 300, 301, 302, 303, 304, 305, 306]],
    [' server_error ', 500, [501, 502, 503, 504, 505, 506, 507, 508, 510, 511]],
  ] as const)('ranks %s by phrase, description and category', async (query, code, alternatives) => {
    const result = await runToolContract(refHttpStatus, { query });
    expect(result.structuredContent).toMatchObject({
      code,
      alternatives: alternatives.map((code) => ({ code })),
    });
    const text = expectText(result.content);
    expect(text).toMatch(new RegExp(`^# ${code} `));
    expect([...text.matchAll(/^- (\d+) /gm)].map((m) => Number(m[1]))).toEqual(alternatives);
  });

  it.each([
    ['Request Time-out', 408],
    ['HTTP/1.1 408 Request Time-out', 408],
    ['414 Request-URI Too Large', 414],
    ['HTTP/1.1 504 Gateway Time-out', 504],
    ['gateway time out', 504],
    ['Rate Limiting', 429],
    ['rate limited', 429],
    ['rate-limit exceeded', 429],
    ['Moved Temporarily', 302],
    ['payload_too_large', 413],
    ['Request Entity Too Large', 413],
    ['Request-URI Too Long', 414],
    ['Requested Range Not Satisfiable', 416],
    ['Unprocessable Entity', 422],
    ['404 Not Found', 404],
    ['HTTP 404', 404],
    [' HTTP/1.1 404 not-found ', 404],
    ['HTTP/2 422 Unprocessable Entity', 422],
    ['HTTP/3 200', 200],
    ['I’m a Teapot', 418],
    ['HTTP/1.0 302 Moved Temporarily', 302],
  ] as const)('recognizes %s', async (query, code) => {
    const result = await runToolContract(refHttpStatus, { query });
    expect(result.structuredContent).toMatchObject({ code });
    expect(expectText(result.content)).toContain(`# ${code} `);
  });

  it.each([
    '404 OK',
    'HTTP/1.1 400 Not Found',
    'HTTP/2 404.5',
    'HTTP 499',
    '520',
    ' —_ ',
    'HTTP 404 ---',
  ])('does not reinterpret %s as a successful status lookup', async (query) => {
    const result = await runToolContract(refHttpStatus, { query });
    expect(result.structuredContent).toMatchObject({
      error: { data: { reason: 'no_match', recovery: { hint: expect.any(String) } } },
    });
    expect(expectText(result.content)).toContain('no_match');
  });

  it.each([
    ['104', 'temporary', 'draft-ietf-httpbis-resumable-upload-05', null, '2027-11-13'],
    ['510', 'obsoleted', 'RFC 2774', '7', 'Historic'],
  ] as const)(
    'reports the registration of %s on both surfaces',
    async (query, registry_status, rfc, rfc_section, detail) => {
      const result = await runToolContract(refHttpStatus, { query });
      expect(result.structuredContent).toMatchObject({
        code: Number(query),
        registry_status,
        rfc,
        rfc_section,
        cacheable: false,
        description: expect.stringContaining(detail),
      });
      const text = expectText(result.content);
      for (const fact of [registry_status, rfc, detail]) expect(text).toContain(fact);
    },
  );

  it('looks up 404 by numeric code string', async () => {
    const ctx = createMockContext({ errors: refHttpStatus.errors });
    const input = refHttpStatus.input.parse({ query: '404' });
    const result = await refHttpStatus.handler(input, ctx);
    expect(result.code).toBe(404);
    expect(result.reason_phrase).toBe('Not Found');
    expect(result.category).toContain('4xx');
    expect(result.cacheable).toBe(true);
    expect(result.rfc).toBeTruthy();
  });

  it('looks up 200 OK', async () => {
    const ctx = createMockContext({ errors: refHttpStatus.errors });
    const input = refHttpStatus.input.parse({ query: '200' });
    const result = await refHttpStatus.handler(input, ctx);
    expect(result.code).toBe(200);
    expect(result.reason_phrase).toBe('OK');
    expect(result.category).toContain('2xx');
    expect(result.cacheable).toBe(true);
  });

  it('looks up 500 Internal Server Error', async () => {
    const ctx = createMockContext({ errors: refHttpStatus.errors });
    const input = refHttpStatus.input.parse({ query: '500' });
    const result = await refHttpStatus.handler(input, ctx);
    expect(result.code).toBe(500);
    expect(result.reason_phrase).toBe('Internal Server Error');
    expect(result.category).toContain('5xx');
    expect(result.cacheable).toBe(false);
  });

  it('keyword search returns primary match', async () => {
    const ctx = createMockContext({ errors: refHttpStatus.errors });
    const input = refHttpStatus.input.parse({ query: 'not found' });
    const result = await refHttpStatus.handler(input, ctx);
    expect(result.code).toBe(404);
    expect(result.reason_phrase).toBe('Not Found');
  });

  it('keyword search returns alternatives for broad terms', async () => {
    const ctx = createMockContext({ errors: refHttpStatus.errors });
    const input = refHttpStatus.input.parse({ query: 'redirect' });
    const result = await refHttpStatus.handler(input, ctx);
    expect(result.code).toBeGreaterThanOrEqual(300);
    expect(result.code).toBeLessThan(400);
    // Broad keyword may match several codes
    if (result.alternatives) {
      expect(result.alternatives).toBeInstanceOf(Array);
      expect(result.alternatives.every((a) => a.code > 0)).toBe(true);
    }
  });

  it('throws for unrecognized numeric code', async () => {
    const ctx = createMockContext({ errors: refHttpStatus.errors });
    const input = refHttpStatus.input.parse({ query: '999' });
    expect(() => refHttpStatus.handler(input, ctx)).toThrow(/not a registered IANA code|999/);
  });

  it('throws not-found for float query like "404.5" (does not silently match 404)', async () => {
    const ctx = createMockContext({ errors: refHttpStatus.errors });
    const input = refHttpStatus.input.parse({ query: '404.5' });
    expect(() => refHttpStatus.handler(input, ctx)).toThrow(/No HTTP status code matched/);
  });

  it('throws not-found for "200.0" (does not silently match 200)', async () => {
    const ctx = createMockContext({ errors: refHttpStatus.errors });
    const input = refHttpStatus.input.parse({ query: '200.0' });
    expect(() => refHttpStatus.handler(input, ctx)).toThrow(/No HTTP status code matched/);
  });

  it('throws for unrecognized keyword', async () => {
    const ctx = createMockContext({ errors: refHttpStatus.errors });
    const input = refHttpStatus.input.parse({ query: 'xyzzy_no_match_keyword' });
    expect(() => refHttpStatus.handler(input, ctx)).toThrow(/No HTTP status code matched/);
  });

  it('formats output with code, phrase, category, registry status, and RFC', () => {
    const output = {
      code: 404,
      reason_phrase: 'Not Found',
      description: 'The server cannot find the requested resource.',
      category: '4xx Client Error',
      registry_status: 'assigned' as const,
      cacheable: true,
      rfc: 'RFC 9110',
      rfc_section: '15.5.5',
      dataset_version: 'IANA HTTP Status Code Registry (2024)',
    };
    const blocks = refHttpStatus.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('404');
    expect(text).toContain('Not Found');
    expect(text).toContain('4xx Client Error');
    expect(text).toContain('**Registry status:** assigned');
    expect(text).toContain('RFC 9110');
    expect(text).toContain('15.5.5');
    expect(text).toContain('**Dataset:** IANA HTTP Status Code Registry (2024)');
  });

  it('formats alternatives when present', () => {
    const output = {
      code: 301,
      reason_phrase: 'Moved Permanently',
      description: 'The resource has moved.',
      category: '3xx Redirection',
      registry_status: 'assigned' as const,
      cacheable: true,
      rfc: 'RFC 9110',
      rfc_section: '15.4.2',
      alternatives: [
        { code: 302, reason_phrase: 'Found', category: '3xx Redirection' },
        { code: 308, reason_phrase: 'Permanent Redirect', category: '3xx Redirection' },
      ],
      dataset_version: 'IANA HTTP Status Code Registry (2024)',
    };
    const blocks = refHttpStatus.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('Other matches');
    expect(text).toContain('302');
    expect(text).toContain('Found');
    expect(text).toContain('308');
  });

  it.each([
    { code: '204', reason: 'No Content', cacheable: true },
    { code: '405', reason: 'Method Not Allowed', cacheable: true },
    { code: '304', reason: 'Not Modified', cacheable: false },
    { code: '226', reason: 'IM Used', cacheable: false },
  ])(
    'reports cacheable=$cacheable for $code ($reason) per RFC 9110 §15.1',
    async ({ code, cacheable }) => {
      const ctx = createMockContext({ errors: refHttpStatus.errors });
      const input = refHttpStatus.input.parse({ query: code });
      const result = await refHttpStatus.handler(input, ctx);
      expect(result.cacheable).toBe(cacheable);
    },
  );

  it('cacheable flags match the RFC 9110 §15.1 + RFC 7725 §3 heuristically-cacheable set exactly (#63)', () => {
    // The set the `cacheable` field encodes: statuses reusable by a cache with heuristic expiration
    // (12 codes in RFC 9110 §15.1 plus 451 in RFC 7725 §3).
    const heuristicallyCacheable = [
      200, 203, 204, 206, 300, 301, 308, 404, 405, 410, 414, 451, 501,
    ];
    const flagged = httpStatusCodes
      .filter((s) => s.cacheable)
      .map((s) => s.code)
      .sort((a, b) => a - b);
    expect(flagged).toEqual(heuristicallyCacheable);
  });

  it('reports HTTP 451 as cacheable by default per RFC 7725 §3 on both surfaces (#63)', async () => {
    const result = await runToolContract(refHttpStatus, { query: '451' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      code: 451,
      reason_phrase: 'Unavailable For Legal Reasons',
      cacheable: true,
      rfc: 'RFC 7725',
      rfc_section: '3',
    });
    expect(expectText(result.content)).toContain('**Cacheable:** Yes');
  });

  it('looks up 306 as an unused IANA code on both surfaces', async () => {
    const result = await runToolContract(refHttpStatus, { query: '306' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      code: 306,
      reason_phrase: '(Unused)',
      category: '3xx Redirection',
      registry_status: 'unused',
      cacheable: false,
      rfc: 'RFC 9110',
      rfc_section: '15.4.7',
    });
    const text = expectText(result.content);
    expect(text).toContain('# 306 (Unused)');
    expect(text).toContain('**Registry status:** unused');
    expect(text).toContain('**RFC:** RFC 9110 §15.4.7');
  });

  it('keeps 418 RFC 2324 details while marking registry_status unused and noting RFC 9110 §15.5.19', async () => {
    const result = await runToolContract(refHttpStatus, { query: '418' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      code: 418,
      reason_phrase: "I'm a Teapot",
      category: '4xx Client Error',
      registry_status: 'unused',
      cacheable: false,
      rfc: 'RFC 2324',
      rfc_section: '2.3.2',
    });
    const structured = result.structuredContent as { description: string };
    expect(structured.description).toContain('(Unused)');
    expect(structured.description).toContain('RFC 9110');
    expect(structured.description).toContain('15.5.19');
    const text = expectText(result.content);
    expect(text).toContain('**Registry status:** unused');
    expect(text).toContain('RFC 2324 §2.3.2');
  });

  it('marks normal codes as assigned on both surfaces', async () => {
    const result = await runToolContract(refHttpStatus, { query: '404' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      code: 404,
      registry_status: 'assigned',
    });
    expect(expectText(result.content)).toContain('**Registry status:** assigned');
  });

  it('keyword search "unused" returns 306 with 418 in alternatives, while "teapot" returns 418', async () => {
    const unused = await runToolContract(refHttpStatus, { query: 'unused' });
    expect(unused.isError).toBeFalsy();
    expect(unused.structuredContent).toMatchObject({
      code: 306,
      registry_status: 'unused',
      alternatives: [{ code: 418, reason_phrase: "I'm a Teapot", category: '4xx Client Error' }],
    });

    const teapot = await runToolContract(refHttpStatus, { query: 'teapot' });
    expect(teapot.isError).toBeFalsy();
    expect(teapot.structuredContent).toMatchObject({
      code: 418,
      reason_phrase: "I'm a Teapot",
      registry_status: 'unused',
    });
  });

  it('distinguishes temporary and obsolete registrations from unused and assigned codes', () => {
    const unused = httpStatusCodes
      .filter((s) => s.registry_status === 'unused')
      .map((s) => s.code)
      .sort((a, b) => a - b);
    const assigned = httpStatusCodes.filter((s) => s.registry_status === 'assigned');
    expect(unused).toEqual([306, 418]);
    expect(assigned).toHaveLength(60);
    expect(httpStatusCodes).toHaveLength(64);
  });

  it('exposes dataset_version on structuredContent and content (#71)', async () => {
    const result = await runToolContract(refHttpStatus, { query: '404' });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      dataset_version: 'IANA HTTP Status Code Registry (2026-12-08)',
    });
    expect(expectText(result.content)).toContain(
      '**Dataset:** IANA HTTP Status Code Registry (2026-12-08)',
    );
  });
});
