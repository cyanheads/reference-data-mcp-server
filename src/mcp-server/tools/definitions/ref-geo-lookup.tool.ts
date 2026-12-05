/**
 * @fileoverview Tool for looking up a country by name, ISO alpha-2/3 code, or numeric code.
 * @module mcp-server/tools/definitions/ref-geo-lookup
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { DATASET_VERSION, getGeoService } from '@/services/geo/geo-service.js';
import { escapeCallerText } from '@/services/unicode/display-escape.js';

const CurrencySchema = z.object({
  code: z.string().describe('ISO 4217 currency code (e.g., "USD").'),
  name: z.string().describe('Full currency name.'),
  symbol: z.string().nullable().describe('Currency symbol (e.g., "$"), or null if unknown.'),
});

const LanguageSchema = z.object({
  code: z.string().describe('ISO 639-1 language code (e.g., "en").'),
  name: z.string().describe('English name of the language.'),
});

const MAX_HINT_CANDIDATES = 10;

export const refGeoLookup = tool('ref_geo_lookup', {
  title: 'Country Lookup',
  description:
    'Look up a country by name, common English alias (e.g., "UK", "USA", "UAE", "Turkey", "Holland"), ISO alpha-2 code (2 letters), or ISO alpha-3 code (3 letters). Returns the full record: capital, region, subregion, official languages, currencies, calling codes, TLD, flag emoji, and IANA timezone IDs. Name matching folds diacritics ("Turkiye", "Viet Nam", "Cote d\'Ivoire"), ignores a leading "The ", and falls back to fuzzy matching only when a single country matches (ambiguous fuzzy queries like "Korea" or "Congo" fail with candidate codes).',
  annotations: { readOnlyHint: true, openWorldHint: false },

  input: z.object({
    query: z
      .string()
      .describe(
        'Country name or common alias (e.g., "Germany", "UK"), ISO alpha-2 code (e.g., "DE"), or ISO alpha-3 code (e.g., "DEU").',
      ),
    by: z
      .enum(['auto', 'name', 'alpha2', 'alpha3'])
      .default('auto')
      .describe(
        'Lookup strategy: auto tries strict alpha2, strict alpha3, then name/alias/fuzzy in order; alpha2 and alpha3 accept ISO 3166-1 codes only.',
      ),
  }),

  output: z.object({
    alpha2: z.string().describe('ISO 3166-1 alpha-2 code (2 letters).'),
    alpha3: z.string().describe('ISO 3166-1 alpha-3 code (3 letters).'),
    name: z.string().describe('Official English country name.'),
    native_name: z.string().describe('Country name in the primary native language.'),
    capital: z
      .string()
      .nullable()
      .describe('Capital city name, or null if not applicable (e.g., Antarctica).'),
    region: z
      .string()
      .describe('Continent-level region (Africa, Americas, Asia, Europe, Oceania, Antarctic).'),
    subregion: z
      .string()
      .nullable()
      .describe('Subregion within the continent (e.g., "Western Europe"), or null if unavailable.'),
    languages: z
      .array(LanguageSchema.describe('Language spoken in the country.'))
      .describe('Official or widely spoken languages in the country.'),
    currencies: z
      .array(CurrencySchema.describe('Currency used in the country.'))
      .describe('Currencies used in the country.'),
    calling_codes: z
      .array(z.string())
      .describe('International dialing codes with leading + (e.g., "+1", "+44").'),
    tld: z
      .string()
      .nullable()
      .describe('Country-code top-level domain (e.g., ".de"), or null if not applicable.'),
    flag: z.string().describe('Flag emoji (e.g., 🇩🇪).'),
    timezones: z
      .array(z.string())
      .describe('IANA timezone IDs observed in this country (e.g., "America/New_York").'),
    dataset_version: z.string().describe('Bundled country dataset version (countries-list).'),
  }),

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
      throw ctx.fail('no_match', 'Empty query. Provide a country name, alpha-2, or alpha-3 code.');
    }
    const match = getGeoService().lookup(input.query, input.by, ctx);
    if (match.kind === 'numeric_unsupported') {
      throw ctx.fail(
        'no_match',
        'Numeric country code lookup is not supported. Use alpha2 or alpha3 codes, or try the country name.',
      );
    }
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

    return {
      alpha2: result.alpha2,
      alpha3: result.alpha3,
      name: result.name,
      native_name: result.native_name,
      capital: result.capital,
      region: result.region,
      subregion: result.subregion,
      languages: result.languages,
      currencies: result.currencies,
      calling_codes: result.calling_codes,
      tld: result.tld,
      flag: result.flag,
      timezones: result.timezones,
      dataset_version: DATASET_VERSION,
    };
  },

  format: (result) => {
    const lines: string[] = [
      `# ${result.flag} ${result.name} (${result.alpha2} / ${result.alpha3})`,
      `**Native name:** ${result.native_name}`,
      `**Capital:** ${result.capital ?? 'N/A'}`,
      `**Region:** ${result.region}${result.subregion ? ` › ${result.subregion}` : ''}`,
      '',
      `**Languages:** ${result.languages.map((l) => `${l.name} (${l.code})`).join(', ') || 'N/A'}`,
      `**Currencies:** ${result.currencies.map((c) => `${c.name} (${c.code}${c.symbol ? ` ${c.symbol}` : ''})`).join(', ') || 'N/A'}`,
      `**Calling codes:** ${result.calling_codes.join(', ') || 'N/A'}`,
      `**TLD:** ${result.tld ?? 'N/A'}`,
      `**Timezones:** ${result.timezones.length > 0 ? result.timezones.join(', ') : 'N/A'}`,
      `**Dataset:** ${result.dataset_version}`,
    ];
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
