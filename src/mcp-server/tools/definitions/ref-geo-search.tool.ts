/**
 * @fileoverview Tool for searching and filtering countries by region, language, currency, or keyword.
 * @module mcp-server/tools/definitions/ref-geo-search
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { countryOutput, countrySchema, formatCountry } from '@/services/geo/country-schema.js';
import {
  DATASET_VERSION,
  getGeoService,
  MAX_GEO_SEARCH_LIMIT,
  resolveRegion,
  resolveSubregion,
  VALID_REGIONS,
  VALID_SUBREGIONS,
} from '@/services/geo/geo-service.js';
import { quoteCallerFilter } from '@/services/unicode/display-escape.js';

const FILTER_KEYS = ['keyword', 'region', 'subregion', 'language', 'currency'] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

function formatFilterParts(filters: Partial<Record<FilterKey, string | undefined>>): string[] {
  const parts: string[] = [];
  for (const key of FILTER_KEYS) {
    const value = filters[key];
    if (value) parts.push(`${key}=${quoteCallerFilter(value)}`);
  }
  return parts;
}

const CountrySummarySchema = z.object({
  alpha2: z.string().describe('ISO alpha-2 code.'),
  alpha3: z.string().describe('ISO alpha-3 code.'),
  name: z.string().describe('English country name.'),
  capital: z.string().nullable().describe('Capital city, or null if not applicable.'),
  region: z.string().describe('Continent-level region.'),
  currency_code: z
    .string()
    .nullable()
    .describe(
      'Primary currency ISO 4217 code, or the matched currency code when filtering by currency.',
    ),
  flag: z.string().describe('Flag emoji.'),
});

export const refGeoSearch = tool('ref_geo_search', {
  title: 'Country Search',
  description:
    'Search by region, subregion, language, currency or keyword. At least one filter is required. Results are ordered by ISO alpha-2 code. Request full detail for complete country records, or use ref_geo_lookup for one country.',
  annotations: { readOnlyHint: true, openWorldHint: false },

  input: z.object({
    detail: z
      .enum(['summary', 'full'])
      .default('summary')
      .describe(
        'Summary returns compact rows. Full adds every country field, including borders, area, currencies and timezone IDs.',
      ),
    keyword: z
      .string()
      .optional()
      .describe(
        'Matches substrings of country names, native names, capitals and subregions, or a complete alias. Ignores accents and punctuation variants.',
      ),
    region: z
      .string()
      .optional()
      .describe(
        `Filter by continent region: ${VALID_REGIONS.join(', ')} (also accepts "Antarctica", "America" and "The Americas").`,
      ),
    subregion: z
      .string()
      .optional()
      .describe(
        `Filter by UN M49 subregion (e.g., "Western Europe", "South-Eastern Asia", "South America"; also accepts "Southeast Asia", "Southeastern Asia", "North America", "Antarctica"). Valid values: ${VALID_SUBREGIONS.join(', ')}.`,
      ),
    language: z
      .string()
      .optional()
      .describe('ISO 639-1 language code (e.g., "pt") or language name (e.g., "Portuguese").'),
    currency: z
      .string()
      .optional()
      .describe(
        'ISO 4217 currency code (e.g., "EUR", "XOF") or whole-word currency name (e.g., "franc", "Pound Sterling", "United States Dollar", "UAE Dirham", "renminbi").',
      ),
    offset: z
      .number()
      .int()
      .min(0)
      .default(0)
      .describe(
        'Zero-based index of the first matching country to return. Pass nextOffset from the previous response to continue.',
      ),
    limit: z
      .number()
      .int()
      .min(1)
      .default(20)
      .describe(
        `Maximum number of results to return per page (default 20, capped at ${MAX_GEO_SEARCH_LIMIT}; values above ${MAX_GEO_SEARCH_LIMIT} are clamped to ${MAX_GEO_SEARCH_LIMIT} with a notice).`,
      ),
  }),

  output: z.object({
    results: z
      .array(
        z
          .union([
            countrySchema
              .extend({ currency_code: CountrySummarySchema.shape.currency_code })
              .describe('Full country record with matched currency.'),
            CountrySummarySchema.strict().describe('Country summary with matched currency.'),
          ])
          .describe('A matching country with its primary or matched currency code.'),
      )
      .describe('Matching countries ordered by ISO alpha-2 code, up to limit.'),
    dataset_version: countryOutput.shape.dataset_version,
  }),

  // Agent-facing context: total match count, truncation flag, next offset, applied filters, and notices.
  enrichment: {
    totalMatches: z
      .number()
      .int()
      .describe('Total countries matching the filters before offset and limit are applied.'),
    truncated: z
      .boolean()
      .describe(
        'True when additional matching countries remain after this page (offset + results.length < totalMatches).',
      ),
    nextOffset: z
      .number()
      .int()
      .optional()
      .describe('Pass as offset to fetch the next page; omitted on the last page.'),
    appliedFilters: z
      .object({
        keyword: z.string().optional().describe('Keyword filter applied.'),
        region: z.string().optional().describe('Region filter applied.'),
        subregion: z.string().optional().describe('Subregion filter applied.'),
        language: z.string().optional().describe('Language filter applied.'),
        currency: z.string().optional().describe('Currency filter applied.'),
        offset: z
          .number()
          .int()
          .optional()
          .describe('Result offset applied (included when greater than 0).'),
        limit: z.number().int().describe('Result limit applied (clamped to 100).'),
      })
      .describe('Active filters applied to the search.'),
    notice: z
      .string()
      .optional()
      .describe(
        'Present when no countries matched (listing valid regions/subregions for unrecognized inputs), when limit exceeded 100 and was clamped, or when offset is at or past totalMatches.',
      ),
  },

  enrichmentTrailer: {
    notice: {
      render: (notice) => (notice === undefined ? '' : `> ${escapeMarkdownInline(notice)}`),
    },
    totalMatches: { label: 'Total Matches' },
    truncated: { label: 'Truncated' },
    nextOffset: { label: 'Next Offset' },
    appliedFilters: {
      render: (filters) => {
        const parts = formatFilterParts(filters);
        if (filters.offset !== undefined) parts.push(`offset=${filters.offset}`);
        parts.push(`limit=${filters.limit}`);
        return `**Applied Filters:** ${escapeMarkdownInline(parts.join(', '))}`;
      },
    },
  },

  errors: [
    {
      reason: 'no_filters',
      severity: 'notice',
      code: JsonRpcErrorCode.ValidationError,
      when: 'No filter or keyword was provided.',
      recovery:
        'Provide at least one of keyword, region, language, subregion, or currency to filter by.',
    },
  ],

  handler(input, ctx) {
    const effectiveLimit = Math.min(input.limit, MAX_GEO_SEARCH_LIMIT);
    const searchOpts: {
      keyword?: string;
      region?: string;
      subregion?: string;
      language?: string;
      currency?: string;
      offset: number;
      limit: number;
    } = { offset: input.offset, limit: effectiveLimit };
    if (input.keyword?.trim()) searchOpts.keyword = input.keyword;
    if (input.region?.trim()) searchOpts.region = input.region;
    if (input.subregion?.trim()) searchOpts.subregion = input.subregion;
    if (input.language?.trim()) searchOpts.language = input.language;
    if (input.currency?.trim()) searchOpts.currency = input.currency;

    const hasFilter =
      searchOpts.keyword ||
      searchOpts.region ||
      searchOpts.subregion ||
      searchOpts.language ||
      searchOpts.currency;
    if (!hasFilter) {
      throw ctx.fail(
        'no_filters',
        'At least one search filter is required. Provide keyword, region, subregion, language, or currency.',
      );
    }

    const { results, total_matches } = getGeoService().search(
      { ...searchOpts, detail: input.detail },
      ctx,
    );

    const truncated = input.offset + results.length < total_matches;
    const nextOffset = truncated ? input.offset + results.length : undefined;
    const appliedFilters = {
      ...(searchOpts.keyword && { keyword: searchOpts.keyword }),
      ...(searchOpts.region && { region: searchOpts.region }),
      ...(searchOpts.subregion && { subregion: searchOpts.subregion }),
      ...(searchOpts.language && { language: searchOpts.language }),
      ...(searchOpts.currency && { currency: searchOpts.currency }),
      ...(input.offset > 0 && { offset: input.offset }),
      limit: effectiveLimit,
    };

    ctx.enrich({
      totalMatches: total_matches,
      truncated,
      ...(nextOffset !== undefined && { nextOffset }),
      appliedFilters,
    });

    const notices: string[] = [];
    if (input.limit > MAX_GEO_SEARCH_LIMIT) {
      notices.push(
        `limit ${input.limit} exceeds the cap of ${MAX_GEO_SEARCH_LIMIT}; this page holds at most ${MAX_GEO_SEARCH_LIMIT} results.`,
      );
    }

    if (total_matches === 0) {
      const filterDesc = formatFilterParts(searchOpts).join(', ');

      const unrecognized: string[] = [];
      if (searchOpts.region && resolveRegion(searchOpts.region) === null) {
        unrecognized.push(
          `Unrecognized region ${quoteCallerFilter(searchOpts.region)}. Valid regions: ${VALID_REGIONS.join(', ')}.`,
        );
      }
      if (searchOpts.subregion && resolveSubregion(searchOpts.subregion) === null) {
        unrecognized.push(
          `Unrecognized subregion ${quoteCallerFilter(searchOpts.subregion)}. Valid subregions: ${VALID_SUBREGIONS.join(', ')}.`,
        );
      }

      if (unrecognized.length > 0) {
        notices.push(`No countries matched filters: ${filterDesc}. ${unrecognized.join(' ')}`);
      } else {
        notices.push(
          `No countries matched filters: ${filterDesc}. Try broadening your search by removing or changing a filter.`,
        );
      }
    } else if (input.offset >= total_matches) {
      notices.push(
        `offset ${input.offset} is past the last matching country (total ${total_matches}, max offset ${total_matches - 1}); pass offset 0 to start from the beginning.`,
      );
    }

    if (notices.length > 0) {
      ctx.enrich.notice(notices.join(' '));
    }

    return { results, dataset_version: DATASET_VERSION };
  },

  format: (result) => {
    const lines: string[] = [];
    for (const c of result.results) {
      if ('native_name' in c) {
        lines.push(...formatCountry(c), `**Currency code:** ${c.currency_code ?? 'N/A'}`);
        continue;
      }
      lines.push(`${c.flag} **${c.name}** (${c.alpha2} / ${c.alpha3})`);
      lines.push(
        `  Capital: ${c.capital ?? 'N/A'} | Region: ${c.region} | Currency: ${c.currency_code ?? 'N/A'}`,
      );
    }
    if (lines.length > 0) lines.push('');
    lines.push(`**Dataset:** ${result.dataset_version}`);
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
