/**
 * @fileoverview Resource for fetching a full country record by ISO alpha-2 code.
 * @module mcp-server/resources/definitions/ref-countries
 */

import { resource, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { countryOutput } from '@/services/geo/country-schema.js';
import { DATASET_VERSION, getGeoService } from '@/services/geo/geo-service.js';
import { escapeCallerText } from '@/services/unicode/display-escape.js';

export const refCountriesResource = resource('ref://countries/{alpha2}', {
  name: 'ref-country',
  description:
    'Full country record by ISO alpha-2 code (e.g., ref://countries/DE). Includes numeric code, area, borders, capital, region, languages, currencies with minor units, calling codes, TLD, flag and timezone IDs.',
  mimeType: 'application/json',
  cacheHint: { ttlMs: 86_400_000, cacheScope: 'public' },

  params: z.object({
    alpha2: z
      .string()
      .describe('ISO 3166-1 alpha-2 country code (2 uppercase letters, e.g., "US", "DE", "JP").'),
  }),

  output: countryOutput,

  errors: [
    {
      reason: 'country_not_found',
      code: JsonRpcErrorCode.NotFound,
      when: 'No country has the requested ISO 3166-1 alpha-2 code.',
      recovery: 'Use an ISO 3166-1 alpha-2 code, or find it by country name with ref_geo_lookup.',
      severity: 'notice',
    },
  ],

  handler(params, ctx) {
    const record = getGeoService().lookupByAlpha2(params.alpha2.toUpperCase());
    if (!record) {
      throw ctx.fail(
        'country_not_found',
        `Country "${escapeCallerText(params.alpha2)}" not found. Use a valid ISO 3166-1 alpha-2 code (e.g., "US", "DE").`,
        { alpha2: params.alpha2 },
      );
    }
    return { ...record, dataset_version: DATASET_VERSION };
  },
});
