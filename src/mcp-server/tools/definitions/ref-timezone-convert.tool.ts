/**
 * @fileoverview Tool for converting a local datetime from one timezone to another.
 * @module mcp-server/tools/definitions/ref-timezone-convert
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import {
  abbreviationRecovery,
  candidateRecovery,
  timezoneRecovery,
} from '@/services/timezone/timezone-resolver.js';
import {
  DATASET_VERSION,
  getTimezoneService,
  projectInstant,
} from '@/services/timezone/timezone-service.js';
import type { AmbiguousOccurrence } from '@/services/timezone/types.js';
import { escapeCallerText, quoteCallerFilter } from '@/services/unicode/display-escape.js';

const target = z.object({
  datetime: z.string().describe('Equivalent local datetime in the target timezone.'),
  tz: z.string().describe('Resolved target ID or signed offset.'),
  offset: z
    .string()
    .describe('UTC offset at the converted moment, including historical seconds when needed.'),
});
const queryField = z.string().describe('Original entry in more_to_tz.');
const unresolvedTarget = z.object({
  query: queryField,
  index: z.number().int().describe('Zero-based index in more_to_tz.'),
  reason: z
    .enum(['over_limit', 'ambiguous', 'abbreviation', 'unrecognized'])
    .describe('Why this target could not be converted.'),
  candidates: z
    .array(z.string())
    .optional()
    .describe('Candidate IANA IDs for an ambiguous location or abbreviation.'),
  candidate_details: z
    .array(
      z
        .object({
          iana_id: z.string().describe('Candidate timezone ID.'),
          countries: z.array(z.string()).describe('ISO alpha-2 countries where listed.'),
        })
        .describe('One candidate ID and its country codes.'),
    )
    .optional()
    .describe('Candidate IDs with country labels.'),
  hint: z.string().describe('How to retry this target.'),
});

export const refTimezoneConvert = tool('ref_timezone_convert', {
  title: 'Timezone Conversion',
  description:
    'Convert a local datetime to one or more timezones with UTC offsets. Supply IANA IDs, unambiguous city names, or signed offsets like +05:30. Repeated local times default to the earlier occurrence with a notice naming both instants. Set occurrence to later for the second. An invalid source or primary target fails the call. Additional targets that cannot be converted appear in unresolved.',
  annotations: { readOnlyHint: true, openWorldHint: false },

  input: z.object({
    datetime: z
      .string()
      .regex(
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/,
        'Datetime must be ISO 8601 local time without an offset, e.g. "2026-05-24T15:30:00".',
      )
      .describe(
        'Local datetime in ISO 8601 format without timezone offset (e.g., "2026-05-24T15:30:00"). Do not include "Z" or an offset suffix.',
      ),
    from_tz: z
      .string()
      .describe(
        'Source IANA timezone ID or unambiguous city name (e.g., "Asia/Tokyo" or "Tokyo").',
      ),
    to_tz: z
      .string()
      .describe(
        'Target IANA timezone ID or unambiguous city name (e.g., "America/New_York" or "New York").',
      ),
    more_to_tz: z
      .array(z.string())
      .optional()
      .describe(
        'Up to 100 additional targets, in order. Entries past 100 are reported in unresolved.',
      ),
    occurrence: z
      .enum(['earlier', 'later'])
      .default('earlier')
      .describe(
        'Instant to use when datetime repeats because clocks moved back ("earlier" or "later"). Ignored for non-repeated times.',
      ),
  }),

  inputAliases: {
    time: 'datetime',
    local_time: 'datetime',
    source_tz: 'from_tz',
    source_timezone: 'from_tz',
    from_timezone: 'from_tz',
    target_tz: 'to_tz',
    target_timezone: 'to_tz',
    to_timezone: 'to_tz',
  },

  output: z.object({
    source: z
      .object({
        datetime: z
          .string()
          .describe('Input local datetime echoed back (e.g., "2026-05-24T15:30:00").'),
        tz: z.string().describe('Resolved source IANA timezone ID.'),
        offset: z.string().describe('UTC offset at the source datetime (e.g., "+09:00").'),
      })
      .describe('Source datetime details.'),
    target: target.describe('Target datetime details.'),
    more_targets: z
      .array(
        target
          .extend({ query: queryField })
          .describe('A converted additional target with its original query.'),
      )
      .optional()
      .describe('Converted additional targets, in input order including duplicates.'),
    unresolved: z
      .array(unresolvedTarget.describe('One unresolved target and retry guidance.'))
      .optional()
      .describe('Failed additional targets and entries past the limit.'),
    utc_equivalent: z
      .string()
      .describe('The UTC equivalent of the input datetime (ISO 8601 with Z suffix).'),
    dataset_version: z
      .string()
      .describe('Bundled IANA timezone rules and @vvo/tzdb metadata versions.'),
  }),

  enrichment: {
    notice: z
      .string()
      .optional()
      .describe(
        'Present only when datetime repeats because clocks moved back, usually at the end of DST. Names the selected occurrence, both valid offsets and UTC instants, and how to select the other occurrence.',
      ),
  },

  enrichmentTrailer: {
    notice: {
      render: (notice) => (notice === undefined ? '' : `> ${escapeMarkdownInline(notice)}`),
    },
  },

  errors: [
    {
      reason: 'invalid_timezone',
      severity: 'notice',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Source or target timezone ID is unrecognized or matches multiple zones.',
      recovery: 'Use ref_timezone_lookup to find the correct IANA ID for the desired location.',
    },
    {
      reason: 'invalid_datetime',
      severity: 'notice',
      code: JsonRpcErrorCode.ValidationError,
      when: 'Datetime has out-of-range calendar components (e.g. month 13, February 30) or falls in a daylight-saving spring-forward gap that never occurs in the source timezone. (Malformed format is rejected by the input schema.)',
      recovery:
        'Use a real calendar date and 24-hour time; if the moment is during a spring-forward transition, choose a time outside the skipped transition window.',
    },
  ],

  handler(input, ctx) {
    // Datetime *format* is enforced by the input schema's regex. The handler validates
    // semantic convertibility: timezones first, then calendar range + DST-gap.
    const svc = getTimezoneService();
    const year = Number(input.datetime.slice(0, 4));
    const resolve = (query: string) => {
      const details = svc.conversionCandidateDetails(query);
      if (details.length > 1)
        return { reason: 'ambiguous', data: candidateRecovery(details) } as const;
      if (details[0]) return { id: details[0].iana_id } as const;
      const hint = timezoneRecovery(query, svc);
      const suggestions = !hint && abbreviationRecovery(query, year);
      if (suggestions) return { reason: 'abbreviation', data: suggestions } as const;
      return {
        reason: 'unrecognized',
        data: {
          recovery: { hint: hint ?? 'Use ref_timezone_lookup to find the correct IANA ID.' },
        },
      } as const;
    };
    const resolveOperand = (query: string, side: 'source' | 'target') => {
      const resolution = resolve(query);
      if (resolution.id !== undefined) return resolution.id;
      const label = resolution.reason === 'ambiguous' ? 'Ambiguous' : 'Unrecognized';
      const message = `${label} ${side} timezone "${escapeCallerText(query)}".`;
      throw ctx.fail('invalid_timezone', message, resolution.data);
    };
    const resolvedFrom = resolveOperand(input.from_tz, 'source');
    const resolvedTo = resolveOperand(input.to_tz, 'target');
    // Reject out-of-range wall-clock dates (e.g. Feb 30) and DST spring-forward gaps against
    // the now-validated source zone, rather than letting convert() silently normalize them.
    const dtIssue = svc.validateConvertibleDatetime(input.datetime, resolvedFrom);
    if (dtIssue) {
      throw ctx.fail('invalid_datetime', dtIssue.message, { recovery: { hint: dtIssue.hint } });
    }
    const { result, repeated, utcMs } = svc.convert(
      input.datetime,
      resolvedFrom,
      resolvedTo,
      ctx,
      input.occurrence,
    );
    if (repeated) {
      const other: AmbiguousOccurrence = repeated.selected === 'earlier' ? 'later' : 'earlier';
      ctx.enrich.notice(
        `Repeated local time after clocks moved back in ${resolvedFrom}: used ${repeated.selected} occurrence (earlier: UTC${repeated.earlier.offset} / ${repeated.earlier.utc_equivalent}; later: UTC${repeated.later.offset} / ${repeated.later.utc_equivalent}). Pass occurrence: "${other}" to select the ${other} instant.`,
      );
    }
    const primary = { ...result, dataset_version: DATASET_VERSION };
    if (!input.more_to_tz) return primary;
    const more_targets = [];
    const unresolved: z.infer<typeof unresolvedTarget>[] = [];
    for (const [index, query] of input.more_to_tz.entries()) {
      if (index >= 100) {
        unresolved.push({
          index,
          query,
          reason: 'over_limit',
          hint: 'Send this target in another call with at most 100 additional targets.',
        });
        continue;
      }
      const resolution = resolve(query);
      if (resolution.id !== undefined) {
        more_targets.push({ query, ...projectInstant(resolution.id, utcMs) });
      } else {
        const { reason, data } = resolution;
        const { recovery, ...details } = data;
        unresolved.push({
          index,
          query,
          reason,
          ...details,
          hint:
            reason === 'unrecognized'
              ? recovery.hint
              : 'Retry with an exact IANA ID from the candidates.',
        });
      }
    }
    return { ...primary, more_targets, unresolved };
  },

  format: (result) => {
    const lines = [
      `**Source:** ${result.source.datetime} (${result.source.tz}, UTC${result.source.offset})`,
      `**Target:** ${result.target.datetime} (${result.target.tz}, UTC${result.target.offset})`,
      `**UTC equivalent:** ${result.utc_equivalent}`,
      `**Dataset:** ${result.dataset_version}`,
    ];
    for (const extra of result.more_targets ?? []) {
      lines.push(
        `**Target ${escapeMarkdownInline(quoteCallerFilter(extra.query))}:** ${extra.datetime} (${extra.tz}, UTC${extra.offset})`,
      );
    }
    for (const failure of result.unresolved ?? []) {
      lines.push(
        `**Unresolved [${failure.index}]** ${escapeMarkdownInline(quoteCallerFilter(failure.query))} (${failure.reason}): ${failure.hint}`,
      );
      const labels = new Map(failure.candidates?.map((id) => [id, id]));
      for (const { iana_id, countries } of failure.candidate_details ?? []) {
        labels.set(iana_id, countries.length ? `${iana_id} (${countries.join('/')})` : iana_id);
      }
      if (labels.size) lines.push(`**Candidates:** ${[...labels.values()].join(', ')}`);
    }
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
