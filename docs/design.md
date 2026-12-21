# reference-data-mcp-server — Design

## MCP Surface

### Tools

| Name | Description | Key Inputs | Annotations |
|:-----|:------------|:-----------|:------------|
| `ref_geo_lookup` | Look up a country by name, common English alias, or ISO alpha-2/3 code. Returns the full record: capital, region, subregion, languages, currencies, calling codes, TLD, flag emoji, IANA timezone IDs, and `dataset_version`. | `query: string`, `by?: 'auto' \| 'name' \| 'alpha2' \| 'alpha3'` | `readOnlyHint`, `openWorldHint: false` |
| `ref_geo_search` | Search and filter countries by region, subregion, language spoken, currency used, or free-text keyword. Returns matching country summaries ordered by ISO alpha-2 code. | `keyword?: string`, `region?: string`, `subregion?: string`, `language?: string`, `currency?: string`, `offset?: number`, `limit?: number` | `readOnlyHint`, `openWorldHint: false` |
| `ref_timezone_lookup` | Look up timezone offsets, DST, and location metadata by named IANA ID, country code, or whole city name (`@vvo/tzdb` + GeoNames fallback). Ambiguous cities return all matching zones. | `query: string`, `by?: 'iana' \| 'country' \| 'auto'`, `at?: string (ISO 8601; offset-free = UTC)` | `readOnlyHint`, `openWorldHint: false` |
| `ref_timezone_convert` | Convert a local datetime from one timezone to another, with both UTC offsets shown, `occurrence` disambiguation for DST fall-back repeats, and `inputAliases`. | `datetime: string (ISO 8601 local, no Z)`, `from_tz: string`, `to_tz: string`, `occurrence?: 'earlier' \| 'later'` | `readOnlyHint`, `openWorldHint: false` |
| `ref_element_lookup` | Periodic table lookup by element name, symbol, or atomic number (`PubChem Periodic Table (2026)`). Returns atomic mass, electron configuration, group, period, block, category, electronegativity, density, melting/boiling points, phase at STP, and discovery data. | `query: string`, `by?: 'auto' \| 'name' \| 'symbol' \| 'number'` | `readOnlyHint`, `openWorldHint: false` |
| `ref_element_search` | Filter elements by category (singular, plural, partial, or `halogen` for group 17), group (1–18), period (1–7), or property ranges (atomic number range, atomic mass range). Returns matching element summaries. | `category?: string`, `group?: number`, `period?: number`, `atomic_number_range?: {min, max}`, `atomic_mass_range?: {min, max}` | `readOnlyHint`, `openWorldHint: false` |
| `ref_constant_lookup` | Physical constant by name, symbol, or alias — returns the NIST CODATA 2022 value, SI unit string, uncertainty, `codata_id` slug, `match_strategy`, and related constants. | `query: string` | `readOnlyHint`, `openWorldHint: false` |
| `ref_unit_convert` | Convert a numeric value between compatible units across 24 measures (213 spellings: 185 `convert-units`, 12 aliases, 16 custom units) or case-insensitive full unit names, with `from_unit`/`to_unit` aliases. | `value: number`, `from: string`, `to: string` | `readOnlyHint`, `openWorldHint: false` |
| `ref_http_status` | Look up an HTTP status code across 63 IANA codes — reason phrase, description, category (1xx–5xx), `registry_status` (`assigned`/`unused`), RFC reference, and cacheability. Accepts a numeric code or keyword. | `query: string` | `readOnlyHint`, `openWorldHint: false` |
| `ref_mime_type` | MIME type lookup by type string (e.g., "image/webp") or file extension (e.g., ".webp", "webp"). Uses canonical `mimeScore` ranking for extensions and returns extensions, compressibility, source, and `dataset_version`. | `query: string` | `readOnlyHint`, `openWorldHint: false` |
| `ref_unicode_lookup` | Identify every code point in a string, or look up code points written as U+XXXX or decimal numbers. Returns name (or label and aliases), category, type, block, script, visibility flags, UTF-8/UTF-16 encodings, normalization forms, grapheme cluster membership, and a whole-input summary listing invisible, bidi-control, and NFKC-changed indices. | `query: string`, `by?: 'auto' \| 'text' \| 'code_point' \| 'decimal'`, `offset?: number`, `limit?: number` | `readOnlyHint`, `openWorldHint: false` |

### Resources

| URI Template | Description | Pagination |
|:-------------|:------------|:-----------|
| `ref://countries/{alpha2}` | Full country record by ISO alpha-2 code. | None — single record |
| `ref://elements/{number}` | Full element record by atomic number 1–118. The URI parameter is decoded once and must consist of ASCII digits, with leading zeros allowed. | None — single record |
| `ref://timezones/{iana_id}` | Timezone info by IANA ID (encoded: slashes → `%2F`). | None — single record |

Resources are supplementary — all data is fully accessible through tools. Tools are the primary interface.

### Prompts

None. The tool surface is the complete interface; there are no recurring multi-step interaction patterns that warrant prompt templates.

---

## Overview

Pure in-memory MCP server for common factual lookups. All datasets bundled as static data at build time — no network calls at runtime, no auth, no rate limits, no API keys. Zero latency from the agent's perspective.

Designed for the case where an agent needs a quick factual lookup that doesn't justify a web search — country codes, timezone conversions, element data, unit conversions, HTTP status meanings, MIME type mappings, Unicode character properties. A single server covers a set of domains that are individually too small to deserve their own server.

Target users: any agent (and its human) that runs into reference questions during a task. The server should feel like a fast local lookup, not an API call.

## Requirements

- All datasets loaded at startup from bundled static files — no I/O during requests
- Timezone operations use the Node.js `Intl` API with the runtime's built-in IANA tzdata — no runtime network calls
- Dataset versions surfaced explicitly (e.g., "IANA tzdata bundled with Node 24", "CODATA 2022") so callers know the data vintage
- No external API dependencies at runtime
- Lookup modes accept domain-specific aliases. Timezone lookup requires a full identifier, a country code, or a whole city or location name.
- Works offline and in air-gapped environments
- HTTP/stdio transports — no auth required (read-only reference server)
- Total bundled dataset size: well under 10MB

## Services

| Service | Wraps | Used By |
|:--------|:------|:--------|
| `geo-service` | `countries-list` dataset + `countries-list/currencies` (252 countries/territories, 160 currencies, UN M49 subregions, calling codes, timezones per country) | `ref_geo_lookup`, `ref_geo_search`, `ref://countries/{alpha2}` |
| `timezone-service` | `Intl` API + `@vvo/tzdb` + generated GeoNames city fallback (`src/data/geonames-cities.ts`) for country↔timezone mapping and city lookups | `ref_timezone_lookup`, `ref_timezone_convert`, `ref://timezones/{iana_id}` |
| `elements-service` | Generated `PubChem Periodic Table (2026)` dataset (`src/data/periodic-table.ts`, 118 elements, full property set) | `ref_element_lookup`, `ref_element_search`, `ref://elements/{number}` |
| `constants-service` | Bundled NIST CODATA 2022 constants (32 constants) | `ref_constant_lookup` |
| `units-service` | `convert-units` library + 12 aliases + 16 custom units + full-name lookup (213 spellings across 24 measures; handles temperature non-linearity and compound ratios) | `ref_unit_convert` |
| `http-status-service` | Bundled IANA HTTP Status Code Registry dataset (63 codes) | `ref_http_status` |
| `mime-service` | `mime-db` npm package (~1,000 MIME types with extension mappings and `mimeScore` canonical ranking) | `ref_mime_type` |
| `unicode-service` | Generated Unicode Character Database 18.0.0 modules (names, properties, blocks, normalization) plus a bundled UAX #29 grapheme cluster segmenter | `ref_unicode_lookup` |

## Config

| Env Var | Required | Description |
|:--------|:---------|:------------|
| `MCP_TRANSPORT_TYPE` | No | `stdio` (default) or `http`. Framework standard. |
| `MCP_HTTP_PORT` | No | HTTP port when `MCP_TRANSPORT_TYPE=http`. Framework standard. |

No API keys. No server-specific env vars beyond framework defaults.

## Implementation Order

1. Project setup — confirm no-op server config (no API keys needed), load services from static data at `createApp()` startup, fail fast on corrupt bundled data
2. `geo-service` — import `countries-list`, build lookup indices (alpha2, alpha3, numeric, normalized name)
3. `ref_geo_lookup` + `ref_geo_search` — two tools off the same service
4. `timezone-service` — Intl API wrapper + `@vvo/tzdb` for country/city → IANA mapping
5. `ref_timezone_lookup` + `ref_timezone_convert`
6. `elements-service` — bundle periodic table JSON, build symbol/name/number indices
7. `ref_element_lookup` + `ref_element_search`
8. `constants-service` — bundle CODATA 2022 JSON, alias index ("speed of light" → "c_0")
9. `ref_constant_lookup`
10. `units-service` — thin wrapper around `convert-units`, surface unit list for error recovery
11. `ref_unit_convert`
12. `http-status-service` + `ref_http_status`
13. `mime-service` + `ref_mime_type`
14. Resources — `ref://countries/{alpha2}`, `ref://elements/{number}`, `ref://timezones/{iana_id}`
15. `devcheck` pass + field tests

Each step is independently testable. Steps 2–5 can run in parallel once geo-service is validated.

---

## Design Decisions

### Why not a single `ref_lookup` tool with a `domain` parameter?

A single umbrella tool with `domain: 'country' | 'element' | 'timezone' | ...` would reduce surface area from 11 to 1, but at real cost: every call requires the agent to know the right domain string and the right query format for that domain. With separate tools, the tool description and input schema already communicate those constraints. The agent selects the right tool from the name — `ref_element_lookup` is unambiguous. Selection overhead across 11 tools is trivial; miscommunicating query format is not.

### Why no separate `ref_currency_lookup` and `ref_language_lookup`?

The idea doc proposes these as separate tools. The data doesn't justify it. Currency and language data lives *in* country records — "what currency does Brazil use?" → `ref_geo_lookup("Brazil")` → `{ currency: { code: "BRL", name: "Brazilian Real", symbol: "R$" } }`. The inverse queries ("which countries use the Euro?", "which countries speak Portuguese?") are covered by `ref_geo_search` with `currency`/`language` filters.

A dedicated `ref_currency_lookup` would only add value for currency-first queries that don't involve a country, like "what's the ISO code for the Euro?" — but that's also answerable via `ref_geo_search({ currency: "EUR" })` or just knowing EUR is the code. The surface overhead of two more tools doesn't earn its keep.

### Why keep `ref_timezone_lookup` and `ref_timezone_convert` as separate tools rather than merging?

They serve different intents. `ref_timezone_lookup` answers "what timezone is São Paulo in?" and "is DST active in London right now?" — the agent wants info about a timezone. `ref_timezone_convert` answers "what time is 3:30 PM Tokyo in Seattle?" — the agent has a specific moment it wants to translate. Merging would require either an overloaded `mode` parameter or a single tool that does both poorly. The distinction maps cleanly to the user goals.

### Why is `ref_timezone_list` cut?

For a country’s zones, `ref_geo_lookup` returns the IDs in the country record and `ref_timezone_lookup` with `{"query":"US","by":"country"}` also supplies offsets and DST details. Both use the country mappings in `@vvo/tzdb`. Enumerating runtime IDs with `Intl.supportedValuesOf('timeZone')` gives no country mapping and omits some recognized links.

### Why is `ref_date_arithmetic` cut?

Adding durations, computing day-of-week, and checking leap years are computation, not reference data lookups. The server's value proposition is static datasets — an in-memory periodic table, IANA timezone offsets, NIST constants. Date arithmetic has no dataset; it's just calendar math. It belongs in a general math server or in the agent's own reasoning. Including it would dilute the server's identity and introduce test surface for edge cases (DST gaps, leap seconds) that have nothing to do with reference lookups.

### Timezone data: why not a dedicated tzdata npm package?

Node.js 24 bundles IANA tzdata internally. `Intl.supportedValuesOf('timeZone')` returns the timezones from the runtime's own copy (418 on Node 26, 445 on Bun 1.4.4). `Intl.DateTimeFormat` handles DST transitions correctly using that same bundled data. No additional package is needed for the core timezone operations (offsets, conversion, DST status).

`@vvo/tzdb` is added for the supplementary data that `Intl` doesn't expose: country↔timezone mappings, major city names, and human-readable timezone groupings. Its version string tracks IANA releases (v6.198 = tzdata 2025b at time of design), so updating the package updates the supplementary metadata. The core offset computation always uses the runtime's Intl — which Node updates on runtime upgrades.

The IANA data update problem is thus split: runtime IANA data follows Node.js version upgrades; supplementary metadata follows `@vvo/tzdb` version upgrades. Neither requires manual intervention or build-time generation.

### Unit conversion: `convert-units` over `math.js`

`math.js` (~800KB minified) is a full symbolic math engine. The server only needs numeric unit conversion — ratios and the four non-linear formulas (temperature scales). `convert-units` (~50KB) handles exactly this: it knows which units are compatible, computes the conversion, and handles temperature non-linearity. It supports compound unit strings like `km/h` → `m/s` via ratio composition. The smaller footprint is the right call for a reference server.

Scope boundary: `convert-units` covers linear and temperature conversions. It does not handle currency (rates change — not static reference data), symbolic expressions, or dimensional analysis. These are correct exclusions.

### Why no `ref_element_list` or `ref_country_list`?

A full dump of 118 elements or 252 countries would exceed context budgets for most uses. `ref_geo_search` and `ref_element_search` provide filtered listing and require at least one filter (rejecting unfiltered calls with `no_filters`); callers that need the full catalog can read the `ref://countries` or `ref://elements` resource.

### Unicode data: bundled, not read from the runtime

Character properties, grapheme clusters, and normalization all come from bundled Unicode Character Database 18.0.0 data and a bundled segmenter. `ref_unicode_lookup` does not use the runtime's regex property escapes, `Intl.Segmenter`, or `String.prototype.normalize`.

1. **Bundled UCD 18.0.0 is the only source of character properties.** Bun 1.4.4 (the Docker and hosted runtime) implements Unicode 17.0 and Node 26 implements 18.0, so regex property escapes would make the hosted and npm installs answer differently for the 13,007 code points added in 18.0.
2. **Grapheme clusters come from a bundled UAX #29 implementation.** `Intl.Segmenter` fails 10 of the 853 `GraphemeBreakTest.txt` cases on Bun 1.4.4 and none on Node 26; the bundled segmenter passes all 853 on both.
3. **Normalization comes from a table derived from `NormalizationTest.txt`.** Runtime `normalize()` disagrees between Bun and Node on 68 code points; the table costs about 78 KB and gives the same answer everywhere.

---

## Data Strategy

| Dataset | Source | ~Size | Update frequency | Bundle strategy |
|:--------|:-------|:------|:-----------------|:----------------|
| Countries | `countries-list` npm + `countries-list/currencies` (252 codes, ISO 3166-1 α-2/3, ISO 639-1 languages, 160 ISO 4217 currencies, ITU calling codes, 23 UN M49 subregions) | 252 records | Occasional — country changes are rare | Import as npm dep, TypeScript-typed; version reported via `readPackageVersion` |
| Timezones (core) | Node.js / Bun runtime Intl / IANA tzdata | 418 IANA IDs on Node 26, 445 on Bun 1.4.4 | Runtime upgrades | Built in — no bundle |
| Timezones (metadata) | `@vvo/tzdb` npm | ~600 timezone group records | ~3–4 IANA releases/year | Import as npm dep; version reported via `readPackageVersion` |
| Timezones (cities fallback) | GeoNames `cities15000.zip` (CC BY 4.0) at population ≥ 100,000 + 13 generator-verified English exonyms | 6,242 cities (6,289 rows) across 262 IANA zones and 171 countries (~120 KB raw) | Deliberate refresh | Generated TypeScript module `src/data/geonames-cities.ts` by `scripts/generate-timezone-cities.ts` (`bun run generate:timezone-cities`) |
| Periodic table | PubChem Periodic Table JSON + committed editorial metadata (`PubChem Periodic Table (2026)`) | 118 elements × 20 fields | Deliberate refresh | Generated TypeScript module `src/data/periodic-table.ts` by `scripts/generate-periodic-table.ts` (`bun run generate:elements`) |
| Physical constants | NIST CODATA 2022 (`allascii.txt` official names and `codata_id` slugs) | 32 constants | Every 4 years (next CODATA 2026) | Bundled TypeScript const in `src/data/physical-constants.ts` |
| HTTP status codes | IANA HTTP Status Code Registry | 63 codes (including reserved unused `306` and `418`) | Occasional RFC additions | Bundled TypeScript const in `src/data/http-status-codes.ts` |
| MIME types | `mime-db` npm (IANA + Apache + nginx sources) | ~1,000 types with extensions | Updated with RFC additions | Import as npm dep; version reported via `readPackageVersion` |
| Unit definitions | `convert-units` npm + 12 aliases + 16 custom units | 213 exact spellings across 24 measures | Stable (SI/NIST/CODATA definitions) | Import as npm dep + custom unit map in `src/services/units/units-service.ts` |
| Unicode character data | Unicode Character Database 18.0.0 (`DerivedName.txt`, `Scripts.txt`, `Blocks.txt`, `PropList.txt`, `NormalizationTest.txt`, and others) | ~509 KB raw (~190 KB gzip) across three modules | Each Unicode release | Generated TypeScript modules in `src/data/unicode/` by `scripts/generate-unicode-data.ts` (`bun run generate:unicode`) |

Generated and static TypeScript modules in `src/data/` are the right choice for datasets that lack a suitable npm package or need deterministic cross-runtime behavior. They are committed into the repo, versioned explicitly (`dataset_version` on the country, timezone, element-lookup, constant, HTTP-status, and MIME-type surfaces and `unicode_version` on `ref_unicode_lookup`, using `src/services/package-version.ts` for npm-backed services), and refreshed deliberately via `bun run generate:elements`, `bun run generate:timezone-cities`, and `bun run generate:unicode`.

---

## Tool Detail

### `ref_geo_lookup`

**Description:** Look up a country by name, common English alias (20 aliases such as `"UK"`, `"USA"`, `"UAE"`, `"Turkey"`, `"Holland"`), ISO alpha-2 code, or ISO alpha-3 code. Returns the full record: capital, region, subregion, official languages, currencies (160 ISO 4217 names/symbols from `countries-list/currencies`), calling codes, TLD (`null` for 7 undelegated territories: `BL`, `BQ`, `EH`, `MF`, `TA`, `UM`, `XK`), flag emoji, IANA timezone IDs, and `dataset_version`. Trims input, folds diacritics (`"Turkiye"`, `"Cote d'Ivoire"`), strips leading `"The "`, and falls back to fuzzy matching only when a single country matches (with an enrichment notice).

**Input:**
- `query: string` — country name, common alias, or ISO alpha-2/alpha-3 code; numeric ISO codes are not supported
- `by?: 'auto' | 'name' | 'alpha2' | 'alpha3'` — lookup strategy; `auto` tries strict alpha2, strict alpha3, then name/alias/fuzzy in order (default)

**Output:** Single country record with `currencies` array (code, name, symbol), `languages` array (ISO 639-1 code + name), `calling_codes`, `tld`, `flag`, `timezones` array (IANA IDs), and `dataset_version`.

**Errors:**
- `no_match` (NotFound) — no country matched the query (including empty or numeric queries). Recovery: try a different spelling or use `ref_geo_search` with a keyword.
- `ambiguous_match` (ValidationError) — fuzzy name query matched multiple countries (e.g., `"Korea"`, `"Congo"`). Includes `candidates` and recovery hint listing matching names and alpha-2 codes.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_geo_search`

**Description:** Filter countries by region, subregion, language, currency, or keyword. At least one filter or keyword is required. Returns matching country summaries ordered by ISO alpha-2 code (`name`, `alpha2`, `alpha3`, `capital`, `region`, `currency_code`, `flag`) plus `dataset_version`. Use `ref_geo_lookup` to get the full record for a specific result.

**Input:**
- `keyword?: string` — matches against name, native name, capital, and subregion
- `region?: string` — one of: Africa, Americas, Antarctic, Asia, Europe, Oceania (also accepts `"America"` and `"The Americas"` for `Americas`, and `"Antarctica"` for `Antarctic`)
- `subregion?: string` — 23 UN M49 subregions covering all 252 country codes (e.g., `"Western Europe"`, `"South-Eastern Asia"`; aliases `"Southeast Asia"`, `"Southeastern Asia"`, `"North America"`, `"Antarctica"`)
- `language?: string` — ISO 639-1 code (e.g., `"pt"`) or language name (e.g., `"Portuguese"`)
- `currency?: string` — matches known ISO 4217 codes first (e.g., `"EUR"`, `"XOF"`), otherwise whole-word currency name (e.g., `"Euro"`, `"franc"`, `"rupee"`). The same whole-word rule covers `British Pound Sterling`, `United States Dollar`, `UAE Dirham` and `Yuan Renminbi`. Display names stay unchanged.
- `offset?: number` — zero-based start index (default 0; pass `nextOffset` to continue)
- `limit?: number` — max results per page (default 20; values above 100 are clamped to 100 with a notice)

**Output:** `{ results, dataset_version }` plus enrichment fields `totalMatches`, `truncated`, `nextOffset` (omitted on last page), `appliedFilters`, and optional `notice` (on clamp, out-of-range offset, or empty matches — listing valid regions/subregions when unrecognized).

**Errors:**
- `no_filters` (ValidationError) — no filter or keyword provided. Recovery: provide at least one of keyword, region, subregion, language, or currency.

An empty result is not an error: it returns an empty list with a notice echoing the applied filters (and valid regions or subregions if unrecognized).

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_timezone_lookup`

**Description:** Look up a named IANA zone, the zones of a country, or every zone matching a whole city name (`@vvo/tzdb` plus the bundled GeoNames fallback of 6,242 cities at population ≥ 100,000 and 13 verified English exonyms across 262 IANA zones and 171 countries). A city with its own zone uses that zone’s historical offsets even when the bundled metadata groups it with another city.

The GeoNames fallback excludes English country names on both exact and folded matches. This prevents `Armenia` from silently selecting `America/Bogota`. Both timezone tools direct the caller to look up `AM` in country mode. Existing IANA and tzdb matches such as `Singapore` take precedence. Country retries require a zone mapping. Without one, the caller needs an exact IANA ID.

**Input:**
- `query: string` — named IANA ID (including links), ISO alpha-2 country code, or whole city or location name such as `New York` or `St Lucia`. An exact city spelling takes precedence over accent-folded matches.
- `by?: 'iana' | 'country' | 'auto'` — lookup mode (default: auto). `auto` tries a two-letter country code first, then IANA ID, city, and location-name matching; `iana` runs that matching without the country-code step; `country` matches an ISO alpha-2 code only
- `at?: string` — strict ISO 8601 date or datetime to evaluate timezone state at a specific moment (default: now). Offset-free values are treated as UTC regardless of host `TZ`.

**Output:** `{ timezones, evaluated_at, dataset_version }`, where each timezone record carries `iana_id`, `current_offset_hours`, `standard_offset_hours`, `dst_active`, `dst_abbreviation`, `standard_abbreviation`, `major_cities`, and `countries` (list of alpha-2 codes).

**Errors:**
- `no_match` (NotFound) — no timezone matched the query. Use a named IANA ID supported by the runtime, or use country mode with a two-letter ISO code.
- `invalid_at` (ValidationError) — `at` is not a valid ISO 8601 date/datetime or overflows calendar/time/offset bounds. Recovery: use ISO 8601, e.g., `"2026-01-15"`, `"2026-01-15T12:00:00Z"`, or `"2026-01-15T12:00:00+02:00"` (offset-free values are treated as UTC).

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_timezone_convert`

**Description:** Convert a local datetime from one timezone to another. Takes a local time string (no UTC offset, e.g., `"2026-05-24T15:30:00"`) interpreted as local time in the source timezone, returns the equivalent local time in the target timezone with both UTC offsets shown. For fall-back repeated hours, defaults to `occurrence: "earlier"` across all zones and emits an enrichment `notice` naming both offsets and UTC instants; pass `occurrence: "later"` to select the second instant. Accepts full IANA IDs or unambiguous city names.

**Input:**
- `datetime: string` — local datetime in ISO 8601 format without offset (e.g., `"2026-05-24T15:30:00"`)
- `from_tz: string` — source IANA timezone ID or unambiguous city name (e.g., `"Asia/Tokyo"` or `"Tokyo"`)
- `to_tz: string` — target IANA timezone ID or unambiguous city name
- `occurrence?: 'earlier' | 'later'` — instant to use when `datetime` repeats during DST fall-back (default: `'earlier'`; ignored for non-repeated times)
- `inputAliases`: `time`/`local_time` → `datetime`; `source_tz`/`source_timezone`/`from_timezone` → `from_tz`; `target_tz`/`target_timezone`/`to_timezone` → `to_tz`

**Output:** `{ source: { datetime, tz, offset }, target: { datetime, tz, offset }, utc_equivalent, dataset_version }`, plus optional enrichment `notice` on fall-back repeated hours.

**Errors:**
- `invalid_timezone` (ValidationError) — unrecognized timezone or ambiguous city. Ambiguous cities include `candidates`, `candidate_details`, and a country-labeled `(CC)` recovery hint (e.g., `America/New_York (US), Europe/Moscow (RU)`).
- `invalid_datetime` (ValidationError) — a calendar component is out of range or the source wall-clock time falls in a DST spring-forward gap. The input schema rejects malformed datetime strings before conversion.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_element_lookup`

**Description:** Look up a periodic table element by name, chemical symbol, or atomic number (`PubChem Periodic Table (2026)`, generated via `bun run generate:elements`). Returns the full data record: atomic number, symbol, name, atomic mass (`atomic_mass_estimated`), electron configuration, group, period, block, category, Pauling electronegativity, density, melting point (helium `melting_point_k` is 0.95 K under elevated pressure), boiling point, phase at STP (predicted phases for Z=110–118), radioactivity, natural occurrence, discovery data, and `dataset_version`.

**Input:**
- `query: string` — element name (e.g., `"tungsten"`, plus British/IUPAC aliases `aluminium`, `caesium`, `sulphur`), symbol (e.g., `"W"`), or atomic number from 1 to 118 written as ASCII digits (e.g., `"74"` or `"074"`). Surrounding whitespace is ignored only for names and symbols.
- `by?: 'auto' | 'name' | 'symbol' | 'number'` — lookup mode (default: auto — tries number, then symbol, then name)

**Output:** Full element record with `dataset_version`. PubChem-empty or experimentally inaccessible properties return `null`.

**Errors:**
- `no_match` (NotFound) — no element matched the query. Recovery: use `ref_element_search` to browse by category or use the full IUPAC name.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_element_search`

**Description:** Filter periodic table elements by category, group, period, or property range. Returns matching elements as a summary list (`number`, `symbol`, `name`, `atomic_mass`, `atomic_mass_estimated`, `category`). Use `ref_element_lookup` for the full record on a specific element.

**Input:**
- `category?: string` — trimmed singular, plural, or partial match against: alkali metal, alkaline earth metal, transition metal, post-transition metal, metalloid, reactive nonmetal, noble gas, lanthanide, actinide — plus `halogen`/`halogens` (maps to group 17)
- `group?: number` — group number 1–18
- `period?: number` — period 1–7
- `atomic_number_range?: { min: number, max: number }` — inclusive range
- `atomic_mass_range?: { min: number, max: number }` — atomic mass range in u

At least one filter required.

**Output:** `{ results }` plus enrichment `totalMatches`, `appliedFilters`, and optional `notice` on empty results (listing valid categories when filtered by category).

**Errors:**
- `no_filters` (ValidationError) — no filter provided

An empty result is not an error: it returns an empty list with a notice.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_constant_lookup`

**Description:** Look up a fundamental physical constant by name, symbol, or common alias against 32 NIST CODATA 2022 constants using official `allascii.txt` names and `codata_id` slugs (including corrected neutron mass and proton-electron mass ratio). Recognizes common names and symbols (`"speed of light"`, `"c"`, `"Avogadro's number"`, `"N_A"`, `"Planck"`, `"h"`, `"Boltzmann"`, `"k_B"`). Fuzzy matching returns the closest match plus up to 3 related constants.

**Input:**
- `query: string` — constant name, symbol, or alias

**Output:** `{ name, symbol, value, unit, uncertainty, uncertainty_relative, description, codata_id, exact, match_strategy, dataset_version, related }`.

**Errors:**
- `no_match` (NotFound) — no constant matched. Recovery: try a more common name or alias (e.g., `"electron mass"`, `"Planck constant"`, `"gravitational constant"`).

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_unit_convert`

**Description:** Convert a numeric value between compatible units of measure across 24 measures (213 exact spellings: 185 `convert-units` units, 12 aliases, and 16 custom units): length (`mm`, `cm`, `m`, `km`, `in`, `ft`, `ft-us`, `yd`, `mi`, `nmi`), area (`mm2`, `cm2`, `m2`, `ha`, `km2`, `in2`, `yd2`, `ft2`, `ac`, `mi2`), mass (`mcg`, `mg`, `g`, `kg`, `mt`, `oz`, `lb`, `st`, `t`), density (`kg/m3`, `kg/m³`, `g/cm3`, `g/cm³`, `g/cc`, `g/mL`, `g/L`, `lb/ft3`, `lb/ft³`, `lb/in3`, `lb/in³`), volume (`mm3`, `cm3`, `ml`, `cl`, `dl`, `l`, `kl`, `m3`, `km3`, `krm`, `tsk`, `msk`, `kkp`, `glas`, `kanna`, `tsp`, `Tbs`, `in3`, `fl-oz`, `cup`, `pnt`, `qt`, `gal`, `gal-imp`, `ft3`, `yd3`), volume flow rate (`mm3/s`, `cm3/s`, `ml/s`, `cl/s`, `dl/s`, `l/s`, `l/min`, `l/h`, `kl/s`, `kl/min`, `kl/h`, `m3/s`, `m3/min`, `m3/h`, `km3/s`, `tsp/s`, `Tbs/s`, `in3/s`, `in3/min`, `in3/h`, `fl-oz/s`, `fl-oz/min`, `fl-oz/h`, `cup/s`, `pnt/s`, `pnt/min`, `pnt/h`, `qt/s`, `gal/s`, `gal/min`, `gal/h`, `ft3/s`, `ft3/min`, `ft3/h`, `yd3/s`, `yd3/min`, `yd3/h`), count (`ea`, `dz`), temperature (`C`, `F`, `K`, `R`), time (`ns`, `mu`, `ms`, `s`, `min`, `h`, `d`, `week`, `month`, `year`), speed (`m/s`, `km/h`, `kph`, `mph`, `m/h`, `mi/h`, `knot`, `ft/s`), pace (`min/km`, `s/m`, `min/mi`, `s/ft`), pressure (`Pa`, `kPa`, `MPa`, `hPa`, `bar`, `torr`, `atm`, `mmHg`, `psi`, `ksi`), current (`A`, `mA`, `kA`), voltage (`V`, `mV`, `kV`), energy (`J`, `kJ`, `mWh`, `Wh`, `kWh`, `MWh`, `GWh`, `cal`, `kcal`, `BTU`, `eV`), power (`W`, `mW`, `kW`, `MW`, `GW`, `hp`), reactive power (`mVAR`, `VAR`, `kVAR`, `MVAR`, `GVAR`), apparent power (`mVA`, `VA`, `kVA`, `MVA`, `GVA`), reactive energy (`mVARh`, `VARh`, `kVARh`, `MVARh`, `GVARh`), frequency (`mHz`, `Hz`, `kHz`, `MHz`, `GHz`, `THz`, `rpm`, `deg/s`, `rad/s`), illuminance (`lx`, `ft-cd`), digital storage (`b`, `Kb`, `Mb`, `Gb`, `Tb`, `B`, `KB`, `KiB`, `MB`, `MiB`, `GB`, `GiB`, `TB`, `TiB`), parts per (`ppm`, `ppb`, `ppt`, `ppq`), and angle (`deg`, `rad`, `grad`, `arcmin`, `arcsec`).

The international nautical mile (`nmi`) is exactly 1852 m. Density uses `kg/m3` as its base. The imperial factors use the avoirdupois pound (0.45359237 kg), international foot (0.3048 m) and inch (0.0254 m). Cubic superscripts are explicit density aliases, so other measures retain their existing spelling rules.

Variant conventions: `mt` = metric tonne (1000 kg), `t` = US short ton (907.18 kg), `st` = avoirdupois stone (14 lb); `krm`–`kanna` = Swedish metric culinary volumes; `tsp`–`gal` and `tsp/s`–`gal/h` = US customary liquid volumes/flow rates, `gal-imp` = imperial gallon (4.54609 l); `mu` = microsecond, `month` = Julian 30.4375 d, `year` = Julian 365.25 d; `mph`/`m/h`/`mi/h` = mile per hour, `kph` = `km/h`; digital `Kb`–`Tb`, `KB`–`TB`, and IEC `KiB`–`TiB` use binary powers of 1024 (`1 Kb = 1024 b`, `1 KB = 1024 B`); custom units `atm` (standard atmosphere, 101325 Pa), `mmHg` (conventional 0 °C, 133.322387415 Pa), `cal` (thermochemical, 4.184 J), `kcal` (4184 J), `BTU` (IT, 1055.05585262 J), `eV` (1.602176634e-19 J), `hp` (mechanical, 745.69987158227022 W). Also accepts case-insensitive full unit names (singular/plural and `-er`/`-re` variants, e.g., `"fahrenheit"`, `"liters"`, `"square meters"`, `"tonnes"`), resolving them to canonical abbreviations with an enrichment notice; abbreviations and aliases are case-sensitive and emit no notice.

**Input:**
- `value: number` — numeric quantity to convert
- `from: string` — source unit abbreviation, alias, or full name (e.g., `"km"`, `"C"`, `"mph"`, `"fahrenheit"`, `"liters"`)
- `to: string` — target unit abbreviation, alias, or full name (e.g., `"mi"`, `"F"`, `"m/s"`, `"celsius"`, `"gallons"`)
- `inputAliases`: `from_unit` → `from`; `to_unit` → `to`

**Output:** `{ value, from_unit, to_unit, result, result_precision, measure }` plus optional enrichment `notice` when resolved via full unit names. `from_unit` and `to_unit` echo the spelling the caller sent.

**Errors:**
- `incompatible_units` (ValidationError) — units measure different quantities. Recovery: check that from and to units measure the same physical quantity (e.g., both length, both mass). Error message names the quantity each unit measures.
- `unknown_unit` (ValidationError) — unrecognized unit string. Recovery lists one spelling per measure (`km`, `m2`, `kg`, `l`, `l/s`, `ea`, `C`, `s`, `mph`, `min/km`, `Pa`, `A`, `V`, `kWh`, `W`, `VAR`, `VA`, `VARh`, `Hz`, `lx`, `GB`, `ppm`, `deg`) and reminds callers to omit degree symbols from temperature units.
- `below_absolute_zero` (ValidationError) — the input temperature is below absolute zero. Recovery: provide a temperature at or above 0 K; the message carries the Kelvin equivalent.
- `result_out_of_range` (ValidationError) — the converted result, in either sign, is larger in magnitude than a double holds. Recovery: convert a smaller magnitude, or convert to a larger unit; the message names the value and both units as sent. Only a result that is itself beyond a double fails, and no input bound or clamp applies. `convert-units` scales through its anchor unit first (`km` → `m`), which overflows for some values whose result fits, so a linear conversion that overflows there is recomputed as the value times the one-unit factor (`1e308 km` → `mi` returns `6.2e307 mi`).

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_http_status`

**Description:** Look up an HTTP status code by number or description keyword across 63 IANA HTTP status codes (including reserved unused `306 (Unused)` and `418` with its RFC 9110 §15.5.19 `(Unused)` note). Returns reason phrase, description, category (1xx–5xx), `registry_status` (`assigned` or `unused`), default cacheability (per RFC 9110 §15.1, plus RFC 7725 §3 for `451`), defining RFC with section reference, and `dataset_version`.

**Input:**
- `query: string` — numeric code (e.g., `"422"`) or keyword (e.g., `"unprocessable"`, `"too many"`, `"not found"`)

**Output:** `{ code, reason_phrase, description, category, registry_status, cacheable, rfc, rfc_section, alternatives?, dataset_version }`. For keyword queries that match multiple codes, returns the closest match plus `alternatives`.

**Errors:**
- `no_match` (NotFound) — no code matched. Recovery: use the numeric code directly or broaden the keyword.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_mime_type`

**Description:** Look up a MIME type by type string or file extension. Accepts `"image/webp"`, `".webp"`, or `"webp"`. Returns the canonical MIME type, known file extensions, whether the type is compressible (relevant for Content-Encoding decisions), the data source (`iana`, `apache`, `nginx`), and `dataset_version`. Extension lookups rank candidates with the `jshttp/mime-types` `mimeScore` algorithm (RFC 6838 facet + source + top-level type + length) and return remaining candidates in `alternatives`.

**Input:**
- `query: string` — MIME type string (e.g., `"application/json"`) or file extension with or without leading dot (e.g., `".webp"`, `"webp"`)

**Output:** `{ type, extensions, compressible, source, alternatives?, dataset_version }`.

**Errors:**
- `no_match` (NotFound) — unrecognized MIME type or extension. Recovery: check spelling or use the full IANA type string (e.g., `"application/octet-stream"`).

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_unicode_lookup`

**Description:** Identify every code point in a string, or look up code points written as U+XXXX or as decimal numbers. Each code point returns its Unicode name (or code point label and aliases), general category, code point type, block, script, whitespace, default-ignorable, bidi-control, and invisible flags, UTF-8 and UTF-16 encodings, its NFC/NFD/NFKC/NFKD forms, and the grapheme cluster it belongs to. The summary covers the whole input and lists the index of every invisible, bidi-control, and NFKC-changed code point. Use it to find zero-width spaces, non-breaking spaces, bidi overrides, compatibility look-alikes, and other hidden characters, or to see how an emoji sequence or a combining mark is built; pass by `"text"` for any text you did not write yourself.

**Input:**
- `query: string` — text to inspect, or code points to look up; 1–4,096 code points (a character above U+FFFF counts as one)
- `by?: 'auto' | 'text' | 'code_point' | 'decimal'` — how to read `query` (default: auto). `auto` reads code point notation when every token is `U+` followed by hex digits, otherwise literal text; `text` inspects every code point as written, whitespace included; `code_point` takes tokens of 1–6 hex digits, optionally written `U+XXXX`, `0xXXXX`, or `\u{XXXX}`, separated by spaces or commas; `decimal` takes decimal tokens from 0 to 1114111. Pass `text` for any text the caller did not write itself: `auto` reads text made only of `U+` tokens as the code points they name, so a string that happens to read `U+202E` is reported as that bidi override, not as its six characters (`interpreted_as` reports the reading used). `auto` never reads decimal digits or bare hex as code points: `"8203"` is the four characters 8, 2, 0, 3, and the response carries a notice naming how to look it up as a code point. In `auto`, a trailing comma (`U+0041,`) is ignored; a `U+` token with more than 6 hex digits fails with `invalid_code_point`.
- `offset?: number` — index of the first code point to return (default 0)
- `limit?: number` — code points per page (default 32; a value above 128 returns 128 with a notice)

**Output:** `{ interpreted_as, unicode_version, summary, code_points, truncated, next_offset }`.
- `summary` describes the whole input, not the page: `code_point_count`, `grapheme_cluster_count`, `utf16_length`, `utf8_length` (null when the input holds a surrogate), `well_formed`, `invisible_indices`, `bidi_control_indices`, `nfkc_changed_indices`.
- Each record carries `index`, `utf16_offset`, `cluster_index`, `code_point`, `char`, `decimal`, `name`, `label`, `aliases`, `category`, `category_name`, `code_point_type`, `block`, `script`, the whitespace, default-ignorable, bidi-control, and invisible flags, `utf8`, `utf16`, and `normalization` (NFC, NFD, NFKC, NFKD as `U+XXXX` lists).
- Code points without a Unicode Name (controls, private-use, surrogates, noncharacters, reserved) return `name: null` and a code point `label` such as `<control-0009>`; `aliases` carries the NameAliases.txt entries (NULL, LINE FEED, BOM).
- `is_invisible` is Default_Ignorable, White_Space, or Cc, excluding TAB, LF, CR, and SPACE, so ordinary text does not report hidden characters.
- Every integer from 0 to 0x10FFFF returns a record, including surrogates, noncharacters, private-use, and reserved code points. An `offset` past the last code point returns an empty page with a notice.

**Display safety:** `char` is the character itself only when it displays safely, and null for controls, format and bidi controls, separators, combining marks, spaces, default-ignorable, private-use, surrogate, noncharacter, and reserved code points. The text output shows `\u{XXXX}` in those places, the notation `by: "code_point"` accepts. No response carries a hidden character raw.

**Errors:**
- `invalid_code_point` (ValidationError) — a token is malformed, the query holds no tokens, or a value is above U+10FFFF. Recovery: with `by: "decimal"`, write each code point as decimal digits from 0 to 1114111; otherwise as `U+` followed by 1–6 hex digits (U+0000–U+10FFFF); separate code points with spaces or commas, or pass `by: "text"`. Following it with `by` unchanged reaches the code point in every mode. A token made only of digits of its notation but longer than a code point takes (more than six hex digits, or more than seven decimal digits) gets a message naming its digit count.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

## Known Limitations

- **IANA timezone coverage in supplementary metadata:** `@vvo/tzdb` covers major timezone groups and the bundled GeoNames fallback adds 6,242 cities at population ≥ 100,000 plus 13 verified English exonyms, while smaller towns and obscure legacy IANA aliases still lack city/country metadata. Core offset and DST computation still works for any runtime-supported IANA ID via `Intl`.
- **No DST transition next-occurrence:** The design does not surface the exact datetime of the next DST transition. Computing this requires binary search over Intl offsets and isn't cheap enough to include by default. The `at?` parameter on `ref_timezone_lookup` lets callers probe specific moments.
- **Currency exchange rates not included:** Currency data covers 160 ISO 4217 codes, names, and symbols. Exchange rates change continuously and are not reference data — use a financial API for live rates.
- **Unit conversion scope:** Physical chemistry and radiation units (mol, Becquerel, Sievert) and specialized engineering units are out of scope. `convert-units` plus 16 custom units cover 213 common spellings across 24 measures; uncommon units return an `unknown_unit` error.
- **Periodic table data vintage:** The generated element dataset (`PubChem Periodic Table (2026)`) carries PubChem values plus committed editorial metadata; experimentally inaccessible properties return `null`, estimated atomic masses set `atomic_mass_estimated: true`, predicted electron configurations are labeled for Z ≥ 109, and predicted phases are labeled for Z = 110–118.
- **No compound/molecular data:** Element lookup covers individual elements only. Compound lookups (H₂O, NaCl) belong in a chemistry server (pubchem-mcp-server).
