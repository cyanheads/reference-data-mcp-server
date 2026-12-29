/**
 * @fileoverview Tool for looking up a country by name, ISO alpha-2/3 code, or numeric code.
 * @module mcp-server/tools/definitions/ref-geo-lookup
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { countryOutput, formatCountry } from '@/services/geo/country-schema.js';
import { DATASET_VERSION, getGeoService } from '@/services/geo/geo-service.js';
import { escapeCallerText } from '@/services/unicode/display-escape.js';

const MAX_HINT_CANDIDATES = 10;

export const refGeoLookup = tool('ref_geo_lookup', {
  title: 'Country Lookup',
  description:
    'Look up a country by ISO code, name, or exact alias (including UN M49 names). Returns geography, capital, languages, currencies with minor units, calling codes, TLD, flag and timezone IDs. Names ignore accents, punctuation variants and leading "The". Partial names must identify one country. Ambiguous queries such as "Congo" return candidate codes.',
  annotations: { readOnlyHint: true, openWorldHint: false },

  input: z.object({
    query: z
      .string()
      .describe(
        'Country name or alias (e.g., "Germany", "UK"), ISO alpha-2 ("DE"), alpha-3 ("DEU"), or three-digit numeric code ("276", "031").',
      ),
    by: z
      .enum(['auto', 'name', 'alpha2', 'alpha3'])
      .default('auto')
      .describe(
        'Auto tries ISO alpha-2, alpha-3 or three-digit numeric codes before names. The alpha2 and alpha3 modes require the respective letter codes.',
      ),
  }),

  output: countryOutput,

  // Agent-facing context: signals when the country was resolved by fuzzy name matching
  // rather than an exact hit, so the caller knows whether to normalize the canonical name.
  enrichment: {
    notice: z
      .string()
      .optional()
      .describe(
        'Present only when the country was resolved via single-match fuzzy name matching (starts-with or contains), not an exact code, name, diacritic-folded name, leading-"The " form, or alias hit. Echoes the query and the resolved country so the caller can normalize follow-up lookups.',
      ),
  },

  enrichmentTrailer: {
    notice: {
      render: (notice) => (notice === undefined ? '' : `> ${escapeMarkdownInline(notice)}`),
    },
  },

  errors: [
    {
      reason: 'no_match',
      severity: 'notice',
      code: JsonRpcErrorCode.NotFound,
      when: 'No country matched the query.',
      recovery: 'Try a different spelling or use ref_geo_search with a keyword to browse.',
    },
    {
      reason: 'ambiguous_match',
      severity: 'notice',
      code: JsonRpcErrorCode.ValidationError,
      when: 'The query matched multiple countries via fuzzy name matching.',
      recovery:
        'Retry ref_geo_lookup with the exact country name or ISO alpha-2 code from the candidates, or use ref_geo_search to browse.',
    },
  ],

  handler(input, ctx) {
    if (!input.query.trim()) {
      throw ctx.fail('no_match', 'Empty query. Provide a country name or ISO country code.');
    }
    const match = getGeoService().lookup(input.query, input.by, ctx);
    if (match.kind === 'not_found') {
      throw ctx.fail(
        'no_match',
        `No country matched "${escapeCallerText(input.query)}". Try a different spelling or use ref_geo_search with a keyword.`,
      );
    }
    if (match.kind === 'ambiguous') {
      const shown = match.candidates
        .slice(0, MAX_HINT_CANDIDATES)
        .map((c) => `${c.name} (${c.alpha2})`)
        .join(', ');
      const overflow =
        match.candidates.length > MAX_HINT_CANDIDATES
          ? `, and ${match.candidates.length - MAX_HINT_CANDIDATES} more`
          : '';
      const candidateList = `${shown}${overflow}`;
      throw ctx.fail(
        'ambiguous_match',
        `Ambiguous country query "${escapeCallerText(input.query)}" matched ${match.candidates.length} countries: ${candidateList}.`,
        {
          candidates: match.candidates,
          recovery: {
            hint: `Retry ref_geo_lookup with an exact name or ISO alpha-2 code (${candidateList}), or use ref_geo_search to browse.`,
          },
        },
      );
    }

    const { record: result, fuzzy } = match;
    if (fuzzy) {
      ctx.enrich.notice(
        `Fuzzy name match: resolved '${escapeCallerText(input.query)}' → ${result.name} (${result.alpha2}). Use the canonical name or '${result.alpha2}' for exact follow-up lookups.`,
      );
    }

    return { ...result, dataset_version: DATASET_VERSION };
  },

  format: (result) => {
    const lines = [...formatCountry(result), `**Dataset:** ${result.dataset_version}`];
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
