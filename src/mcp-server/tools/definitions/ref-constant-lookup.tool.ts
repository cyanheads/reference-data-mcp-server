/**
 * @fileoverview Tool for looking up a physical constant by name, symbol, or alias.
 * @module mcp-server/tools/definitions/ref-constant-lookup
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { DATASET_VERSION } from '@/data/codata-2022.js';
import { getConstantsService } from '@/services/constants/constants-service.js';
import { escapeCallerText } from '@/services/unicode/display-escape.js';

export const refConstantLookup = tool('ref_constant_lookup', {
  title: 'Physical Constant Lookup',
  description: `Look up any of the 355 ${DATASET_VERSION} quantities by name or local slug. Common constants also accept aliases, symbols ("G" and "g" differ), or a matching name and symbol together ("Planck constant h"). Exact hits list related quantities by shared name terms. Partial word starts return a fuzzy match and alternatives, preferring curated entries. Page related entries with limit and offset.`,
  annotations: { readOnlyHint: true, openWorldHint: false },

  input: z.object({
    limit: z
      .number()
      .int()
      .positive()
      .default(10)
      .describe('Maximum number of related quantities per page (default 10).'),
    offset: z
      .number()
      .int()
      .nonnegative()
      .default(0)
      .describe('Zero-based offset into related entries. Pass nextOffset to continue.'),
    query: z
      .string()
      .describe(
        'Constant name, symbol, or common alias (e.g., "speed of light", "c", "Avogadro", "N_A", "Planck constant", "h").',
      ),
  }),

  output: z.object({
    name: z.string().describe('Display name for the CODATA quantity.'),
    symbol: z.string().nullable().describe('Standard mathematical symbol, or null if unavailable.'),
    value: z.number().describe('Numeric value in the accompanying unit.'),
    value_truncated: z
      .boolean()
      .describe(
        'True when the value stops at the published ellipsis. Exactness refers to the physical quantity, independently of decimal precision.',
      ),
    unit: z.string().describe('Source unit expression (e.g., "m s⁻¹", "J K⁻¹", "dimensionless").'),
    uncertainty: z
      .number()
      .nullable()
      .describe(
        'Absolute standard uncertainty in the accompanying unit. Null for exactly-defined constants.',
      ),
    uncertainty_relative: z
      .string()
      .nullable()
      .describe('Relative standard uncertainty or an exactness note for defined quantities.'),
    description: z.string().nullable().describe('Short description, or null if unavailable.'),
    codata_id: z.string().describe('Local lookup slug, distinct from the NIST quantity name.'),
    exact: z
      .boolean()
      .describe('True when the constant has an exact defined value (no experimental uncertainty).'),
    match_strategy: z
      .enum(['exact_symbol', 'exact_name', 'fuzzy'])
      .describe(
        'How this constant was matched: exact_symbol = canonical symbol, exact_name = name, slug, alias, normalized form or name with matching symbol, fuzzy = word prefix. fuzzy signals the query was imprecise and the result is the closest candidate.',
      ),
    dataset_version: z.string().describe('Data source version (CODATA year).'),
    related: z
      .array(
        z
          .object({
            name: z.string().describe('Related constant name.'),
            symbol: z
              .string()
              .nullable()
              .describe('Related constant symbol, or null if unavailable.'),
          })
          .describe('A related constant or alternative fuzzy match.'),
      )
      .describe('Page of related constants or alternative fuzzy matches, excluding the primary.'),
  }),

  enrichment: {
    total_matches: z
      .number()
      .int()
      .describe('Total related entries before paging, excluding the primary.'),
    nextOffset: z
      .number()
      .int()
      .optional()
      .describe('Pass as offset for the next related page. Omitted when no more remain.'),
  },
  enrichmentTrailer: {
    total_matches: { label: 'Total Matches' },
    nextOffset: { label: 'Next Offset' },
  },

  errors: [
    {
      reason: 'no_match',
      severity: 'notice',
      code: JsonRpcErrorCode.NotFound,
      when: 'No constant matched the query.',
      recovery:
        'Try a more common name or alias, e.g., "electron mass", "Planck constant", or "gravitational constant".',
    },
  ],

  handler(input, ctx) {
    if (!input.query.trim()) {
      throw ctx.fail(
        'no_match',
        'Empty query. Provide a constant name, symbol, or alias (e.g., "speed of light", "G", "h").',
      );
    }
    const result = getConstantsService().lookup(input.query, ctx, input.limit, input.offset);
    if (!result) {
      throw ctx.fail(
        'no_match',
        `No physical constant matched "${escapeCallerText(input.query)}". Try common names like "speed of light", "Planck constant", or "gravitational constant".`,
      );
    }
    return { ...result, dataset_version: DATASET_VERSION };
  },

  format: (result) => {
    const lines = [
      `# ${result.name}`,
      `**Symbol:** ${result.symbol ?? 'unavailable'}`,
      `**Value:** ${result.value} ${result.unit}${result.value_truncated ? ' (truncated at the published ellipsis)' : ''}`,
      `**Uncertainty:** ${result.uncertainty != null ? `${result.uncertainty} (relative: ${result.uncertainty_relative ?? 'N/A'})` : (result.uncertainty_relative ?? 'N/A')}${result.exact ? ' (exact by definition)' : ''}`,
      `**Dataset:** ${result.dataset_version} (local slug: ${result.codata_id})`,
      `**Match:** ${result.match_strategy}${result.match_strategy === 'fuzzy' ? ' — closest candidate for an imprecise query; verify before reuse' : ''}`,
      '',
      `**Description:** ${result.description ?? 'unavailable'}`,
    ];
    if (result.related.length > 0) {
      lines.push(
        '',
        `**Related constants:** ${result.related.map((r) => `${r.name} (${r.symbol ?? 'symbol unavailable'})`).join(', ')}`,
      );
    }
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
