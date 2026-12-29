/**
 * @fileoverview Tool for looking up timezone info by IANA ID, country code, or complete location name.
 * @module mcp-server/tools/definitions/ref-timezone-lookup
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { abbreviationRecovery, timezoneRecovery } from '@/services/timezone/timezone-resolver.js';
import { transitionFields } from '@/services/timezone/timezone-schema.js';
import { DATASET_VERSION, getTimezoneService } from '@/services/timezone/timezone-service.js';
import type { TimezoneTransition } from '@/services/timezone/types.js';
import { escapeCallerText } from '@/services/unicode/display-escape.js';

const ISO_AT_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[Tt ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(?:([Zz])|([+-])(\d{2}):?(\d{2}))?)?$/;

/**
 * Strictly parses ISO 8601 date (`YYYY-MM-DD`) or datetime
 * (`YYYY-MM-DD[T ]HH:mm[:ss[.sss]][Z|±HH:MM|±HHMM]`), interpreting offset-free values as UTC
 * and rejecting calendar/time/offset overflows and non-ISO strings regardless of host `TZ`.
 */
function parseIsoAt(raw: string): Date | undefined {
  const trimmed = raw.trim();
  if (trimmed.length > 40) return undefined;
  const match = ISO_AT_RE.exec(trimmed);
  if (!match) return undefined;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = match[4] !== undefined ? Number(match[4]) : 0;
  const minute = match[5] !== undefined ? Number(match[5]) : 0;
  const second = match[6] !== undefined ? Number(match[6]) : 0;
  const ms = match[7] !== undefined ? Number(match[7].slice(0, 3).padEnd(3, '0')) : 0;

  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59 || second > 59) {
    return undefined;
  }

  const wall = new Date(0);
  wall.setUTCFullYear(year, month - 1, day);
  wall.setUTCHours(hour, minute, second, ms);
  if (
    wall.getUTCFullYear() !== year ||
    wall.getUTCMonth() !== month - 1 ||
    wall.getUTCDate() !== day
  ) {
    return undefined;
  }

  let offsetMinutes = 0;
  if (match[9] !== undefined) {
    const offHour = Number(match[10]);
    const offMin = Number(match[11]);
    if (offHour > 23 || offMin > 59) return undefined;
    offsetMinutes = (match[9] === '+' ? 1 : -1) * (offHour * 60 + offMin);
  }

  const parsed = new Date(wall.getTime() - offsetMinutes * 60_000);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}

const TimezoneRecordSchema = z.object({
  ...transitionFields,
  iana_id: z.string().describe('IANA timezone identifier (e.g., "America/New_York").'),
  current_offset_hours: z
    .number()
    .describe('Current UTC offset in hours (e.g., -5.0 for UTC-05:00).'),
  standard_offset_hours: z.number().describe('Standard (non-DST) UTC offset in hours.'),
  dst_active: z.boolean().describe('Whether daylight saving time is currently active.'),
  dst_abbreviation: z
    .string()
    .nullable()
    .describe(
      'DST timezone abbreviation (e.g., "EDT"), or null when DST not active or timezone has no DST.',
    ),
  standard_abbreviation: z
    .string()
    .nullable()
    .describe('Standard timezone abbreviation (e.g., "EST").'),
  major_cities: z.array(z.string()).describe('Major cities in this timezone.'),
  countries: z.array(z.string()).describe('ISO alpha-2 country codes observing this timezone.'),
});

export const refTimezoneLookup = tool('ref_timezone_lookup', {
  title: 'Timezone Lookup',
  description:
    'Get offsets, DST status, previous and next clock changes, and major cities by IANA ID, ISO alpha-2 country code, or complete city or IANA location name. Returns all matching zones for a country code or ambiguous city. "Tokyo" resolves to "Asia/Tokyo", "New York" to "America/New_York". Non-IANA abbreviations can return suggested IDs for the requested year.',
  annotations: { readOnlyHint: true, openWorldHint: false },

  input: z.object({
    query: z
      .string()
      .describe(
        'IANA timezone ID (e.g., "America/New_York"), ISO alpha-2 country code (e.g., "US"), or a complete city or IANA location name (e.g., "Tokyo", "New York", "St Lucia").',
      ),
    by: z
      .enum(['iana', 'country', 'auto'])
      .default('auto')
      .describe(
        'Lookup mode: auto tries a two-letter country code first, then IANA ID, city, and location-name matching; iana runs that matching without the country-code step; country matches an ISO alpha-2 code only.',
      ),
    at: z
      .string()
      .optional()
      .describe(
        'ISO 8601 date or datetime to evaluate timezone state at a specific moment (e.g., "2026-01-15", "2026-01-15T12:00:00Z", or "2026-01-15T12:00:00+02:00"). Offset-free values are treated as UTC. Defaults to current time.',
      ),
  }),

  output: z.object({
    timezones: z
      .array(TimezoneRecordSchema.describe('Timezone record with offset and DST info.'))
      .describe(
        'Matching timezone records. Country codes and ambiguous names can return multiple records.',
      ),
    evaluated_at: z
      .string()
      .describe('ISO 8601 UTC datetime at which timezone state was evaluated.'),
    dataset_version: z
      .string()
      .describe('Bundled IANA timezone rules and @vvo/tzdb metadata versions.'),
  }),

  errors: [
    {
      reason: 'no_match',
      severity: 'notice',
      code: JsonRpcErrorCode.NotFound,
      when: 'No timezone matched the query.',
      recovery:
        'Use an exact IANA timezone ID (e.g., "America/New_York", "Europe/London", "Asia/Tokyo") or a valid two-letter ISO country code (e.g., "US", "GB").',
    },
    {
      reason: 'invalid_at',
      severity: 'notice',
      code: JsonRpcErrorCode.ValidationError,
      when: 'The at parameter is not a valid ISO 8601 date or datetime string.',
      recovery:
        'Use ISO 8601 format such as "2026-01-15", "2026-01-15T12:00:00", "2026-01-15T12:00:00Z", or "2026-01-15T12:00:00+02:00". Offset-free values are treated as UTC.',
    },
  ],

  handler(input, ctx) {
    let atDate: Date | undefined;
    if (input.at?.trim()) {
      const parsed = parseIsoAt(input.at);
      if (!parsed) {
        throw ctx.fail(
          'invalid_at',
          `Invalid at value "${escapeCallerText(input.at)}". Use ISO 8601 format, e.g., "2026-01-15T12:00:00Z" (offset-free values are treated as UTC).`,
        );
      }
      atDate = parsed;
    }

    if (!input.query.trim()) {
      throw ctx.fail(
        'no_match',
        'Empty query. Provide an IANA timezone ID, country code, or city name.',
      );
    }
    const service = getTimezoneService();
    atDate ??= new Date();
    const timezones = service.lookup(input.query, input.by, atDate, ctx);
    if (!timezones) {
      const hint = timezoneRecovery(input.query, service, input.by);
      const suggestions =
        !hint && input.by !== 'country'
          ? abbreviationRecovery(input.query, atDate.getUTCFullYear())
          : undefined;
      if (suggestions)
        throw ctx.fail(
          'no_match',
          `Multiple locations can share an abbreviation. "${escapeCallerText(input.query)}" was used in ${atDate.getUTCFullYear()}.`,
          suggestions,
        );
      const message = `No timezone matched "${escapeCallerText(input.query)}".`;
      throw ctx.fail(
        'no_match',
        hint
          ? message
          : `${message} Use an exact IANA timezone ID (e.g., "America/New_York"), a two-letter ISO country code (e.g., "US"), or a major city name.`,
        hint ? { recovery: { hint } } : undefined,
      );
    }
    return {
      timezones,
      evaluated_at: atDate.toISOString(),
      dataset_version: DATASET_VERSION,
    };
  },

  format: (result) => {
    const lines: string[] = [
      `**Evaluated at:** ${result.evaluated_at}`,
      `**Dataset:** ${result.dataset_version}`,
      '',
    ];
    for (const tz of result.timezones) {
      const dstStr = tz.dst_active ? `Yes (${tz.dst_abbreviation ?? ''})` : `No`;
      lines.push(`## ${tz.iana_id}`);
      lines.push(
        `**Current offset:** UTC${tz.current_offset_hours >= 0 ? '+' : ''}${tz.current_offset_hours}`,
      );
      lines.push(
        `**Standard offset:** UTC${tz.standard_offset_hours >= 0 ? '+' : ''}${tz.standard_offset_hours}`,
      );
      lines.push(`**DST active:** ${dstStr}`);
      lines.push(`**Standard abbreviation:** ${tz.standard_abbreviation ?? 'N/A'}`);
      if (tz.major_cities.length > 0) lines.push(`**Major cities:** ${tz.major_cities.join(', ')}`);
      if (tz.countries.length > 0) lines.push(`**Countries:** ${tz.countries.join(', ')}`);
      lines.push(renderTransition('Previous', tz.previous_transition));
      lines.push(renderTransition('Next', tz.next_transition));
      lines.push('');
    }
    return [{ type: 'text', text: lines.join('\n') }];
  },
});

function renderTransition(label: string, change: TimezoneTransition | null) {
  if (!change) return `**${label} transition:** none`;
  return `**${label} transition:** ${change.at} · ${change.local_before} (${change.offset_before}) → ${change.local_after} (${change.offset_after}) · DST after: ${change.dst_after}`;
}
