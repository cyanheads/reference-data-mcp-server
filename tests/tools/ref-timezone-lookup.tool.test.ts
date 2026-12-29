/**
 * @fileoverview Tests for the ref_timezone_lookup tool.
 * @module tests/tools/ref-timezone-lookup.tool.test
 */

import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { createMockContext, runToolContract } from '@cyanheads/mcp-ts-core/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { ZONE_COUNTRIES } from '@/data/timezone-rules.js';
import { refTimezoneLookup } from '@/mcp-server/tools/definitions/ref-timezone-lookup.tool.js';
import { getTimezoneService, initTimezoneService } from '@/services/timezone/timezone-service.js';
import { expectedTimezoneDatasetVersionPattern, expectText } from '../test-helpers.js';

beforeAll(() => {
  initTimezoneService();
});

/** Least thread-CPU microseconds per call of `fn`, over `rounds` batches of `calls` calls. */
function cpuMicrosPerCall(fn: () => void, calls: number, rounds = 3): number {
  let least = Number.POSITIVE_INFINITY;
  for (let round = 0; round < rounds; round++) {
    const start = process.threadCpuUsage();
    for (let i = 0; i < calls; i++) fn();
    const used = process.threadCpuUsage(start);
    least = Math.min(least, (used.user + used.system) / calls);
  }
  return least;
}

const LINEAR_BASE_CHARS = 5_000;
const LINEAR_MAX_CHARS = 320_000;

/** Asserts CPU cost grows linearly from 5k to 320k chars, optionally bounding the 320k cost. */
function expectLinearCpuCost(
  make: (size: number) => string,
  run: (input: string) => void,
  maxMicros?: number,
): void {
  const base = make(LINEAR_BASE_CHARS);
  for (let size = LINEAR_BASE_CHARS * 2; size <= LINEAR_MAX_CHARS; size *= 2) {
    const input = make(size);
    const multiple = size / LINEAR_BASE_CHARS;
    let growth = Number.POSITIVE_INFINITY;
    for (let pair = 0; pair < 3; pair++) {
      const baseCost = cpuMicrosPerCall(() => run(base), 2 * multiple);
      const sizeCost = cpuMicrosPerCall(() => run(input), 2);
      growth = Math.min(growth, sizeCost / baseCost);
    }
    expect(
      growth,
      `${size} chars cost ${growth.toFixed(1)}x the ${LINEAR_BASE_CHARS}-char input`,
    ).toBeLessThan(4 * multiple);
  }
  if (maxMicros !== undefined) {
    const longest = make(LINEAR_MAX_CHARS);
    expect(cpuMicrosPerCall(() => run(longest), 2)).toBeLessThan(maxMicros);
  }
}

describe('refTimezoneLookup', () => {
  it('maps every listed zone.tab spelling in both directions', () => {
    const service = getTimezoneService();
    const rows = ZONE_COUNTRIES.split(';');
    expect(rows).toHaveLength(418);
    for (const pair of rows) {
      const code = pair.slice(0, 2);
      const id = pair.slice(3);
      expect(service.getTimezonesByCountry(code)).toContain(id);
      expect(service.readNamedZone(id)?.countries).toEqual([code]);
      expect(service.conversionCandidateDetails(id)).toEqual([{ iana_id: id, countries: [code] }]);
    }
    for (const code of ['AC', 'BV', 'HM', 'TA', 'XK'])
      expect(service.getTimezonesByCountry(code)).toEqual([]);
    expect(service.readNamedZone('US/Eastern')?.countries).toEqual([]);
  });

  it('includes abbreviations in use for only the final hours of the UTC year', async () => {
    for (const [year, present] of [
      ['1916', false],
      ['1917', true],
    ] as const) {
      const result = await runToolContract(refTimezoneLookup, {
        query: 'IST',
        at: `${year}-01-01`,
      });
      expect(result.isError).toBe(true);
      expect(expectText(result.content).includes('Asia/Jerusalem')).toBe(present);
      expect(JSON.stringify(result.structuredContent).includes('Asia/Jerusalem')).toBe(present);
    }
  });

  it.each([
    ['UTC', '0099-01-01', null, null],
    ['America/Vancouver', '2026-12-28', '2026-03-08T10:00:00Z', null],
    ['Australia/Lord_Howe', '2027-01-01', '2026-10-03T15:30:00Z', '2027-04-03T15:00:00Z'],
    ['America/Los_Angeles', '2427-01-01', '2426-11-01T09:00:00Z', '2427-03-14T10:00:00Z'],
    ['America/Los_Angeles', '2827-01-01', '2826-11-01T09:00:00Z', '2827-03-14T10:00:00Z'],
  ] as const)('returns adjacent offset changes for %s at %s', async (query, at, previous, next) => {
    const result = await runToolContract(refTimezoneLookup, { query, at });
    expect(result.structuredContent).toMatchObject({
      timezones: [
        {
          previous_transition: previous ? expect.objectContaining({ at: previous }) : null,
          next_transition: next ? expect.objectContaining({ at: next }) : null,
        },
      ],
    });
    const text = expectText(result.content);
    expect(text).toContain(previous ?? 'Previous transition:** none');
    expect(text).toContain(next ?? 'Next transition:** none');
    if (query === 'Australia/Lord_Howe') {
      expect(text).toContain('2027-04-04T02:00:00 (+11:00) → 2027-04-04T01:30:00 (+10:30)');
    }
  });
  it.each(['US/Eastern', 'EST', 'CET', 'PST8PDT', 'US/Pacific-New', 'Canada/East-Saskatchewan'])(
    'retains the named zone %s',
    async (query) => {
      const result = await runToolContract(refTimezoneLookup, { query, at: '2026-01-01' });
      expect(result.structuredContent).toMatchObject({ timezones: [{ iana_id: query }] });
      expect(expectText(result.content)).toContain(query);
    },
  );

  it.each([
    ['America/Vancouver', '2026-12-28', -7, -7, 'MST', null],
    ['America/Winnipeg', '2026-12-28', -5, -5, 'EST', null],
    ['Africa/Casablanca', '2026-12-28', 0, 0, 'GMT', null],
    ['Asia/Tokyo', '2026-12-28', 9, 9, 'JST', null],
    ['Asia/Almaty', '2024-01-20', 6, 6, 'GMT+6', null],
    ['Europe/Berlin', '2050-07-01', 2, 1, 'CET', 'CEST'],
    ['Europe/Dublin', '2050-07-01', 1, 0, 'GMT', 'IST'],
    ['Australia/Sydney', '2050-01-01', 11, 10, 'AEST', 'AEDT'],
    ['Australia/Lord_Howe', '2050-01-01', 11, 10.5, 'GMT+10:30', 'GMT+11'],
    ['UTC', '0099-01-01', 0, 0, 'UTC', null],
  ] as const)(
    'uses rearguard rules for %s on %s',
    async (query, at, current_offset_hours, standard_offset_hours, standard_abbreviation, dst_abbreviation) => {
      const result = await runToolContract(refTimezoneLookup, { query, at });
      expect(result.structuredContent).toMatchObject({
        timezones: [
          {
            current_offset_hours,
            standard_offset_hours,
            standard_abbreviation,
            dst_abbreviation,
            dst_active: dst_abbreviation !== null,
          },
        ],
      });
      const text = expectText(result.content);
      expect(text).toContain(standard_abbreviation);
      if (dst_abbreviation) expect(text).toContain(dst_abbreviation);
    },
  );

  it.each([
    ['US', 29],
    ['CA', 23],
    ['RU', 26],
  ] as const)('lists every zone for %s', async (query, count) => {
    const result = await runToolContract(refTimezoneLookup, {
      query,
      by: 'country',
      at: '2027-01-01',
    });
    const records = refTimezoneLookup.output!.parse(result.structuredContent).timezones;
    expect(records).toHaveLength(count);
    for (const record of records) {
      expect(record.countries).toEqual([query]);
      expect(expectText(result.content)).toContain(record.iana_id);
    }
  });

  it.each([
    ['2027-03-14T09:59:59.999Z', 'next_transition'],
    ['2027-03-14T10:00:00Z', 'previous_transition'],
  ])('locates the Los Angeles offset boundary at %s', async (at, key) => {
    const change = {
      at: '2027-03-14T10:00:00Z',
      local_before: '2027-03-14T02:00:00',
      local_after: '2027-03-14T03:00:00',
      offset_before: '-08:00',
      offset_after: '-07:00',
      dst_after: true,
    };
    const result = await runToolContract(refTimezoneLookup, { query: 'Los Angeles', at });
    expect(result.structuredContent).toMatchObject({ timezones: [{ [key]: change }] });
    for (const value of Object.values(change))
      expect(expectText(result.content)).toContain(String(value));
  });

  it.each([
    ['PST', ['America/Los_Angeles', 'America/Tijuana', 'Asia/Manila']],
    ['IST', ['Asia/Jerusalem', 'Asia/Kolkata', 'Europe/Dublin']],
    ['JST', ['Asia/Tokyo']],
  ] as const)(
    'suggests year-specific IANA IDs for %s without guessing',
    async (query, candidates) => {
      const result = await runToolContract(refTimezoneLookup, { query, at: '2027-01-01' });
      expect(result.structuredContent).toMatchObject({
        error: { data: { reason: 'no_match', candidates } },
      });
      for (const id of candidates) expect(expectText(result.content)).toContain(id);
    },
  );

  it.each([
    ['Washington DC', 'America/New_York'],
    ['Washington, D.C.', 'America/New_York'],
    ['NYC', 'America/New_York'],
    ['America/New York', 'America/New_York'],
    ['Bombay', 'Asia/Kolkata'],
  ])('recognizes %s', async (query, iana_id) => {
    const result = await runToolContract(refTimezoneLookup, { query });
    expect(result.structuredContent).toMatchObject({ timezones: [{ iana_id }] });
    expect(expectText(result.content)).toContain(iana_id);
  });
  it('labels the daylight and standard offsets independently of hemisphere', async () => {
    const zone = 'Australia/Melbourne';
    const january = '2026-01-15T12:00:00Z';
    const july = '2026-07-15T12:00:00Z';
    const summer = 'AEDT';
    const winter = 'AEST';
    expect(summer).toBeTruthy();
    expect(winter).toBeTruthy();
    expect(summer).not.toBe(winter);
    for (const at of [january, july]) {
      const result = await runToolContract(refTimezoneLookup, { query: zone, at });
      expect(result.structuredContent).toMatchObject({
        timezones: [
          {
            dst_active: at === january,
            dst_abbreviation: at === january ? summer : null,
            standard_abbreviation: winter,
          },
        ],
      });
      expect(expectText(result.content)).toContain(`Standard abbreviation:** ${winter}`);
    }
  });

  it.each(['auto', 'iana'] as const)(
    'rejects a conversion-only numeric offset in %s lookup',
    async (by) => {
      const result = await runToolContract(refTimezoneLookup, { query: '+05:00', by });
      expect(result.structuredContent).toMatchObject({ error: { data: { reason: 'no_match' } } });
      expect(expectText(result.content)).toContain('no_match');
    },
  );

  it('gives country lookup its ordinary recovery for signed offset input', async () => {
    const result = await runToolContract(refTimezoneLookup, { query: 'GMT+5', by: 'country' });
    expect(result.structuredContent).toMatchObject({
      error: {
        data: { reason: 'no_match', recovery: { hint: expect.stringContaining('country code') } },
      },
    });
    expect(expectText(result.content)).not.toContain('inverted');
  });

  it.each([
    ['Canberra', ['Australia/Canberra']],
    ['Rosario', ['America/Rosario']],
    ['Choibalsan', ['Asia/Choibalsan']],
    ['Montréal', ['America/Montreal']],
    ['Melbourne', ['Australia/Melbourne']],
    ['Kingston', ['America/Jamaica', 'Pacific/Norfolk']],
    ['Victoria', ['America/Vancouver', 'Asia/Hong_Kong', 'Indian/Mahe']],
    ['Valencia', ['America/Caracas', 'Europe/Madrid']],
    ['Sydney', ['America/Halifax', 'Australia/Sydney']],
    ['Saint-Pierre', ['America/Miquelon', 'Indian/Reunion']],
    ['Tripoli', ['Africa/Tripoli', 'Asia/Beirut']],
    ['San Jose', ['America/Los_Angeles']],
    ['San José', ['America/Costa_Rica']],
    ['US/Eastern', ['US/Eastern']],
    ['Japan', ['Japan']],
    ['Asia/Istanbul', ['Asia/Istanbul']],
    ['America/Indiana/Indianapolis', ['America/Indiana/Indianapolis']],
    ['Etc/GMT+5', ['Etc/GMT+5']],
  ] as const)('returns the timezone candidates for %s on both surfaces', async (query, ids) => {
    const result = await runToolContract(refTimezoneLookup, {
      query,
      at: '2026-01-15T12:00:00Z',
    });
    expect(result.isError).toBeFalsy();
    const output = refTimezoneLookup.output!.parse(result.structuredContent);
    expect(output.timezones.map((record) => record.iana_id)).toEqual(ids);
    const text = expectText(result.content);
    for (const id of ids) expect(text).toContain(`## ${id}\n`);
  });

  it.each([
    'America/Campo_Grande',
    'America/Cordoba',
    'America/Coyhaique',
    'America/Creston',
    'America/Cuiaba',
    'America/Fort_Nelson',
    'America/Juneau',
    'America/Mazatlan',
    'America/Moncton',
    'America/Porto_Velho',
    'America/Rankin_Inlet',
    'America/Scoresbysund',
    'Antarctica/Rothera',
    'Antarctica/Vostok',
    'Asia/Anadyr',
    'Asia/Barnaul',
    'Asia/Hebron',
    'Asia/Krasnoyarsk',
    'Asia/Magadan',
    'Asia/Samarkand',
    'Asia/Tomsk',
    'Asia/Yakutsk',
    'Australia/Melbourne',
    'Europe/Saratov',
    'Pacific/Kwajalein',
  ])('matches a tzdb group member by its own location in %s', (id) => {
    const location = id.slice(id.lastIndexOf('/') + 1);
    for (const query of [location.replaceAll('_', ' '), location.replaceAll('_', '-')]) {
      expect(getTimezoneService().conversionCandidates(query)).toEqual([id]);
    }
  });

  it.each([
    ['Córdoba', 'America/Cordoba'],
    ['Cuiabá', 'America/Cuiaba'],
    ['Mazatlán', 'America/Mazatlan'],
  ])('preserves city accents when choosing a group member for %s', (query, id) => {
    expect(getTimezoneService().conversionCandidates(query)).toEqual([id]);
  });

  it.each([
    ['US', 'country'],
    ['GMT+5', 'inverted'],
    ['UTC-5', 'inverted'],
  ])('gives actionable recovery when lookup by IANA rejects %s', async (query, hint) => {
    const result = await runToolContract(refTimezoneLookup, { query, by: 'iana' });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: { data: { reason: 'no_match', recovery: { hint: expect.stringContaining(hint) } } },
    });
    expect(expectText(result.content)).toContain(hint);
  });

  it('looks up America/New_York by exact IANA ID', async () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    const input = refTimezoneLookup.input.parse({ query: 'America/New_York', by: 'iana' });
    const result = await refTimezoneLookup.handler(input, ctx);
    expect(result.timezones).toHaveLength(1);
    expect(result.timezones[0]!.iana_id).toBe('America/New_York');
    expect(result.timezones[0]!.standard_offset_hours).toBe(-5);
    expect(result.evaluated_at).toBeTruthy();
  });

  it('looks up timezones for a country code', async () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    const input = refTimezoneLookup.input.parse({ query: 'JP', by: 'country' });
    const result = await refTimezoneLookup.handler(input, ctx);
    expect(result.timezones.length).toBeGreaterThan(0);
    expect(result.timezones[0]!.iana_id).toBeTruthy();
  });

  it('auto mode resolves Tokyo by city name', async () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    const input = refTimezoneLookup.input.parse({ query: 'Tokyo' });
    const result = await refTimezoneLookup.handler(input, ctx);
    expect(result.timezones.length).toBeGreaterThan(0);
    const tzId = result.timezones[0]!.iana_id;
    expect(tzId).toContain('Tokyo');
    expect(result.timezones[0]!.standard_offset_hours).toBe(9);
  });

  it('accepts at parameter for historical evaluation', async () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    // January is winter — EDT not active in New York
    const input = refTimezoneLookup.input.parse({
      query: 'America/New_York',
      by: 'iana',
      at: '2026-01-15T12:00:00',
    });
    const result = await refTimezoneLookup.handler(input, ctx);
    expect(result.timezones[0]!.dst_active).toBe(false);
    expect(result.timezones[0]!.current_offset_hours).toBe(-5);
  });

  it('accepts at parameter for summer DST evaluation', async () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    // July — EDT is active in New York (UTC-4)
    const input = refTimezoneLookup.input.parse({
      query: 'America/New_York',
      by: 'iana',
      at: '2026-07-15T12:00:00',
    });
    const result = await refTimezoneLookup.handler(input, ctx);
    expect(result.timezones[0]!.dst_active).toBe(true);
    expect(result.timezones[0]!.current_offset_hours).toBe(-4);
  });

  it('throws for unrecognized timezone', async () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    const input = refTimezoneLookup.input.parse({ query: 'Galaxy/FakeCity_9999', by: 'iana' });
    expect(() => refTimezoneLookup.handler(input, ctx)).toThrow(/No timezone matched/);
  });

  it('resolves UTC as a valid timezone', async () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    const input = refTimezoneLookup.input.parse({ query: 'UTC' });
    const result = await refTimezoneLookup.handler(input, ctx);
    expect(result.timezones.length).toBeGreaterThan(0);
    expect(result.timezones[0]!.iana_id).toBe('UTC');
  });

  it('resolves GMT as an alias for UTC', async () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    const input = refTimezoneLookup.input.parse({ query: 'GMT' });
    const result = await refTimezoneLookup.handler(input, ctx);
    expect(result.timezones.length).toBeGreaterThan(0);
    expect(result.timezones[0]!.iana_id).toBe('UTC');
  });

  it('formats output with IANA ID, offsets, and DST status', () => {
    const output = {
      timezones: [
        {
          iana_id: 'America/New_York',
          current_offset_hours: -4,
          standard_offset_hours: -5,
          dst_active: true,
          dst_abbreviation: 'EDT',
          previous_transition: null,
          next_transition: null,
          standard_abbreviation: 'EST',
          major_cities: ['New York', 'Boston', 'Baltimore', 'Miami', 'Atlanta', 'Philadelphia'],
          countries: ['US'],
        },
      ],
      evaluated_at: '2026-07-15T12:00:00.000Z',
      dataset_version: 'IANA tzdata 2026e, @vvo/tzdb 6.209.0',
    };
    const blocks = refTimezoneLookup.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('America/New_York');
    expect(text).toContain('-4');
    expect(text).toContain('-5');
    expect(text).toContain('Yes');
    expect(text).toContain('EDT');
    expect(text).toContain(
      '**Major cities:** New York, Boston, Baltimore, Miami, Atlanta, Philadelphia',
    );
    expect(text).toContain('2026-07-15');
    expect(text).toContain('**Dataset:** IANA tzdata 2026e, @vvo/tzdb 6.209.0');
  });

  it('formats multiple timezones for country lookup', () => {
    const output = {
      timezones: [
        {
          iana_id: 'America/New_York',
          current_offset_hours: -5,
          standard_offset_hours: -5,
          dst_active: false,
          dst_abbreviation: null,
          standard_abbreviation: 'EST',
          major_cities: ['New York'],
          previous_transition: null,
          next_transition: null,
          countries: ['US'],
        },
        {
          iana_id: 'America/Chicago',
          current_offset_hours: -6,
          standard_offset_hours: -6,
          dst_active: false,
          dst_abbreviation: null,
          standard_abbreviation: 'CST',
          major_cities: ['Chicago'],
          previous_transition: null,
          next_transition: null,
          countries: ['US'],
        },
      ],
      evaluated_at: '2026-01-15T12:00:00.000Z',
      dataset_version: 'IANA tzdata 2026e, @vvo/tzdb 6.209.0',
    };
    const blocks = refTimezoneLookup.format!(output);
    const text = expectText(blocks);
    expect(text).toContain('America/New_York');
    expect(text).toContain('America/Chicago');
    expect(text).toContain('Chicago');
  });

  it('auto mode answers a two-letter country code with the zones of that country', async () => {
    for (const [query, expected] of [
      ['JP', ['Asia/Tokyo']],
      ['gb', ['Europe/London']],
    ] as const) {
      const ctx = createMockContext({ errors: refTimezoneLookup.errors });
      const result = await refTimezoneLookup.handler(refTimezoneLookup.input.parse({ query }), ctx);
      expect(result.timezones.map((tz) => tz.iana_id)).toEqual(expected);
    }
  });

  it('resolves a location name written with spaces on both surfaces (#42)', async () => {
    const result = await runToolContract(refTimezoneLookup, {
      query: 'New York',
      at: '2026-01-15T12:00:00Z',
    });
    expect(result.isError).toBeFalsy();
    const structured = result.structuredContent as { timezones: { iana_id: string }[] };
    expect(structured.timezones.map((tz) => tz.iana_id)).toEqual(['America/New_York']);
    expect(expectText(result.content)).toContain('## America/New_York');
  });

  it('by "iana" resolves a location name written with spaces (#42)', async () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    const input = refTimezoneLookup.input.parse({ query: 'New York', by: 'iana' });
    const result = await refTimezoneLookup.handler(input, ctx);
    expect(result.timezones.map((tz) => tz.iana_id)).toEqual(['America/New_York']);
  });

  it('by "country" still rejects a location name as no_match', () => {
    const ctx = createMockContext({ errors: refTimezoneLookup.errors });
    const input = refTimezoneLookup.input.parse({ query: 'New York', by: 'country' });
    let thrown: unknown;
    try {
      refTimezoneLookup.handler(input, ctx);
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toMatchObject({ code: JsonRpcErrorCode.NotFound, data: { reason: 'no_match' } });
  });

  it('description examples name only queries that resolve', () => {
    expect(refTimezoneLookup.description).not.toContain('"NY"');
    const examples = [
      ...refTimezoneLookup.description.matchAll(/"([^"]+)" resolves to "([^"]+)"/g),
    ];
    expect(examples.length, 'the description names no example').toBeGreaterThan(0);
    for (const [, query, expected] of examples) {
      expect(getTimezoneService().conversionCandidates(query!)).toEqual([expected]);
    }
  });
});

describe('TimezoneService.conversionCandidates — queries that resolve today', () => {
  it.each([
    // tzdb mainCities keys, including the unaccented spelling of an accented city
    ['new york city', 'America/New_York'],
    ['los angeles', 'America/Los_Angeles'],
    ['buenos aires', 'America/Argentina/Buenos_Aires'],
    ['Sao Paulo', 'America/Sao_Paulo'],
    // raw accented mainCities strings, and a partially unaccented spelling of one
    ['São Paulo', 'America/Sao_Paulo'],
    ['Zürich', 'Europe/Zurich'],
    ['Łódź', 'Europe/Warsaw'],
    ['łodź', 'Europe/Warsaw'],
    // IANA IDs as-is, lowercased, uppercased; tzdb names the Intl list does not carry
    ['Asia/Tokyo', 'Asia/Tokyo'],
    ['asia/tokyo', 'Asia/Tokyo'],
    ['ASIA/TOKYO', 'Asia/Tokyo'],
    ['America/Argentina/Buenos_Aires', 'America/Argentina/Buenos_Aires'],
    ['Asia/Kolkata', 'Asia/Kolkata'],
    // an ID segment with and without underscores
    ['New_York', 'America/New_York'],
    ['Buenos_Aires', 'America/Buenos_Aires'],
    ['Tokyo', 'Asia/Tokyo'],
    ['Los Angeles', 'America/Los_Angeles'],
    ['Buenos Aires', 'America/Argentina/Buenos_Aires'],
    // UTC aliases
    ['utc', 'UTC'],
    ['GMT', 'UTC'],
    ['Etc/UTC', 'UTC'],
    ['etc/gmt', 'UTC'],
  ])('%s → %s', (query, expected) => {
    expect(getTimezoneService().conversionCandidates(query)).toEqual([expected]);
  });
});

describe('TimezoneService.conversionCandidates — location names written with spaces (#42)', () => {
  it.each([
    ['El Aaiun', 'Africa/El_Aaiun'],
    ['La Rioja', 'America/Argentina/La_Rioja'],
    ['Rio Gallegos', 'America/Argentina/Rio_Gallegos'],
    ['San Luis', 'America/Argentina/San_Luis'],
    ['Bahia Banderas', 'America/Bahia_Banderas'],
    ['Boa Vista', 'America/Boa_Vista'],
    ['Coral Harbour', 'America/Coral_Harbour'],
    ['Costa Rica', 'America/Costa_Rica'],
    ['Dawson Creek', 'America/Dawson_Creek'],
    ['El Salvador', 'America/El_Salvador'],
    ['Glace Bay', 'America/Glace_Bay'],
    ['Goose Bay', 'America/Goose_Bay'],
    ['Grand Turk', 'America/Grand_Turk'],
    ['Tell City', 'America/Indiana/Tell_City'],
    ['Lower Princes', 'America/Lower_Princes'],
    ['New York', 'America/New_York'],
    ['New Salem', 'America/North_Dakota/New_Salem'],
    ['Puerto Rico', 'America/Puerto_Rico'],
    ['St Barthelemy', 'America/St_Barthelemy'],
    ['St Johns', 'America/St_Johns'],
    ['St Kitts', 'America/St_Kitts'],
    ['St Lucia', 'America/St_Lucia'],
    ['St Thomas', 'America/St_Thomas'],
    ['St Vincent', 'America/St_Vincent'],
    ['Swift Current', 'America/Swift_Current'],
    ['Ho Chi Minh', 'Asia/Ho_Chi_Minh'],
    ['Kolkata', 'Asia/Kolkata'],
    ['Cape Verde', 'Atlantic/Cape_Verde'],
    ['Faroe', 'Atlantic/Faroe'],
    ['South Georgia', 'Atlantic/South_Georgia'],
    ['St Helena', 'Atlantic/St_Helena'],
    ['Broken Hill', 'Australia/Broken_Hill'],
    ['Isle of Man', 'Europe/Isle_of_Man'],
    // hyphenated segments written with spaces
    ['Blanc Sablon', 'America/Blanc-Sablon'],
    ['Port au Prince', 'America/Port-au-Prince'],
    ['Porto Novo', 'Africa/Porto-Novo'],
    ['Ust Nera', 'Asia/Ust-Nera'],
  ])('%s → %s', (query, expected) => {
    expect(getTimezoneService().conversionCandidates(query)).toEqual([expected]);
  });

  it.each([
    ['new york', 'America/New_York'],
    ['NEW YORK', 'America/New_York'],
    [' New  York ', 'America/New_York'],
    ['New-York', 'America/New_York'],
    ['St. Lucia', 'America/St_Lucia'],
    ['St. Johns', 'America/St_Johns'],
    ['Hồ Chí Minh', 'Asia/Ho_Chi_Minh'],
    ['Hồ Chí Minh'.normalize('NFD'), 'Asia/Ho_Chi_Minh'],
    ['Bahía Banderas', 'America/Bahia_Banderas'],
  ])('variant %j → %s', (query, expected) => {
    expect(getTimezoneService().conversionCandidates(query)).toEqual([expected]);
  });

  it.each([
    'NY',
    'North Dakota', // a middle segment spanning several zones
    'Eastern',
    'Ho Chi', // the location step matches whole names only
    'Honol',
    'Reykj',
    'Auckl',
    '',
    '   ',
    // a location name two IDs share (America/Buenos_Aires, America/Argentina/Buenos_Aires)
    'Buenos-Aires',
    // an Etc/ ID whose sign reads backwards (Etc/GMT-5 is UTC+5)
    'GMT 5',
  ])('%j stays unresolved', (query) => {
    expect(getTimezoneService().conversionCandidates(query)).toEqual([]);
  });
});

describe('TimezoneService.conversionCandidates — accented tzdb cities typed without accents (#42)', () => {
  it.each([
    ['Nis', 'Europe/Belgrade'],
    ['Kosice', 'Europe/Bratislava'],
    ['Petrzalka', 'Europe/Bratislava'],
    ['Niksic', 'Europe/Podgorica'],
    ['Iasi', 'Europe/Bucharest'],
    ['Constanta', 'Europe/Bucharest'],
    ['Shubra al Khaymah', 'Africa/Cairo'],
    ['Balti', 'Europe/Chisinau'],
    ['Khan Yunis', 'Asia/Gaza'],
    ['Jabalya', 'Asia/Gaza'],
    ['Liepaja', 'Europe/Riga'],
    ['Klaipeda', 'Europe/Vilnius'],
    ['Siauliai', 'Europe/Vilnius'],
    ['Petah Tiqva', 'Asia/Jerusalem'],
    ['Al Ahmadi', 'Asia/Kuwait'],
    ['Hawalli', 'Asia/Kuwait'],
    ['Sabah as Salim', 'Asia/Kuwait'],
    ['Al Farwaniyah', 'Asia/Kuwait'],
    ['Madinat Hamad', 'Asia/Bahrain'],
    ['Ar Rayyan', 'Asia/Qatar'],
    ['Izmir', 'Europe/Istanbul'],
    ['Herat', 'Asia/Kabul'],
    ['Mazar-e Sharif', 'Asia/Kabul'],
    ['Kandahar', 'Asia/Kabul'],
    ['Kulob', 'Asia/Dushanbe'],
    ['Dasoguz', 'Asia/Ashgabat'],
    ['Patan', 'Asia/Kathmandu'],
    ['Punakha', 'Asia/Thimphu'],
    ['Can Tho', 'Asia/Ho_Chi_Minh'],
    ['Hamhung', 'Asia/Pyongyang'],
  ])('%s → %s', (query, expected) => {
    expect(getTimezoneService().conversionCandidates(query)).toEqual([expected]);
  });
});

describe('TimezoneService.conversionCandidates — cost on long unmatched text', () => {
  it.each([
    ['a digit run', (n: number) => '1'.repeat(n)],
    ['an IANA path with a long separator run', (n: number) => `America/${' '.repeat(n)}x\n`],
    ['a malformed fixed offset', (n: number) => `+${'0'.repeat(n)}\nx`],
    ['one long line ending in a break', (n: number) => `${'x'.repeat(n)}\ny`],
    ['line breaks throughout', (n: number) => `x${'  \r\n'.repeat(n / 4)}`],
    ['precomposed accented letters', (n: number) => 'é'.repeat(n)],
    ['combining marks', (n: number) => `e${String.fromCodePoint(0x301).repeat(n)}`],
    [
      'mixed combining marks',
      (n: number) => `e${String.fromCodePoint(0x301, 0x327).repeat(n / 2)}`,
    ],
    ['separators and punctuation', (n: number) => `${"_- .'".repeat(n / 5)}a`],
  ])(
    'grows linearly over %s',
    (_shape, make) => {
      const svc = getTimezoneService();
      // Unmatched text runs every resolver step, the accent and separator fold included.
      expect(svc.conversionCandidates(make(LINEAR_BASE_CHARS))).toEqual([]);
      expectLinearCpuCost(make, (input) => svc.conversionCandidates(input), 100_000);
    },
    0,
  );
});

describe('refTimezoneLookup — strict ISO 8601 UTC-default at parsing (#65)', () => {
  it('evaluates offset-free, date-only, explicit-offset, and year-boundary at identically across TZ', async () => {
    const cases = [
      { query: 'America/New_York', at: '2026-03-08T03:00:00' },
      { query: 'America/New_York', at: '2026-03-08' },
      { query: 'America/New_York', at: '2026-03-08T03:00' },
      { query: 'America/New_York', at: '2026-03-08T03:00:00.500' },
      { query: 'America/New_York', at: '2026-03-08 03:00:00' },
      { query: 'America/New_York', at: '2026-03-08T03:00:00Z' },
      { query: 'America/New_York', at: '2026-03-08T05:00:00+02:00' },
      { query: 'America/New_York', at: '2026-03-07T22:00:00-0500' },
      { query: 'America/New_York', at: '2026-01-01T00:30:00Z' },
    ];
    type TzProbeResult = {
      tzOffset: number;
      results: Array<{
        evaluated_at: string;
        timezones: Array<{
          current_offset_hours: number;
          dst_active: boolean;
          standard_offset_hours: number;
        }>;
      }>;
    };

    const runWithTz = async (tz: string): Promise<TzProbeResult> => {
      const prevTz = process.env['TZ'];
      process.env['TZ'] = tz;
      try {
        const tzOffset = new Date(2026, 0, 1).getTimezoneOffset();
        const results = [];
        for (const args of cases) {
          const res = await runToolContract(refTimezoneLookup, args);
          results.push(res.structuredContent);
        }
        return { tzOffset, results } as TzProbeResult;
      } finally {
        if (prevTz === undefined) delete process.env['TZ'];
        else process.env['TZ'] = prevTz;
      }
    };

    const la = await runWithTz('America/Los_Angeles');
    const utc = await runWithTz('UTC');
    // Confirm host TZ genuinely shifted between evaluations.
    expect(la.tzOffset).toBe(480);
    expect(utc.tzOffset).toBe(0);
    expect(la.results).toEqual(utc.results);
    expect(la.results[0]).toMatchObject({
      evaluated_at: '2026-03-08T03:00:00.000Z',
      timezones: [{ current_offset_hours: -5, dst_active: false, standard_offset_hours: -5 }],
    });
    expect(la.results[1]?.evaluated_at).toBe('2026-03-08T00:00:00.000Z');
    expect(la.results[2]?.evaluated_at).toBe('2026-03-08T03:00:00.000Z');
    expect(la.results[3]?.evaluated_at).toBe('2026-03-08T03:00:00.500Z');
    expect(la.results[4]?.evaluated_at).toBe('2026-03-08T03:00:00.000Z');
    expect(la.results[5]?.evaluated_at).toBe('2026-03-08T03:00:00.000Z');
    expect(la.results[6]?.evaluated_at).toBe('2026-03-08T03:00:00.000Z');
    expect(la.results[7]?.evaluated_at).toBe('2026-03-08T03:00:00.000Z');
    expect(la.results[8]?.evaluated_at).toBe('2026-01-01T00:30:00.000Z');
  });

  it.each([
    ['2026-03-08', '2026-03-08T00:00:00.000Z', -5, false],
    ['2026-03-08T03:00', '2026-03-08T03:00:00.000Z', -5, false],
    ['2026-03-08T03:00:00', '2026-03-08T03:00:00.000Z', -5, false],
    ['2026-03-08T03:00:00.500', '2026-03-08T03:00:00.500Z', -5, false],
    ['2026-03-08 03:00:00', '2026-03-08T03:00:00.000Z', -5, false],
    ['2026-03-08T03:00:00Z', '2026-03-08T03:00:00.000Z', -5, false],
    ['2026-03-08T05:00:00+02:00', '2026-03-08T03:00:00.000Z', -5, false],
    ['2026-03-07T22:00:00-0500', '2026-03-08T03:00:00.000Z', -5, false],
    ['2026-01-01T00:30:00Z', '2026-01-01T00:30:00.000Z', -5, false],
  ])(
    'parses %s as %s deterministically on both surfaces',
    async (at, evaluatedAt, offsetHours, dstActive) => {
      const result = await runToolContract(refTimezoneLookup, {
        query: 'America/New_York',
        at,
      });
      expect(result.isError).toBeFalsy();
      expect(result.structuredContent).toMatchObject({
        evaluated_at: evaluatedAt,
        timezones: [
          {
            iana_id: 'America/New_York',
            current_offset_hours: offsetHours,
            dst_active: dstActive,
          },
        ],
      });
      expect(expectText(result.content)).toContain(`**Evaluated at:** ${evaluatedAt}`);
    },
  );

  it.each([
    '2026-02-30T12:00:00',
    '2026-02-29T12:00:00',
    '2026-03-08T25:00:00',
    '2026-03-08T12:60:00',
    '2026-03-08T12:00:60',
    '2026-03-08T12:00:00+25:00',
    '2026-03-08T12:00:00+02:60',
    '2026-03-08Z',
    'March 8, 2026 03:00:00',
    '2026/03/08',
    '2026-3-8',
  ])('rejects overflow or non-ISO at value %j as invalid_at', async (at) => {
    const result = await runToolContract(refTimezoneLookup, { query: 'America/New_York', at });
    expect(result.isError).toBe(true);
    expect(result.structuredContent).toMatchObject({
      error: {
        data: { reason: 'invalid_at' },
      },
    });
    expect(expectText(result.content)).toContain('invalid_at');
  });
});

describe('refTimezoneLookup — GeoNames city fallback (#67)', () => {
  it.each([
    ['Seattle', ['America/Los_Angeles'], ['US']],
    ['Washington', ['America/New_York'], ['US']],
    ['Boston', ['America/New_York'], ['US']],
    ['Atlanta', ['America/New_York'], ['US']],
    ['Miami', ['America/New_York'], ['US']],
    ['Las Vegas', ['America/Los_Angeles'], ['US']],
    ['Portland', ['America/Los_Angeles'], ['US']],
    ['Minneapolis', ['America/Chicago'], ['US']],
    ['Salt Lake City', ['America/Denver'], ['US']],
    ['Austin', ['America/Chicago'], ['US']],
    ['New Delhi', ['Asia/Kolkata'], ['IN']],
    ['Bangalore', ['Asia/Kolkata'], ['IN']],
    ['Chennai', ['Asia/Kolkata'], ['IN']],
    ['Pune', ['Asia/Kolkata'], ['IN']],
    ['Frankfurt', ['Europe/Berlin'], ['DE']],
    ['Edinburgh', ['Europe/London'], ['GB']],
    ['Shenzhen', ['Asia/Shanghai'], ['CN']],
    ['Odesa', ['Europe/Kyiv'], ['UA']],
    ['Vitebsk', ['Europe/Minsk'], ['BY']],
    ['Shihezi', ['Asia/Shanghai'], ['CN']],
    ['Korla', ['Asia/Shanghai'], ['CN']],
    ['Aqsu', ['Asia/Shanghai'], ['CN']],
    ['Saint Paul', ['America/Chicago'], ['US']],
    ['Cologne', ['Europe/Berlin'], ['DE']],
    ['Seville', ['Europe/Madrid'], ['ES']],
    ['Hanover', ['Europe/Berlin'], ['DE']],
    ['Ghent', ['Europe/Brussels'], ['BE']],
    ['Chittagong', ['Asia/Dhaka'], ['BD']],
    ['Mecca', ['Asia/Riyadh'], ['SA']],
    ['Medina', ['Asia/Riyadh'], ['SA']],
    ['Marrakech', ['Africa/Casablanca'], ['MA']],
    ['Quebec City', ['America/Toronto'], ['CA']],
    // Non-primary tzdb group zone populated with matched GeoNames country code
    ['Grand Rapids', ['America/Detroit'], ['US']],
  ] as const)('resolves %s to %j with countries %j', async (query, ids, countries) => {
    const result = await runToolContract(refTimezoneLookup, {
      query,
      at: '2026-01-15T12:00:00Z',
    });
    expect(result.isError).toBeFalsy();
    const output = refTimezoneLookup.output!.parse(result.structuredContent);
    expect(output.timezones.map((r) => r.iana_id)).toEqual(ids);
    expect(output.timezones[0]!.countries).toEqual(countries);
    const text = expectText(result.content);
    expect(text).toContain(`## ${ids[0]}\n`);
    expect(text).toContain(`**Countries:** ${countries.join(', ')}`);
  });

  it.each([
    [
      'St Petersburg',
      [
        { iana_id: 'America/New_York', countries: ['US'] },
        { iana_id: 'Europe/Moscow', countries: ['RU'] },
      ],
    ],
    [
      'St. Petersburg',
      [
        { iana_id: 'America/New_York', countries: ['US'] },
        { iana_id: 'Europe/Moscow', countries: ['RU'] },
      ],
    ],
    [
      'Springfield',
      [
        { iana_id: 'America/Chicago', countries: ['US'] },
        { iana_id: 'America/New_York', countries: ['US'] },
      ],
    ],
    [
      'Cambridge',
      [
        { iana_id: 'America/New_York', countries: ['US'] },
        { iana_id: 'America/Toronto', countries: ['CA'] },
        { iana_id: 'Europe/London', countries: ['GB'] },
      ],
    ],
    [
      'Richmond',
      [
        { iana_id: 'America/Los_Angeles', countries: ['US'] },
        { iana_id: 'America/New_York', countries: ['US'] },
        { iana_id: 'America/Vancouver', countries: ['CA'] },
      ],
    ],
  ] as const)(
    'returns all zones and populated countries for ambiguous %s',
    async (query, expected) => {
      const result = await runToolContract(refTimezoneLookup, {
        query,
        at: '2026-01-15T12:00:00Z',
      });
      expect(result.isError).toBeFalsy();
      const output = refTimezoneLookup.output!.parse(result.structuredContent);
      expect(output.timezones.map((r) => ({ iana_id: r.iana_id, countries: r.countries }))).toEqual(
        expected,
      );
      const text = expectText(result.content);
      for (const item of expected) {
        expect(text).toContain(`## ${item.iana_id}\n`);
      }
    },
  );

  it('has no country-mode zone for Kosovo', async () => {
    const result = await runToolContract(refTimezoneLookup, { query: 'XK', by: 'country' });
    expect(result.structuredContent).toMatchObject({ error: { data: { reason: 'no_match' } } });
    expect(expectText(result.content)).toContain('(reason no_match');
  });

  it.each(['Kosovo', 'XK'])('avoids an unavailable country lookup for %s', async (query) => {
    for (const by of ['auto', 'iana', 'country'] as const) {
      const result = await runToolContract(refTimezoneLookup, { query, by });
      const hint =
        by === 'country'
          ? 'No zones are listed for XK. Use the exact IANA ID for the location in iana mode.'
          : 'No zones are listed for XK. Use the exact IANA ID for the location.';
      expect(result.structuredContent).toMatchObject({
        error: { data: { reason: 'no_match', recovery: { hint } } },
      });
      expect(expectText(result.content)).toContain(hint);
    }
  });

  it.each(['Armenia', ' ARMÉNIA '])('directs %s to country lookup', async (query) => {
    for (const by of ['auto', 'iana'] as const) {
      const result = await runToolContract(refTimezoneLookup, { query, by });
      const hint = 'ref_timezone_lookup with {"query":"AM","by":"country"}';
      expect(result.structuredContent).toMatchObject({
        error: { data: { reason: 'no_match', recovery: { hint: expect.stringContaining(hint) } } },
      });
      expect(expectText(result.content)).toContain(hint);
    }
    const retry = await runToolContract(refTimezoneLookup, { query: 'AM', by: 'country' });
    expect(retry.structuredContent).toMatchObject({ timezones: [{ iana_id: 'Asia/Yerevan' }] });
    expect(expectText(retry.content)).toContain('Asia/Yerevan');
  });

  it('keeps existing tzdb/IANA cities unambiguous and rejects ISO country codes in iana mode (#48)', async () => {
    for (const [query, expected] of [
      ['London', ['Europe/London']],
      ['Madrid', ['Europe/Madrid']],
      ['Athens', ['Europe/Athens']],
      ['Barcelona', ['Europe/Madrid']],
      ['Vancouver', ['America/Vancouver']],
      ['San Jose', ['America/Los_Angeles']],
      ['San José', ['America/Costa_Rica']],
      ['Montréal', ['America/Montreal']],
      ['Canberra', ['Australia/Canberra']],
      ['Kingston', ['America/Jamaica', 'Pacific/Norfolk']],
      ['Jamaica', ['America/Jamaica']],
      ['Djibouti', ['Africa/Djibouti']],
      ['Hong Kong', ['Asia/Hong_Kong']],
      ['Singapore', ['Asia/Singapore']],
      ['Sucre', ['America/La_Paz']],
      ['Wujiaqu', ['Asia/Urumqi']],
    ] as const) {
      expect(getTimezoneService().conversionCandidates(query)).toEqual(expected);
    }

    // BO is Bolivia's ISO country code, not Sierra Leone's city Bo (#48)
    const boAuto = await runToolContract(refTimezoneLookup, {
      query: 'BO',
      at: '2026-01-15T12:00:00Z',
    });
    expect(boAuto.isError).toBeFalsy();
    expect(refTimezoneLookup.output!.parse(boAuto.structuredContent).timezones[0]!.iana_id).toBe(
      'America/La_Paz',
    );

    const boIana = await runToolContract(refTimezoneLookup, { query: 'BO', by: 'iana' });
    expect(boIana.isError).toBe(true);
    expect(boIana.structuredContent).toMatchObject({
      error: {
        data: { reason: 'no_match', recovery: { hint: expect.stringContaining('country') } },
      },
    });

    // SE is Sweden's ISO country code, not accent-stripped "Sé" (Asia/Macau); exact "Sé" still resolves
    const seIana = await runToolContract(refTimezoneLookup, { query: 'SE', by: 'iana' });
    expect(seIana.isError).toBe(true);
    expect(seIana.structuredContent).toMatchObject({
      error: {
        data: { reason: 'no_match', recovery: { hint: expect.stringContaining('country') } },
      },
    });
    expect(getTimezoneService().conversionCandidates('Sé')).toEqual(['Asia/Macau']);
  });

  it('resolves whitespace-padded tzdb cities through the primary tier instead of falling through to GeoNames', () => {
    expect(getTimezoneService().conversionCandidates('  Kingston  ')).toEqual([
      'America/Jamaica',
      'Pacific/Norfolk',
    ]);
  });

  it('exposes dataset_version at response root (not per item) on structuredContent and content (#71)', async () => {
    const result = await runToolContract(refTimezoneLookup, {
      query: 'America/New_York',
      at: '2026-01-15T12:00:00Z',
    });
    expect(result.isError).toBeFalsy();
    const sc = result.structuredContent as {
      timezones: Array<Record<string, unknown>>;
      dataset_version?: string;
    };
    expect(sc.dataset_version).toMatch(expectedTimezoneDatasetVersionPattern());
    for (const item of sc.timezones) {
      expect('dataset_version' in item).toBe(false);
    }
    expect(expectText(result.content)).toContain(`**Dataset:** ${sc.dataset_version}`);
  });
});

describe('refTimezoneLookup — linear-time cost on pathological at strings (#65)', () => {
  it.each([
    ['repeated ISO prefix', (n: number) => '2026-03-08T03:00:00'.repeat(Math.ceil(n / 19))],
    ['leading/trailing CRLF whitespace', (n: number) => `2026-03-08${'  \r\n'.repeat(n / 4)}!`],
    ['nested punctuation and digits', (n: number) => `${'§1 x'.repeat(n / 4)}\ny`],
  ])(
    'rejects %s in linear time',
    (_shape, make) => {
      const ctx = createMockContext({ errors: refTimezoneLookup.errors });
      const runInvalid = (at: string) => {
        try {
          refTimezoneLookup.handler({ query: 'UTC', by: 'iana', at }, ctx);
        } catch {
          // expected invalid_at
        }
      };
      runInvalid(make(LINEAR_BASE_CHARS));
      expectLinearCpuCost(make, runInvalid);
    },
    0,
  );
});
