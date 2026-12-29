/**
 * @fileoverview Tool for looking up an HTTP status code by number or description keyword.
 * @module mcp-server/tools/definitions/ref-http-status
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import {
  DATASET_VERSION,
  getHttpStatusService,
} from '@/services/http-status/http-status-service.js';
import { escapeCallerText } from '@/services/unicode/display-escape.js';

const AlternativeSchema = z.object({
  code: z.number().int().describe('HTTP status code.'),
  reason_phrase: z.string().describe('Reason phrase.'),
  category: z.string().describe('Status code category.'),
});

export const refHttpStatus = tool('ref_http_status', {
  title: 'HTTP Status Code Lookup',
  description:
    'Look up an HTTP status by number, status line, former name or keyword. Returns the reason phrase, description, category (1xx Informational, 2xx Success, 3xx Redirection, 4xx Client Error, 5xx Server Error), IANA status, default cacheability and defining RFC or draft. A pasted phrase must match the code. Keyword results rank exact phrases and aliases first, then phrase, description and category matches, with ties in code order and other matches in alternatives.',
  annotations: { readOnlyHint: true, openWorldHint: false },

  input: z.object({
    query: z
      .string()
      .describe(
        'Numeric status code (e.g., "404" or "422") or descriptive keyword (e.g., "not found", "too many requests", "unprocessable").',
      ),
  }),

  output: z.object({
    code: z.number().int().describe('HTTP status code number.'),
    reason_phrase: z.string().describe('IANA reason phrase (e.g., "Not Found").'),
    description: z
      .string()
      .describe('Human-readable description of when and why this status is used.'),
    category: z
      .string()
      .describe(
        'Status code category (1xx Informational, 2xx Success, 3xx Redirection, 4xx Client Error, 5xx Server Error).',
      ),
    registry_status: z
      .enum(['assigned', 'unused', 'temporary', 'obsoleted'])
      .describe(
        'IANA registration status. Codes 306 and 418 are unused. Temporary registrations include the expiry in the description.',
      ),
    cacheable: z
      .boolean()
      .describe(
        'Whether this status code is cacheable by default per its defining RFC (RFC 9110 §15.1, or RFC 7725 §3 for 451).',
      ),
    rfc: z.string().describe('Defining RFC or Internet-Draft identifier.'),
    rfc_section: z
      .string()
      .nullable()
      .describe('RFC section number (e.g., "15.5.5"), or null if not applicable.'),
    alternatives: z
      .array(AlternativeSchema.describe('An alternative HTTP status code that also matched.'))
      .optional()
      .describe(
        'Other status codes that matched the keyword query. Present only for keyword searches with multiple matches.',
      ),
    dataset_version: z.string().describe('Bundled HTTP status code registry dataset version.'),
  }),

  errors: [
    {
      reason: 'no_match',
      severity: 'notice',
      code: JsonRpcErrorCode.NotFound,
      when: 'No HTTP status code matched the query.',
      recovery:
        'Use the numeric code directly (e.g., "404"), or try broader keywords like "not found", "server error", or "redirect".',
    },
  ],

  handler(input, ctx) {
    const trimmed = input.query.trim();
    if (!trimmed) {
      throw ctx.fail(
        'no_match',
        'Empty query. Provide a numeric code (e.g., "404") or a keyword (e.g., "not found").',
      );
    }
    const result = getHttpStatusService().lookup(input.query, ctx);
    if (!result) {
      const msg = /^\d+$/.test(trimmed)
        ? `HTTP status code ${trimmed} is not a registered IANA code. Use the numeric code directly or search with a keyword.`
        : `No HTTP status code matched "${escapeCallerText(input.query)}". Try the numeric code directly (e.g., "404"), or keywords like "not found", "unauthorized", "too many requests".`;
      throw ctx.fail('no_match', msg);
    }
    return { ...result, dataset_version: DATASET_VERSION };
  },

  format: (result) => {
    const lines = [
      `# ${result.code} ${result.reason_phrase}`,
      `**Category:** ${result.category}`,
      `**Registry status:** ${result.registry_status}`,
      `**Cacheable:** ${result.cacheable ? 'Yes' : 'No'}`,
      `**${result.rfc.startsWith('draft-') ? 'Draft' : 'RFC'}:** ${result.rfc}${result.rfc_section ? ` §${result.rfc_section}` : ''}`,
      `**Dataset:** ${result.dataset_version}`,
      '',
      result.description,
    ];
    if (result.alternatives && result.alternatives.length > 0) {
      lines.push('', '**Other matches:**');
      for (const alt of result.alternatives) {
        lines.push(`- ${alt.code} ${alt.reason_phrase} (${alt.category})`);
      }
    }
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
