/**
 * @fileoverview Shared country schema and full-record rendering.
 * @module services/geo/country-schema
 */
import { z } from '@cyanheads/mcp-ts-core';
import type { CountryRecord } from './types.js';

const CurrencySchema = z.object({
  code: z.string().describe('ISO 4217 currency code (e.g., "USD").'),
  name: z.string().describe('Full currency name.'),
  numeric_code: z
    .string()
    .regex(/^\d{3}$/)
    .describe('Three-digit ISO 4217 code, including leading zeros.'),
  minor_units: z.number().int().nonnegative().describe('Decimal places in the minor unit.'),
  symbol: z.string().nullable().describe('Currency symbol (e.g., "$"), or null if unknown.'),
});

const LanguageSchema = z.object({
  code: z.string().describe('ISO 639-1 language code (e.g., "en").'),
  name: z.string().describe('English name of the language.'),
});

/** Full country row without response metadata. */
export const countrySchema = z.object({
  numeric_code: z
    .string()
    .regex(/^\d{3}$/)
    .nullable()
    .describe('Three-digit ISO 3166-1 numeric code or null when unassigned.'),
  area_km2: z
    .number()
    .positive()
    .nullable()
    .describe('Area in square kilometers, or null when unknown.'),
  borders: z
    .array(z.string())
    .nullable()
    .describe(
      'Sorted neighboring alpha-2 codes. An empty list means no listed neighbor. Null means no source record.',
    ),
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
});

/** Single-country response returned by lookup and resource reads. */
export const countryOutput = countrySchema.extend({
  dataset_version: z
    .string()
    .describe('Country and timezone data versions and source snapshot dates.'),
});

/** Render the same fields in a lookup and in each full search row. */
export function formatCountry(result: CountryRecord): string[] {
  return [
    `# ${result.flag} ${result.name} (${result.alpha2} / ${result.alpha3})`,
    `**Native name:** ${result.native_name}`,
    `**Capital:** ${result.capital ?? 'N/A'}`,
    `**Region:** ${result.region}${result.subregion ? ` › ${result.subregion}` : ''}`,
    `**Numeric code:** ${result.numeric_code ?? 'N/A'}`,
    `**Area (km²):** ${result.area_km2 ?? 'N/A'}`,
    `**Borders:** ${result.borders === null ? 'N/A' : result.borders.join(', ') || 'None listed'}`,
    `**Languages:** ${result.languages.map((l) => `${l.name} (${l.code})`).join(', ') || 'N/A'}`,
    `**Currencies:** ${result.currencies.map((c) => `${c.name} (${c.code} ${c.symbol ?? 'N/A'}, numeric: ${c.numeric_code}, minor units: ${c.minor_units})`).join(', ') || 'N/A'}`,
    `**Calling codes:** ${result.calling_codes.join(', ') || 'N/A'}`,
    `**TLD:** ${result.tld ?? 'N/A'}`,
    `**Timezones:** ${result.timezones.length > 0 ? result.timezones.join(', ') : 'N/A'}`,
  ];
}
