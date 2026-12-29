/**
 * @fileoverview Tests for the ref_timezone_convert tool.
 * @module tests/tools/ref-timezone-convert.tool.test
 */

import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import MarkdownIt from 'markdown-it';
import { beforeAll, describe, expect, it } from 'vitest';
import { refTimezoneConvert } from '@/mcp-server/tools/definitions/ref-timezone-convert.tool.js';
import {
  initTimezoneService,
  DATASET_VERSION as TIMEZONE_DATASET_VERSION,
} from '@/services/timezone/timezone-service.js';
import {
  expectAllText,
  expectedTimezoneDatasetVersionPattern,
  expectText,
} from '../test-helpers.js';

beforeAll(() => {
  initTimezoneService();
});

describe('refTimezoneConvert', () => {
  it('keeps omitted, empty and over-limit target arrays distinct', async () => {
    const base = { datetime: '2027-01-12T09:00:00', from_tz: 'UTC', to_tz: 'Berlin' };
    const single = await runToolContract(refTimezoneConvert, base);
    expect(single.structuredContent).not.toHaveProperty('more_targets');
    expect(single.structuredContent).not.toHaveProperty('unresolved');
    const empty = await runToolContract(refTimezoneConvert, { ...base, more_to_tz: [] });
    expect(empty.structuredContent).toMatchObject({ more_targets: [], unresolved: [] });
    const result = await runToolContract(refTimezoneConvert, {
      ...base,
      more_to_tz: [...Array<string>(100).fill('NYC'), 'JST', 'Tokyo'],
    });
    const output = refTimezoneConvert.output!.parse(result.structuredContent);
    expect(output.more_targets).toHaveLength(100);
    expect(output.unresolved).toMatchObject([
      { query: 'JST', index: 100, reason: 'over_limit' },
      { query: 'Tokyo', index: 101, reason: 'over_limit' },
    ]);
    const text = expectText(result.content);
    expect(text.match(/2027-01-12T04:00:00/g)).toHaveLength(100);
    for (const token of ['[100]', 'JST', '[101]', 'Tokyo', 'over_limit'])
      expect(text).toContain(token);
  });

  it.each(['from_tz', 'to_tz'])('fails the call on a non-IANA abbreviation in %s', async (key) => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2027-01-12T09:00:00',
      from_tz: 'UTC',
      to_tz: 'UTC',
      [key]: 'JST',
      more_to_tz: ['London'],
    });
    expect(result.structuredContent).toMatchObject({
      error: {
        data: {
          reason: 'invalid_timezone',
          candidates: ['Asia/Tokyo'],
          candidate_details: [{ iana_id: 'Asia/Tokyo', countries: ['JP'] }],
        },
      },
    });
    expect(expectText(result.content)).toContain('Asia/Tokyo (JP)');
  });

  it.each([
    ['Vancouver', 'UTC', '2027-01-12T16:00:00'],
    ['Calgary', 'New York', '2027-01-12T10:00:00'],
    ['Winnipeg', 'London', '2027-01-12T14:00:00'],
    ['Casablanca', 'Paris', '2027-01-12T10:00:00'],
    ['SystemV/EST5EDT', 'UTC', '2027-01-12T14:00:00'],
    ['+03', '−0430', '2027-01-12T01:30:00'],
    ['+23:59', '-23:59', '2027-01-10T09:02:00'],
    ['GMT-0', 'GMT+0', '2027-01-12T09:00:00'],
  ])('converts %s to %s under the pinned rules', async (from_tz, to_tz, target) => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2027-01-12T09:00:00',
      from_tz,
      to_tz,
    });
    expect(result.structuredContent).toMatchObject({ target: { datetime: target } });
    expect(expectText(result.content)).toContain(target);
  });

  it('rejects a skipped civil date', async () => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2011-12-30T12:00:00',
      from_tz: 'Pacific/Apia',
      to_tz: 'UTC',
    });
    expect(result.structuredContent).toMatchObject({
      error: { data: { reason: 'invalid_datetime' } },
    });
    expect(expectText(result.content)).toContain('gap');
  });
  it.each([
    ['America/Havana', '2027-01-12T09:00:00', '2027-01-12T13:00:00Z'],
    ['Cuba', '2027-01-12T09:00:00', '2027-01-12T13:00:00Z'],
    ['UTC', '0099-01-01T01:00:00', '0099-01-01T01:00:00Z'],
    ['America/New_York', '1850-01-01T12:00:00', '1850-01-01T16:56:02Z'],
  ])(
    'preserves historical and future offsets for %s at %s',
    async (from_tz, datetime, utc_equivalent) => {
      const result = await runToolContract(refTimezoneConvert, { from_tz, datetime, to_tz: 'UTC' });
      expect(result.structuredContent).toMatchObject({
        utc_equivalent,
        target: { datetime: utc_equivalent.slice(0, -1) },
      });
      expect(expectText(result.content)).toContain(utc_equivalent);
    },
  );

  it('projects a repeated instant into additional targets in order, keeping duplicate queries and failures', async () => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2027-11-07T01:30:00',
      from_tz: 'NYC',
      occurrence: 'later',
      to_tz: 'UTC',
      more_to_tz: ['Berlin', 'JST', 'Berlin', 'Kingston', 'Unknown', '-0330'],
    });
    const berlin = {
      query: 'Berlin',
      tz: 'Europe/Berlin',
      datetime: '2027-11-07T07:30:00',
      offset: '+01:00',
    };
    expect(result.structuredContent).toMatchObject({
      utc_equivalent: '2027-11-07T06:30:00Z',
      more_targets: [
        berlin,
        berlin,
        { query: '-0330', tz: '-0330', datetime: '2027-11-07T03:00:00', offset: '-03:30' },
      ],
      unresolved: [
        { query: 'JST', index: 1, reason: 'abbreviation', candidates: ['Asia/Tokyo'] },
        {
          query: 'Kingston',
          index: 3,
          reason: 'ambiguous',
          candidates: ['America/Jamaica', 'Pacific/Norfolk'],
        },
        { query: 'Unknown', index: 4, reason: 'unrecognized' },
      ],
    });
    const text = expectAllText(result.content);
    expect(text.match(/2027-11-07T07:30:00/g)).toHaveLength(2);
    for (const value of [
      'Asia/Tokyo (JP)',
      'America/Jamaica (JM)',
      'Pacific/Norfolk (NF)',
      'Unknown',
      '2027-11-07T03:00:00',
      '-03:30',
    ])
      expect(text).toContain(value);
  });
  it.each([
    ['Asia/Yerevan', '2026-06-15T05:00:00Z'],
    ['America/Bogota', '2026-06-15T14:00:00Z'],
  ])('converts the explicit zone %s', async (from_tz, utc_equivalent) => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2026-06-15T09:00:00',
      from_tz,
      to_tz: 'UTC',
    });
    expect(result.structuredContent).toMatchObject({ utc_equivalent });
    expect(expectText(result.content)).toContain(utc_equivalent);
  });

  it.each([
    ['2015-06-01T12:00:00', 'Krasnoyarsk', 'Asia/Krasnoyarsk', '2015-06-01T05:00:00Z'],
    ['1980-07-01T12:00:00', 'Juneau', 'America/Juneau', '1980-07-01T20:00:00Z'],
    ['2020-07-01T12:00:00', 'Mazatlan', 'America/Mazatlan', '2020-07-01T18:00:00Z'],
  ])('converts %s in %s like its exact IANA ID', async (datetime, city, id, utc) => {
    const exact = await runToolContract(refTimezoneConvert, {
      datetime,
      from_tz: id,
      to_tz: 'UTC',
    });
    expect(exact.structuredContent).toMatchObject({ source: { tz: id }, utc_equivalent: utc });
    const result = await runToolContract(refTimezoneConvert, {
      datetime,
      from_tz: city,
      to_tz: 'UTC',
    });
    expect(result.structuredContent).toEqual(exact.structuredContent);
    expect(expectText(result.content)).toContain(utc);
  });

  it.each(['from_tz', 'to_tz'] as const)(
    'rejects an ambiguous %s with both options',
    async (side) => {
      const args = { datetime: '2026-05-24T15:30:00', from_tz: 'UTC', to_tz: 'UTC' };
      const result = await runToolContract(refTimezoneConvert, { ...args, [side]: 'Kingston' });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        error: {
          data: {
            reason: 'invalid_timezone',
            candidates: ['America/Jamaica', 'Pacific/Norfolk'],
            candidate_details: [
              { iana_id: 'America/Jamaica', countries: ['JM'] },
              { iana_id: 'Pacific/Norfolk', countries: ['NF'] },
            ],
            recovery: { hint: expect.stringContaining('America/Jamaica (JM)') },
          },
        },
      });
      expect(expectText(result.content)).toContain('America/Jamaica');
      expect(expectText(result.content)).toContain('Pacific/Norfolk');
      for (const id of ['America/Jamaica', 'Pacific/Norfolk']) {
        const explicit = await runToolContract(refTimezoneConvert, { ...args, [side]: id });
        expect(explicit.isError).toBeFalsy();
      }
    },
  );

  it.each([
    ['Melbourne', 'Australia/Melbourne', '+11:00'],
    ['US/Eastern', 'US/Eastern', '-05:00'],
    ['Japan', 'Japan', '+09:00'],
    ['Asia/Istanbul', 'Asia/Istanbul', '+03:00'],
    ['America/Indiana/Indianapolis', 'America/Indiana/Indianapolis', '-05:00'],
    ['Etc/GMT+5', 'Etc/GMT+5', '-05:00'],
    ['Etc/GMT-5', 'Etc/GMT-5', '+05:00'],
  ])(
    'converts %s on both sides, preserving its identifier and offset',
    async (query, id, offset) => {
      for (const side of ['source', 'target']) {
        const result = await runToolContract(refTimezoneConvert, {
          datetime: '2026-01-15T12:00:00',
          from_tz: side === 'source' ? query : 'UTC',
          to_tz: side === 'target' ? query : 'UTC',
        });
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toMatchObject({ [side]: { tz: id, offset } });
        expect(expectText(result.content)).toContain(`${id}, UTC${offset}`);
      }
    },
  );

  it.each([
    ['US', 'country'],
    ['CA', 'country'],
    ['BR', 'country'],
    ['GMT+5', 'inverted'],
    ['UTC-5', 'inverted'],
    ['San Fran', 'IANA ID'],
    ['East', 'IANA ID'],
    ['Honol', 'IANA ID'],
    ['reykj', 'IANA ID'],
  ])('rejects conversion from %s with recovery', async (query, hint) => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2026-05-24T15:30:00',
      from_tz: query,
      to_tz: 'UTC',
    });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: {
        data: { reason: 'invalid_timezone', recovery: { hint: expect.stringContaining(hint) } },
      },
    });
    expect(expectText(result.content)).toContain(hint);
  });

  it('preserves explicit numeric offsets and the existing GMT alias', async () => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2026-05-24T15:30:00',
      from_tz: '+05:00',
      to_tz: 'Etc/GMT',
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      source: { tz: '+05:00', offset: '+05:00' },
      target: { tz: 'UTC', offset: '+00:00' },
      utc_equivalent: '2026-05-24T10:30:00Z',
    });
    expect(expectText(result.content)).toContain('2026-05-24T10:30:00Z');
  });

  it('applies an explicit numeric offset on the target side', async () => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2026-05-24T21:30:00',
      from_tz: 'UTC',
      to_tz: '+05:00',
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      source: { datetime: '2026-05-24T21:30:00', tz: 'UTC', offset: '+00:00' },
      target: { datetime: '2026-05-25T02:30:00', tz: '+05:00', offset: '+05:00' },
      utc_equivalent: '2026-05-24T21:30:00Z',
      dataset_version: TIMEZONE_DATASET_VERSION,
    });
    const text = expectText(result.content);
    expect(text).toContain('2026-05-25T02:30:00 (+05:00, UTC+05:00)');
    expect(text).toContain('2026-05-24T21:30:00Z');
  });

  it('converts Tokyo time to New York time', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-05-24T15:30:00',
      from_tz: 'Asia/Tokyo',
      to_tz: 'America/New_York',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    expect(result.source.tz).toBe('Asia/Tokyo');
    expect(result.target.tz).toBe('America/New_York');
    expect(result.source.datetime).toBe('2026-05-24T15:30:00');
    expect(result.target.datetime).toBeTruthy();
    expect(result.utc_equivalent).toMatch(/Z$/);
    // Tokyo is UTC+9, New York in May is UTC-4: 15:30 Tokyo = 02:30 NY (same day or next)
    expect(result.source.offset).toContain('+09:00');
    expect(result.target.offset).toContain('-04:00'); // EDT in May
  });

  it('converts UTC to London', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-01-15T12:00:00',
      from_tz: 'UTC',
      to_tz: 'Europe/London',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    expect(result.source.tz).toBe('UTC');
    expect(result.target.tz).toBe('Europe/London');
    // January — London is UTC+0 (GMT, no DST)
    expect(result.target.datetime).toContain('12:00:00');
  });

  it('handles cross-midnight conversion', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    // 22:00 in Tokyo = early morning in New York
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-05-24T22:00:00',
      from_tz: 'Asia/Tokyo',
      to_tz: 'America/New_York',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    expect(result.source.datetime).toBe('2026-05-24T22:00:00');
    // 22:00 Tokyo = 09:00 New York previous day (UTC+9 to UTC-4 = -13h)
    expect(result.target.datetime).toBeTruthy();
    expect(result.utc_equivalent).toBeTruthy();
  });

  it('resolves a city name on both sides (control for the location-name step)', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-05-24T15:30:00',
      from_tz: 'Tokyo',
      to_tz: 'Los Angeles',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    expect(result.source.tz).toBe('Asia/Tokyo');
    expect(result.target.tz).toBe('America/Los_Angeles');
    expect(result.target.datetime).toBe('2026-05-23T23:30:00');
  });

  it('resolves a location name written with spaces as to_tz (#42)', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-05-24T15:30:00',
      from_tz: 'Tokyo',
      to_tz: 'New York',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    expect(result.target.tz).toBe('America/New_York');
    expect(result.target.offset).toBe('-04:00');
    expect(result.target.datetime).toBe('2026-05-24T02:30:00');
  });

  it('resolves a location name written with spaces as from_tz (#42)', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-05-24T02:30:00',
      from_tz: 'New York',
      to_tz: 'UTC',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    expect(result.source.tz).toBe('America/New_York');
    expect(result.utc_equivalent).toBe('2026-05-24T06:30:00Z');
  });

  it('throws for unrecognized from_tz', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-05-24T15:00:00',
      from_tz: 'Galaxy/FakeZone_9999',
      to_tz: 'America/New_York',
    });
    expect(() => refTimezoneConvert.handler(input, ctx)).toThrow(/Unrecognized.*timezone/i);
  });

  it('throws for unrecognized to_tz', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-05-24T15:00:00',
      from_tz: 'Asia/Tokyo',
      to_tz: 'Galaxy/FakeZone_9999',
    });
    expect(() => refTimezoneConvert.handler(input, ctx)).toThrow(/Unrecognized.*timezone/i);
  });

  it('rejects a datetime with an offset suffix at the input schema', () => {
    // The regex on the datetime field advertises the format constraint in inputSchema and
    // rejects a "Z"/offset suffix at parse time, before the handler runs.
    expect(() =>
      refTimezoneConvert.input.parse({
        datetime: '2026-05-24T15:00:00Z', // Z suffix not allowed
        from_tz: 'Asia/Tokyo',
        to_tz: 'America/New_York',
      }),
    ).toThrow();
  });

  it('rejects out-of-range calendar components instead of silently rolling over (#32)', () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    // Each of these is format-valid (passes the regex) but calendar-invalid — previously
    // Date.UTC() normalized them to a different, silently-substituted date.
    for (const datetime of [
      '2026-02-30T12:00:00', // Feb 30 never exists
      '2026-02-29T12:00:00', // 2026 is not a leap year
      '2026-13-01T12:00:00', // month 13
      '2026-05-32T12:00:00', // day 32
      '2026-05-24T25:00:00', // hour 25
    ]) {
      const input = refTimezoneConvert.input.parse({
        datetime,
        from_tz: 'UTC',
        to_tz: 'Asia/Tokyo',
      });
      expect(() => refTimezoneConvert.handler(input, ctx)).toThrow(/out-of-range calendar/i);
    }
  });

  it('accepts a valid leap-year Feb 29 (control for the range check)', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    // 2028 is a leap year — Feb 29 is a real date and must still convert.
    const input = refTimezoneConvert.input.parse({
      datetime: '2028-02-29T12:00:00',
      from_tz: 'UTC',
      to_tz: 'UTC',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    expect(result.source.datetime).toBe('2028-02-29T12:00:00');
    expect(result.utc_equivalent).toBe('2028-02-29T12:00:00Z');
  });

  it('accepts the Dec 31 23:59:59 boundary (control for the range check)', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-12-31T23:59:59',
      from_tz: 'UTC',
      to_tz: 'UTC',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    expect(result.utc_equivalent).toBe('2026-12-31T23:59:59Z');
  });

  it('rejects a DST spring-forward gap datetime that never occurs (#37)', () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    // 2026-03-08 02:30 does not exist in America/New_York — clocks jump 02:00 → 03:00.
    // Previously this converted to a non-invertible result instead of being rejected.
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-03-08T02:30:00',
      from_tz: 'America/New_York',
      to_tz: 'UTC',
    });
    expect(() => refTimezoneConvert.handler(input, ctx)).toThrow(/spring-forward gap/i);
  });

  it('accepts a valid pre-transition time on the spring-forward date (control for #37)', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    // 01:30 exists (still EST, before the jump) and must convert normally.
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-03-08T01:30:00',
      from_tz: 'America/New_York',
      to_tz: 'UTC',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    expect(result.source.offset).toBe('-05:00'); // EST, before spring-forward
    expect(result.target.datetime).toContain('06:30:00');
  });

  it('correct DST offset for time after spring-forward', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    // 2026-03-08 is DST spring-forward in US Eastern: clocks jump from 02:00 to 03:00
    // 03:30 on that day should be EDT (UTC-4), not EST (UTC-5)
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-03-08T03:30:00',
      from_tz: 'America/New_York',
      to_tz: 'UTC',
    });
    const result = await refTimezoneConvert.handler(input, ctx);
    // EDT is UTC-4, so 03:30 EDT = 07:30 UTC
    expect(result.source.offset).toBe('-04:00');
    expect(result.target.datetime).toContain('07:30:00');
  });

  it('throws invalid_timezone for empty from_tz', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-05-24T15:30:00',
      from_tz: '',
      to_tz: 'Asia/Tokyo',
    });
    expect(() => refTimezoneConvert.handler(input, ctx)).toThrow(/Unrecognized source timezone/i);
  });

  it('throws invalid_timezone for empty to_tz', async () => {
    const ctx = createMockContext({ errors: refTimezoneConvert.errors });
    const input = refTimezoneConvert.input.parse({
      datetime: '2026-05-24T15:30:00',
      from_tz: 'Asia/Tokyo',
      to_tz: '',
    });
    expect(() => refTimezoneConvert.handler(input, ctx)).toThrow(/Unrecognized target timezone/i);
  });

  it('formats output with source, target, and UTC equivalent', () => {
    const output = {
      source: {
        datetime: '2026-05-24T15:30:00',
        tz: 'Asia/Tokyo',
        offset: '+09:00',
      },
      target: {
        datetime: '2026-05-24T02:30:00',
        tz: 'America/New_York',
        offset: '-04:00',
      },
      utc_equivalent: '2026-05-24T06:30:00.000Z',
      dataset_version: 'IANA tzdata 2026e, @vvo/tzdb 6.209.0',
    };
    const blocks = refTimezoneConvert.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('Asia/Tokyo');
    expect(text).toContain('America/New_York');
    expect(text).toContain('+09:00');
    expect(text).toContain('-04:00');
    expect(text).toContain('2026-05-24T06:30:00.000Z');
    expect(text).toContain('**Dataset:** IANA tzdata 2026e, @vvo/tzdb 6.209.0');
  });
});

describe('refTimezoneConvert — DST fall-back repeated times and occurrence (#66)', () => {
  it.each([
    [
      'America/New_York',
      '2026-11-01T01:30:00',
      { offset: '-04:00', utc: '2026-11-01T05:30:00Z' },
      { offset: '-05:00', utc: '2026-11-01T06:30:00Z' },
    ],
    [
      'Australia/Lord_Howe',
      '2026-04-05T01:45:00',
      { offset: '+11:00', utc: '2026-04-04T14:45:00Z' },
      { offset: '+10:30', utc: '2026-04-04T15:15:00Z' },
    ],
    [
      'Australia/Sydney',
      '2026-04-05T02:30:00',
      { offset: '+11:00', utc: '2026-04-04T15:30:00Z' },
      { offset: '+10:00', utc: '2026-04-04T16:30:00Z' },
    ],
    [
      'America/Santiago',
      '2026-04-04T23:30:00',
      { offset: '-03:00', utc: '2026-04-05T02:30:00Z' },
      { offset: '-04:00', utc: '2026-04-05T03:30:00Z' },
    ],
    [
      'Antarctica/Troll',
      '2026-10-25T02:30:00',
      { offset: '+02:00', utc: '2026-10-25T00:30:00Z' },
      { offset: '+00:00', utc: '2026-10-25T02:30:00Z' },
    ],
  ])(
    'defaults to earlier, switches with occurrence="later", and emits notice on both surfaces for %s %s',
    async (fromTz, datetime, earlier, later) => {
      const def = await runToolContract(refTimezoneConvert, {
        datetime,
        from_tz: fromTz,
        to_tz: 'UTC',
      });
      expect(def.isError).toBeFalsy();
      expect(def.structuredContent).toMatchObject({
        source: { datetime, tz: fromTz, offset: earlier.offset },
        utc_equivalent: earlier.utc,
        notice: expect.stringContaining('earlier'),
      });
      const defNotice = (def.structuredContent as { notice?: string }).notice ?? '';
      expect(defNotice).toContain(earlier.offset);
      expect(defNotice).toContain(earlier.utc);
      expect(defNotice).toContain(later.offset);
      expect(defNotice).toContain(later.utc);
      expect(defNotice).toContain('later');
      const defText = expectAllText(def.content);
      expect(defText).toContain(earlier.utc);
      expect(defText).toContain(later.utc);
      expect(defText).toContain('later');

      const lat = await runToolContract(refTimezoneConvert, {
        datetime,
        from_tz: fromTz,
        to_tz: 'UTC',
        occurrence: 'later',
      });
      expect(lat.isError).toBeFalsy();
      expect(lat.structuredContent).toMatchObject({
        source: { datetime, tz: fromTz, offset: later.offset },
        utc_equivalent: later.utc,
        notice: expect.stringContaining('later'),
      });
      const latNotice = (lat.structuredContent as { notice?: string }).notice ?? '';
      expect(latNotice).toContain(earlier.offset);
      expect(latNotice).toContain(earlier.utc);
      expect(latNotice).toContain(later.offset);
      expect(latNotice).toContain(later.utc);
      expect(latNotice).toContain('earlier');
      const latText = expectAllText(lat.content);
      expect(latText).toContain(later.utc);
      expect(latText).toContain('earlier');
    },
  );

  it.each([
    ['America/New_York', '2026-11-01T00:59:59', '-04:00', '2026-11-01T04:59:59Z'],
    ['America/New_York', '2026-11-01T02:00:00', '-05:00', '2026-11-01T07:00:00Z'],
    ['America/Sao_Paulo', '2026-04-05T01:30:00', '-03:00', '2026-04-05T04:30:00Z'],
  ])(
    'omits notice and ignores occurrence on non-repeated time %s %s',
    async (fromTz, datetime, offset, utc) => {
      const variants: Array<{ occurrence?: 'earlier' | 'later' }> = [
        {},
        { occurrence: 'earlier' },
        { occurrence: 'later' },
      ];
      for (const extra of variants) {
        const result = await runToolContract(refTimezoneConvert, {
          datetime,
          from_tz: fromTz,
          to_tz: 'UTC',
          ...extra,
        });
        expect(result.isError).toBeFalsy();
        expect(result.structuredContent).toEqual({
          source: { datetime, tz: fromTz, offset },
          target: { datetime: utc.slice(0, -1), tz: 'UTC', offset: '+00:00' },
          utc_equivalent: utc,
          dataset_version: TIMEZONE_DATASET_VERSION,
        });
        expect('notice' in (result.structuredContent as Record<string, unknown>)).toBe(false);
        expect(expectAllText(result.content)).not.toContain('Repeated');
      }
    },
  );

  it.each([
    // Local mean time to EST, and a move across the date line. Neither change is daylight saving.
    ['America/New_York', '1883-11-18T12:02:00', '1883-11-18T16:58:02Z', '1883-11-18T17:02:00Z'],
    ['Pacific/Kwajalein', '1969-09-30T12:00:00', '1969-09-30T01:00:00Z', '1969-10-01T00:00:00Z'],
    ['America/New_York', '2026-11-01T01:30:00', '2026-11-01T05:30:00Z', '2026-11-01T06:30:00Z'],
  ])(
    'names a repeated time in %s at %s without calling it daylight saving',
    async (fromTz, datetime, earlier, later) => {
      const result = await runToolContract(refTimezoneConvert, {
        datetime,
        from_tz: fromTz,
        to_tz: 'UTC',
      });
      const { notice } = result.structuredContent as { notice: string };
      expect(notice).toContain('Repeated local time');
      expect(notice).toContain(earlier);
      expect(notice).toContain(later);
      expect(notice).not.toMatch(/DST|daylight/i);
    },
  );

  it('escapes underscores in zone IDs so repeated-time notice round-trips literally in CommonMark', async () => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2026-04-05T01:45:00',
      from_tz: 'Australia/Lord_Howe',
      to_tz: 'UTC',
    });
    const notice = (result.structuredContent as { notice?: string }).notice;
    expect(notice).toBeTruthy();
    const tokens = new MarkdownIt('commonmark').parse(expectAllText(result.content), {});
    const inline = tokens.flatMap((t) => t.children ?? []);
    expect(inline.some((t) => t.type === 'em_open')).toBe(false);
    const rendered = inline.map((t) => t.content).join('');
    expect(rendered).toContain(notice!);
  });

  it.each([
    ['America/New_York', '2026-03-08T02:30:00'], // 60m gap
    ['Australia/Lord_Howe', '2026-10-04T02:15:00'], // 30m gap
    ['Antarctica/Troll', '2026-03-29T02:30:00'], // 120m gap
  ])('rejects spring-forward gap %s %s as invalid_datetime', async (fromTz, datetime) => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime,
      from_tz: fromTz,
      to_tz: 'UTC',
    });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { data: { reason: 'invalid_datetime' } },
    });
    expect(expectText(result.content)).toContain('spring-forward gap');
  });
});

describe('refTimezoneConvert — GeoNames city fallback and candidate_details (#67)', () => {
  it.each([
    ['Seattle', 'America/Los_Angeles', '-08:00'],
    ['Portland', 'America/Los_Angeles', '-08:00'],
    ['Frankfurt', 'Europe/Berlin', '+01:00'],
    ['Bangalore', 'Asia/Kolkata', '+05:30'],
    ['Odesa', 'Europe/Kyiv', '+02:00'],
    ['Vitebsk', 'Europe/Minsk', '+03:00'],
  ])('converts unambiguous GeoNames city %s (%s)', async (city, id, offset) => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2026-01-15T12:00:00',
      from_tz: city,
      to_tz: 'UTC',
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      source: { tz: id, offset },
    });
  });

  it.each([
    [
      'St Petersburg',
      ['America/New_York', 'Europe/Moscow'],
      [
        { iana_id: 'America/New_York', countries: ['US'] },
        { iana_id: 'Europe/Moscow', countries: ['RU'] },
      ],
      'America/New_York (US), Europe/Moscow (RU)',
    ],
    [
      'Cambridge',
      ['America/New_York', 'America/Toronto', 'Europe/London'],
      [
        { iana_id: 'America/New_York', countries: ['US'] },
        { iana_id: 'America/Toronto', countries: ['CA'] },
        { iana_id: 'Europe/London', countries: ['GB'] },
      ],
      'America/New_York (US), America/Toronto (CA), Europe/London (GB)',
    ],
    [
      'Springfield',
      ['America/Chicago', 'America/New_York'],
      [
        { iana_id: 'America/Chicago', countries: ['US'] },
        { iana_id: 'America/New_York', countries: ['US'] },
      ],
      'America/Chicago (US), America/New_York (US)',
    ],
    [
      'Richmond',
      ['America/Los_Angeles', 'America/New_York', 'America/Vancouver'],
      [
        { iana_id: 'America/Los_Angeles', countries: ['US'] },
        { iana_id: 'America/New_York', countries: ['US'] },
        { iana_id: 'America/Vancouver', countries: ['CA'] },
      ],
      'America/Los_Angeles (US), America/New_York (US), America/Vancouver (CA)',
    ],
  ])(
    'returns candidates, candidate_details, and (CC) hint for ambiguous %s',
    async (city, candidates, candidateDetails, hintFragment) => {
      const result = await runToolContract(refTimezoneConvert, {
        datetime: '2026-05-24T15:30:00',
        from_tz: city,
        to_tz: 'UTC',
      });
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toMatchObject({
        error: {
          data: {
            reason: 'invalid_timezone',
            candidates,
            candidate_details: candidateDetails,
            recovery: { hint: expect.stringContaining(hintFragment) },
          },
        },
      });
      expect(expectText(result.content)).toContain(hintFragment);
    },
  );

  it('avoids a country retry when no timezone is listed', async () => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2026-06-15T09:00:00',
      from_tz: 'UTC',
      to_tz: 'Bouvet Island',
    });
    const hint = 'No zones are listed for BV. Use the exact IANA ID for the location.';
    expect(result.structuredContent).toMatchObject({
      error: { data: { reason: 'invalid_timezone', recovery: { hint } } },
    });
    expect(expectText(result.content)).toContain(hint);
  });

  it.each(['Armenia', ' ARMÉNIA '])('rejects country name %s on either side', async (name) => {
    for (const [from_tz, to_tz] of [
      [name, 'UTC'],
      ['UTC', name],
    ] as const) {
      const result = await runToolContract(refTimezoneConvert, {
        datetime: '2026-06-15T09:00:00',
        from_tz,
        to_tz,
      });
      const hint = 'ref_timezone_lookup with {"query":"AM","by":"country"}';
      expect(result.structuredContent).toMatchObject({
        error: {
          data: { reason: 'invalid_timezone', recovery: { hint: expect.stringContaining(hint) } },
        },
      });
      expect(expectText(result.content)).toContain(hint);
    }
  });

  it('rejects ISO country code BO with country recovery (#48 / #67)', async () => {
    const result = await runToolContract(refTimezoneConvert, {
      datetime: '2026-05-24T15:30:00',
      from_tz: 'BO',
      to_tz: 'UTC',
    });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: {
        data: {
          reason: 'invalid_timezone',
          recovery: { hint: expect.stringContaining('country') },
        },
      },
    });
  });
});

describe('refTimezoneConvert — inputAliases (#58)', () => {
  const canonicalInput = {
    datetime: '2026-11-25T09:00:00',
    from_tz: 'Africa/Nairobi',
    to_tz: 'Europe/London',
  };
  const callRaw = (args: Record<string, unknown>) =>
    runToolContract(
      refTimezoneConvert,
      args as Parameters<typeof runToolContract<typeof refTimezoneConvert>>[1],
    );

  it.each([
    [
      'time',
      {
        time: canonicalInput.datetime,
        from_tz: canonicalInput.from_tz,
        to_tz: canonicalInput.to_tz,
      },
    ],
    [
      'local_time',
      {
        local_time: canonicalInput.datetime,
        from_tz: canonicalInput.from_tz,
        to_tz: canonicalInput.to_tz,
      },
    ],
    [
      'source_tz',
      {
        datetime: canonicalInput.datetime,
        source_tz: canonicalInput.from_tz,
        to_tz: canonicalInput.to_tz,
      },
    ],
    [
      'source_timezone',
      {
        datetime: canonicalInput.datetime,
        source_timezone: canonicalInput.from_tz,
        to_tz: canonicalInput.to_tz,
      },
    ],
    [
      'from_timezone',
      {
        datetime: canonicalInput.datetime,
        from_timezone: canonicalInput.from_tz,
        to_tz: canonicalInput.to_tz,
      },
    ],
    [
      'target_tz',
      {
        datetime: canonicalInput.datetime,
        from_tz: canonicalInput.from_tz,
        target_tz: canonicalInput.to_tz,
      },
    ],
    [
      'target_timezone',
      {
        datetime: canonicalInput.datetime,
        from_tz: canonicalInput.from_tz,
        target_timezone: canonicalInput.to_tz,
      },
    ],
    [
      'to_timezone',
      {
        datetime: canonicalInput.datetime,
        from_tz: canonicalInput.from_tz,
        to_timezone: canonicalInput.to_tz,
      },
    ],
    [
      'combined local_time + source_timezone + target_timezone',
      {
        local_time: canonicalInput.datetime,
        source_timezone: canonicalInput.from_tz,
        target_timezone: canonicalInput.to_tz,
      },
    ],
  ])(
    'resolves alias %s identically to canonical keys via runToolContract',
    async (_label, aliased) => {
      const canonical = await runToolContract(refTimezoneConvert, canonicalInput);
      const result = await callRaw(aliased);
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toEqual(canonical.structuredContent);
      expect(expectAllText(result.content)).toBe(expectAllText(canonical.content));
    },
  );

  it.each([
    ['time + datetime', { ...canonicalInput, time: canonicalInput.datetime }],
    ['local_time + datetime', { ...canonicalInput, local_time: canonicalInput.datetime }],
    ['source_tz + from_tz', { ...canonicalInput, source_tz: canonicalInput.from_tz }],
    ['target_tz + to_tz', { ...canonicalInput, target_tz: canonicalInput.to_tz }],
  ])('rejects alias + canonical collision (%s)', async (_label, colliding) => {
    const result = await callRaw(colliding);
    expect(result.isError).toBe(true);
    expect(expectAllText(result.content)).toContain('is an alias of');
  });

  it.each([
    ['time', '2026-11-25T09:00:00Z'],
    ['time', '2026-11-25T09:00:00+03:00'],
    ['local_time', '2026-11-25T09:00:00Z'],
    ['local_time', '2026-11-25T09:00:00-05:00'],
  ])('enforces offset-free ISO 8601 regex through %s alias (%s)', async (aliasKey, badValue) => {
    const result = await callRaw({
      [aliasKey]: badValue,
      from_tz: canonicalInput.from_tz,
      to_tz: canonicalInput.to_tz,
    });
    expect(result.isError).toBe(true);
    expect(expectAllText(result.content)).toContain('ISO 8601 local time without an offset');
  });

  it('advertises the additional target list without aliases', () => {
    expect(Object.keys(refTimezoneConvert.input.shape)).toEqual([
      'datetime',
      'from_tz',
      'to_tz',
      'more_to_tz',
      'occurrence',
    ]);
  });

  it('exposes dataset_version on structuredContent and content (#71)', async () => {
    const result = await runToolContract(refTimezoneConvert, canonicalInput);
    expect(result.isError).toBeFalsy();
    const sc = result.structuredContent as { dataset_version?: string };
    expect(sc.dataset_version).toMatch(expectedTimezoneDatasetVersionPattern());
    expect(expectText(result.content)).toContain(`**Dataset:** ${sc.dataset_version}`);
  });
});
