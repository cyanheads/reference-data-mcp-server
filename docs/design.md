# reference-data-mcp-server — Design

## MCP Surface

### Tools

| Name | Description | Key Inputs | Annotations |
|:-----|:------------|:-----------|:------------|
| `ref_geo_lookup` | Look up a country by name, common English alias, or ISO alpha-2, alpha-3 or numeric code. Returns the full record: capital, area, borders, region, subregion, languages, currencies, calling codes, TLD, flag emoji, IANA timezone IDs, and `dataset_version`. | `query: string`, `by?: 'auto' \| 'name' \| 'alpha2' \| 'alpha3'` | `readOnlyHint`, `openWorldHint: false` |
| `ref_geo_search` | Search and filter countries by region, subregion, language spoken, currency used, or free-text keyword. Returns matching country summaries or full records ordered by ISO alpha-2 code. | `detail?: 'summary' \| 'full'`, `keyword?: string`, `region?: string`, `subregion?: string`, `language?: string`, `currency?: string`, `offset?: number`, `limit?: number` | `readOnlyHint`, `openWorldHint: false` |
| `ref_timezone_lookup` | Look up timezone offsets, adjacent clock changes, DST, and location metadata by named IANA ID, country code, or whole city name (`@vvo/tzdb` + GeoNames fallback). Ambiguous cities return all matching zones. | `query: string`, `by?: 'iana' \| 'country' \| 'auto'`, `at?: string (ISO 8601; offset-free = UTC)` | `readOnlyHint`, `openWorldHint: false` |
| `ref_timezone_convert` | Convert a local datetime to one or more destinations, with UTC offsets, `occurrence` disambiguation for local times that repeat when clocks move back, and `inputAliases`. | `datetime: string (ISO 8601 local, no Z)`, `from_tz: string`, `to_tz: string`, `more_to_tz?: string[]`, `occurrence?: 'earlier' \| 'later'` | `readOnlyHint`, `openWorldHint: false` |
| `ref_element_lookup` | Periodic table lookup by element name, symbol, or atomic number (`CIAAW and PubChem`). Returns atomic mass, electron configuration, oxidation states, ionization energy, electron affinity, radius, group, period, block, category, electronegativity, density, melting/boiling points, phase at STP, and discovery data. | `query: string`, `by?: 'auto' \| 'name' \| 'symbol' \| 'number'` | `readOnlyHint`, `openWorldHint: false` |
| `ref_element_search` | Filter element summaries by category or family, group, period or inclusive property ranges. | `category`, `group`, `period`, ranges on atomic number, mass, melting and boiling points, density and electronegativity | `readOnlyHint`, `openWorldHint: false` |
| `ref_constant_lookup` | Physical constant by name, symbol, or alias — returns the NIST CODATA 2022 value, unit string, uncertainty, `codata_id` slug, `match_strategy`, and related constants. | `query: string`, `limit?: number`, `offset?: number` | `readOnlyHint`, `openWorldHint: false` |
| `ref_unit_convert` | Convert a numeric value between compatible units across 27 measures or case-insensitive full unit names, with `from_unit`/`to_unit` aliases. | `value: number`, `from: string`, `to: string` | `readOnlyHint`, `openWorldHint: false` |
| `ref_http_status` | Look up an HTTP status code across 64 IANA codes — reason phrase, description, category (1xx–5xx), `registry_status` (`assigned`/`unused`/`temporary`/`obsoleted`), RFC or draft, and cacheability. Accepts a numeric code, status line or keyword. | `query: string` | `readOnlyHint`, `openWorldHint: false` |
| `ref_mime_type` | MIME type lookup by type string (e.g., "image/webp") or file extension (e.g., ".webp", "webp"). Uses canonical `mimeScore` ranking for extensions and returns extensions, compressibility, source, IANA deprecation and replacement details, and `dataset_version`. | `query: string` | `readOnlyHint`, `openWorldHint: false` |
| `ref_unicode_lookup` | Identify every code point in a string, or look up code points written as U+XXXX, decimal numbers or Unicode names. Returns name (or label and aliases), category, type, block, script, visibility flags, UTF-8/UTF-16 encodings, normalization forms, grapheme cluster membership, and a whole-input summary listing scripts and invisible, bidi-control, NFKC-changed and ASCII lookalike indices. | `query: string`, `by?: 'auto' \| 'text' \| 'code_point' \| 'decimal' \| 'name'`, `records?: 'all' \| 'flagged'`, `offset?: number`, `limit?: number` | `readOnlyHint`, `openWorldHint: false` |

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

Pure in-memory MCP server for common factual lookups. All datasets bundled as static data at build time — no network calls at runtime, no auth, no rate limits, no API keys.

Designed for the case where an agent needs a quick factual lookup that doesn't justify a web search — country codes, timezone conversions, element data, unit conversions, HTTP status meanings, MIME type mappings, Unicode character properties. A single server covers a set of domains that are individually too small to deserve their own server.

Target users: any agent (and its human) that runs into reference questions during a task. The server should feel like a fast local lookup, not an API call.

## Requirements

- All datasets loaded at startup from bundled static files — no I/O during requests
- Pinned IANA rules drive timezone lookup and conversion on both runtimes.
- Dataset versions identify the source vintage, including IANA tzdata 2026f and CODATA 2022.
- No external API dependencies at runtime
- Lookup modes accept domain-specific aliases. Timezone lookup requires a full identifier, a country code, or a whole city or location name.
- Works offline and in air-gapped environments
- HTTP/stdio transports — no auth required (read-only reference server)
- Total bundled dataset size: well under 10MB

## Services

| Service | Wraps | Used By |
|:--------|:------|:--------|
| `geo-service` | `countries-list`, GeoNames, UN M49 and IANA `zone.tab` (252 countries/territories, 160 currencies, UN M49 subregions, calling codes, timezones per country) | `ref_geo_lookup`, `ref_geo_search`, `ref://countries/{alpha2}` |
| `timezone-service` | IANA rules and country mapping, `@vvo/tzdb` and GeoNames for city lookups | `ref_timezone_lookup`, `ref_timezone_convert`, `ref://timezones/{iana_id}` |
| `elements-service` | Generated CIAAW and PubChem dataset (`src/data/periodic-table.ts`, 118 elements, full property set) | `ref_element_lookup`, `ref_element_search`, `ref://elements/{number}` |
| `constants-service` | Bundled NIST CODATA 2022 constants (355 quantities) | `ref_constant_lookup` |
| `units-service` | `convert-units`, a shared unit catalog, exact customary scales and full-name matching | `ref_unit_convert` |
| `http-status-service` | Bundled IANA HTTP Status Code Registry dataset (64 codes) | `ref_http_status` |
| `mime-service` | `mime-db` with IANA extensions and deprecations (~1,000 MIME types with extension mappings and `mimeScore` canonical ranking) | `ref_mime_type` |
| `unicode-service` | Generated Unicode Character Database 18.0.0 modules (names, properties, blocks, normalization, UTS #39 ASCII prototypes) plus a bundled UAX #29 grapheme cluster segmenter | `ref_unicode_lookup` |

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
4. `timezone-service` — generate pinned IANA histories and index city names and zones
5. `ref_timezone_lookup` + `ref_timezone_convert`
6. `elements-service` — bundle periodic table JSON, build symbol/name/number indices
7. `ref_element_lookup` + `ref_element_search`
8. `constants-service` — index the NIST table and curated aliases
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

Currency and language data live on the country record. Use `ref_geo_lookup` for the currencies and languages of one country. For the inverse, filter `ref_geo_search` by `currency` or `language`. Request `detail: "full"` to read the currency codes and decimal places for all matches without per-country calls.

### Why keep `ref_timezone_lookup` and `ref_timezone_convert` as separate tools rather than merging?

They serve different intents. `ref_timezone_lookup` answers "what timezone is São Paulo in?" and "is DST active in London right now?" — the agent wants info about a timezone. `ref_timezone_convert` answers "what time is 3:30 PM Tokyo in Seattle?" — the agent has a specific moment it wants to translate. Merging would require either an overloaded `mode` parameter or a single tool that does both poorly. The distinction maps cleanly to the user goals.

### Why is `ref_timezone_list` cut?

Both `ref_geo_lookup` and `ref_timezone_lookup` use IANA `zone.tab` for country coverage. Use `{"query":"US","by":"country"}` with the latter for offsets, DST and adjacent clock changes. An exact legacy link can be valid without being a country entry.

### Why is `ref_date_arithmetic` cut?

Adding durations, computing day-of-week, and checking leap years are computation, not reference data lookups. The server's value proposition is static datasets — an in-memory periodic table, IANA timezone offsets, NIST constants. Date arithmetic has no dataset; it's just calendar math. It belongs in a general math server or in the agent's own reasoning. Including it would dilute the server's identity and introduce test surface for edge cases (DST gaps, leap seconds) that have nothing to do with reference lookups.

### Timezone rules and location data

Host copies of tzdata can disagree by an hour after a rule change. `bun run generate:timezone-rules` compiles the IANA 2026f rearguard data using `tar`, `awk` and `zic`. The generated tables include historical offsets and a repeating 400-year Gregorian cycle for continuing rules. They also retain legacy identifiers from ICU 78.1. The server uses the same rules for lookup, conversion and resource reads. An abbreviation change alone does not count as a clock change.

`zone.tab` supplies the country mapping. City labels come from `@vvo/tzdb` and GeoNames. A city’s zone can have a distinct history even when a metadata provider groups it with other zones. To interpret a local time, try the applicable offsets and keep only instants that convert back to the original wall time. No such instant means a gap. Two mean a repeated time.

### Unit conversion: `convert-units` over `math.js`

`convert-units` supplies unit metadata and conversions, including temperature offsets. `unit-catalog.ts` supplies additional measures, names and exact scales for customary units. Deriving volume flow from the same volume and time factors keeps compound spellings consistent. The tool description reads the same catalog as the service.

Scope boundary: `convert-units` covers linear and temperature conversions. It does not handle currency (rates change — not static reference data), symbolic expressions, or dimensional analysis. These are correct exclusions.

### Why no `ref_element_list` or `ref_country_list`?

Both searches require a filter. Use `ref_geo_search` with `detail: "full"` and follow `nextOffset` for complete country records. For all elements, pass `atomic_number_range: { min: 1, max: 118 }` to `ref_element_search`. The individual resources take a country code or element number.

### Unicode data: bundled, not read from the runtime

Character properties, grapheme clusters, and normalization all come from bundled Unicode Character Database 18.0.0 data and a bundled segmenter. `ref_unicode_lookup` does not use the runtime's regex property escapes, `Intl.Segmenter`, or `String.prototype.normalize`.

1. **Character properties and normalization** come from UCD 18.0.0. A host runtime can implement a different Unicode version.
2. **Grapheme clusters** use the bundled UAX #29 segmenter, checked against `GraphemeBreakTest.txt`. In name search, each result is an independent character.
3. **Name matching** follows UAX44-LM2 for exact names and aliases. Derived names are exact-only so a substring search does not enumerate CJK ideographs.
4. **Visual similarity** uses the direct non-ASCII to ASCII mappings in UTS #39. Similarity alone does not imply an error. Keep this separate from the invisible, bidi-control and NFKC-change flags.

---

## Data Strategy

| Dataset | Source | ~Size | Update frequency | Bundle strategy |
|:--------|:-------|:------|:-----------------|:----------------|
| Countries | `countries-list` and its currency table, GeoNames `countryInfo.txt`, UN M49 and IANA `zone.tab` | 252 records, 160 currencies | Source snapshots | `bun run generate:countries` and `bun run generate:timezone-rules` |
| Timezones (core) | IANA tzdata 2026f and ICU 78.1 compatibility names | 418 country entries | IANA releases | `bun run generate:timezone-rules` |
| Timezones (metadata) | `@vvo/tzdb` npm | ~600 timezone group records | ~3–4 IANA releases/year | Import as npm dep; version reported via `readPackageVersion` |
| Timezones (cities fallback) | GeoNames `cities15000.zip` (CC BY 4.0) at population ≥ 100,000 + 16 generator-verified English exonyms | 6,242 cities (6,289 rows) across 262 IANA zones and 171 countries (~120 KB raw) | Deliberate refresh | Generated TypeScript module `src/data/geonames-cities.ts` by `scripts/generate-timezone-cities.ts` (`bun run generate:timezone-cities`) |
| Periodic table | CIAAW standard and abridged atomic weights, PubChem Periodic Table JSON and editorial metadata | 118 elements × 24 fields | Deliberate refresh | Generated TypeScript module `src/data/periodic-table.ts` by `scripts/generate-periodic-table.ts` (`bun run generate:elements`) |
| Physical constants | NIST CODATA 2022 `allascii.txt` and curated metadata | 355 quantities | CODATA releases | `bun run generate:constants` |
| HTTP status codes | IANA HTTP Status Code Registry | 64 codes (including reserved unused `306` and `418`) | Occasional RFC additions | Bundled TypeScript const in `src/data/http-status-codes.ts` |
| MIME types | `mime-db` plus individual IANA registrations and per-tree CSVs | 32 obsolete or deprecated registrations | Registry updates | `bun run generate:media-types` for status and replacements, manual extension mapping for individual registrations |
| Unit definitions | `convert-units` and NIST SP 811 | 27 measures | Changes to definitions | Library plus `src/services/units/unit-catalog.ts` |
| Unicode character data | Unicode Character Database 18.0.0 (`DerivedName.txt`, `Scripts.txt`, `Blocks.txt`, `PropList.txt`, `NormalizationTest.txt`, UTS #39 `confusables.txt` and others) | Four generated modules | Each Unicode release | Generated TypeScript modules in `src/data/unicode/` by `scripts/generate-unicode-data.ts` (`bun run generate:unicode`) |

Generated and static TypeScript modules in `src/data/` are the right choice for datasets that lack a suitable npm package or need deterministic cross-runtime behavior. They are committed into the repo, versioned explicitly (`dataset_version` on the country, timezone, element-lookup, constant, HTTP-status, and MIME-type surfaces and `unicode_version` on `ref_unicode_lookup`, using `src/services/package-version.ts` for npm-backed services), and refreshed through the `generate:*` scripts in `package.json`.

---

## Tool Detail

### `ref_geo_lookup`

**Description:** Look up a country by name, common English alias (examples include `"UK"`, `"USA"`, `"UAE"`, `"Turkey"`, `"Holland"`), ISO alpha-2 code, ISO alpha-3 code or three-digit ISO numeric code. Returns the full record: capital, M49 region and subregion, official languages, currencies (160 ISO 4217 names/symbols from `countries-list/currencies`), calling codes, TLD (`null` for 7 undelegated territories: `BL`, `BQ`, `EH`, `MF`, `TA`, `UM`, `XK`), flag emoji, IANA timezone IDs, and `dataset_version`. Trims input, folds diacritics (`"Turkiye"`, `"Cote d'Ivoire"`), strips leading `"The "`, and falls back to fuzzy matching only when a single country matches (with an enrichment notice).

**Input:**
- `query: string` — country name, common alias, or ISO alpha-2/alpha-3 code or a three-digit numeric code in auto mode. Keep leading zeros.
- `by?: 'auto' | 'name' | 'alpha2' | 'alpha3'` — lookup strategy; `auto` tries strict alpha2, strict alpha3, then name/alias/fuzzy in order (default)

**Output:** Single country record with `currencies` array (code, name, symbol, numeric code and minor units), `languages` array (ISO 639-1 code + name), `calling_codes`, `numeric_code`, `area_km2`, `borders`, `tld`, `flag`, `timezones` array (IANA IDs), and `dataset_version`.

The country generator drops retired identifiers and records placeholder zeros as null. Missing country data yields null borders. An empty array means no listed neighbors. Borders between China and Hong Kong and Macao appear in both directions.

**Errors:**
- `no_match` (NotFound) — no country matched the query (including empty queries). Recovery: try a different spelling or use `ref_geo_search` with a keyword.
- `ambiguous_match` (ValidationError) — fuzzy name query matched multiple countries (e.g., `"Korea"`, `"Congo"`). Includes `candidates` and recovery hint listing matching names and alpha-2 codes.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_geo_search`

**Description:** Filter countries by region, subregion, language, currency, or keyword. At least one filter or keyword is required. By default returns matching country summaries ordered by ISO alpha-2 code (`name`, `alpha2`, `alpha3`, `capital`, `region`, `currency_code`, `flag`) plus `dataset_version`. Use `ref_geo_lookup` to get the full record for a specific result.

**Input:**
- `keyword?: string` — matches against name, native name, capital, and subregion with accents and punctuation folded. Only whole aliases participate, to avoid unrelated matches on fragments of historical names.
- `detail?: 'summary' | 'full'` — full rows carry all country properties and the matched `currency_code`. `dataset_version` applies to the entire result.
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

**Description:** Look up a named IANA zone, the zones of a country, or every zone matching a whole city name (`@vvo/tzdb` plus the bundled GeoNames fallback of 6,242 cities at population ≥ 100,000 and 16 verified English exonyms across 262 IANA zones and 171 countries). A city with its own zone uses that zone’s historical offsets even when the bundled metadata groups it with another city.

The GeoNames fallback excludes English country names on both exact and folded matches. This prevents `Armenia` from silently selecting `America/Bogota`. Both timezone tools direct the caller to look up `AM` in country mode. Existing IANA and tzdb matches such as `Singapore` take precedence. Country retries require a zone mapping. Without one, the caller needs an exact IANA ID.

**Input:**
- `query: string` — named IANA ID (including links), ISO alpha-2 country code, or whole city or location name such as `New York` or `St Lucia`. An exact city spelling takes precedence over accent-folded matches. The tools accept spaces for underscores in IDs. A non-IANA abbreviation such as `PST` returns guidance for the requested year.
- `by?: 'iana' | 'country' | 'auto'` — lookup mode (default: auto). `auto` tries a two-letter country code first, then IANA ID, city, and location-name matching; `iana` runs that matching without the country-code step; `country` matches an ISO alpha-2 code only
- `at?: string` — strict ISO 8601 date or datetime to evaluate timezone state at a specific moment (default: now). Offset-free values are treated as UTC regardless of host `TZ`.

**Output:** `{ timezones, evaluated_at, dataset_version }`, where each timezone record carries `iana_id`, `current_offset_hours`, `standard_offset_hours`, `dst_active`, `dst_abbreviation`, `standard_abbreviation`, `major_cities`, `countries` (alpha-2 codes), `previous_transition` and `next_transition`. The previous change includes the instant being evaluated. The next is strictly later. A null means no change in that direction. Each change supplies its UTC instant, local boundary times, offsets and subsequent DST state.

**Errors:**
- `no_match` (NotFound) — no timezone matched the query. Use a named IANA ID in the bundled data, or use country mode with a two-letter ISO code.
- `invalid_at` (ValidationError) — `at` is not a valid ISO 8601 date/datetime or overflows calendar/time/offset bounds. Recovery: use ISO 8601, e.g., `"2026-01-15"`, `"2026-01-15T12:00:00Z"`, or `"2026-01-15T12:00:00+02:00"` (offset-free values are treated as UTC).

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_timezone_convert`

**Description:** Convert a local datetime from one timezone to one or more destinations. Takes a local time string (no UTC offset, e.g., `"2026-05-24T15:30:00"`) interpreted as local time in the source timezone, returns the equivalent local time in the target timezone with both UTC offsets shown. For fall-back repeated hours, defaults to `occurrence: "earlier"` across all zones and emits an enrichment `notice` naming both offsets and UTC instants; pass `occurrence: "later"` to select the second instant. Accepts full IANA IDs, unambiguous city names and signed offsets.

**Input:**
- `datetime: string` — local datetime in ISO 8601 format without offset (e.g., `"2026-05-24T15:30:00"`)
- `from_tz: string` — source IANA timezone ID or unambiguous city name (e.g., `"Asia/Tokyo"` or `"Tokyo"`)
- `to_tz: string` — target IANA timezone ID or unambiguous city name
- `more_to_tz?: string[]` — extra destinations in input order. The first 100 are attempted.
- `occurrence?: 'earlier' | 'later'` — instant to use when `datetime` repeats because clocks moved back (default: `'earlier'`; ignored for non-repeated times)
- `inputAliases`: `time`/`local_time` → `datetime`; `source_tz`/`source_timezone`/`from_timezone` → `from_tz`; `target_tz`/`target_timezone`/`to_timezone` → `to_tz`

**Output:** `{ source: { datetime, tz, offset }, target: { datetime, tz, offset }, utc_equivalent, dataset_version }`, plus optional enrichment `notice` on fall-back repeated hours.
When `more_to_tz` is present, `more_targets` contains each success with the original query. `unresolved` contains the query, input index, reason and recovery hint for each failure or excess entry. Every target uses the same source instant.

**Errors:**
- `invalid_timezone` (ValidationError) — unrecognized timezone or ambiguous city. Ambiguous cities include `candidates`, `candidate_details`, and a country-labeled `(CC)` recovery hint (e.g., `America/New_York (US), Europe/Moscow (RU)`).
- `invalid_datetime` (ValidationError) — a calendar component is out of range or the source wall-clock time falls in a DST spring-forward gap. The input schema rejects malformed datetime strings before conversion.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_element_lookup`

**Description:** Look up a periodic table element by name, chemical symbol, or atomic number (`CIAAW 2024 + PubChem Periodic Table (2026-12-29)`, generated via `bun run generate:elements`). Returns the full data record: atomic number, symbol, name, atomic mass (`atomic_mass_estimated`), electron configuration, oxidation states in source order, first ionization energy and electron affinity (eV), van der Waals radius (pm), group, period, block, category, Pauling electronegativity, density, melting point (helium `melting_point_k` is 0.95 K under elevated pressure), boiling point, phase at STP (predicted phases for Z=110–118), radioactivity, natural occurrence, discovery data, and `dataset_version`.

**Input:**
- `query: string` — element name (e.g., `"tungsten"`, plus British/IUPAC aliases `aluminium`, `caesium`, `sulphur`), symbol (e.g., `"W"`), or atomic number from 1 to 118 written as ASCII digits (e.g., `"74"` or `"074"`). Surrounding whitespace is ignored only for names and symbols.
- `by?: 'auto' | 'name' | 'symbol' | 'number'` — lookup mode (default: auto — tries number, then symbol, then name)

**Output:** Full element record with `dataset_version`. PubChem-empty or experimentally inaccessible properties return `null`. CIAAW supplies 70 single weights and 14 intervals. Use the abridged weights for intervals so comparisons use a single value. For the remaining 34 elements use the PubChem value and set `atomic_mass_estimated`.

**Errors:**
- `no_match` (NotFound) — no element matched the query. Recovery: use `ref_element_search` to browse by category or use the full IUPAC name.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_element_search`

**Description:** Filter periodic table elements by category, group, period, or property range. Returns matching elements as a summary list (`number`, `symbol`, `name`, `atomic_mass`, `atomic_mass_estimated`, `category`, `melting_point_k`, `boiling_point_k`, `density_g_per_cm3`, `electronegativity_pauling`). Use `ref_element_lookup` for the full record on a specific element.

**Input:**
- `category?: string` — trimmed singular, plural, or word-prefix match against alkali metal, alkaline earth metal, transition metal, post-transition metal, metalloid, reactive nonmetal, noble gas, lanthanide, actinide — plus `halogen`/`halogens` (maps to group 17). Metals include lanthanides and actinides. Nonmetals include noble gases. Rare earths comprise Sc, Y and the lanthanides.
- `group?: number` — group number 1–18
- `period?: number` — period 1–7
- `atomic_number_range`, `atomic_mass_range` (u), `melting_point_k_range`, `boiling_point_k_range`, `density_range` (g/cm³), `electronegativity_range` (Pauling scale) take an inclusive `min`, `max` or both.

At least one filter is required. An empty range does not count. Missing values fail only active property filters. Count missing values among category, group and period matches before applying any ranges so the counts are independent of range order.

**Output:** `{ results }` plus enrichment `totalMatches`, `appliedFilters`, and optional `notice` for missing values or empty results (listing valid categories when filtered by category).

**Errors:**
- `no_filters` (ValidationError) — no filter provided

An empty result is not an error: it returns an empty list with a notice.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_constant_lookup`

**Description:** Look up any of the 355 CODATA 2022 quantities by NIST name or local slug. The 32 curated constants also accept symbols and aliases such as `c`, `N_A` and `Planck constant h`. So do `G_N`, `m_P` and `M_u`, which differ from another symbol only by case or subscript. Symbol case takes precedence over normalized name matching. NIST's `mag.` and `mom.` also match as `magnetic` and `moment`. An underscore that matches no symbol or name is declined, never matched by its letters. An unrelated trailing symbol cannot override a name. Fuzzy matches start at word boundaries and prefer curated records.

**Input:**
- `query: string` — constant name, symbol, or alias
- `limit?: number` and `offset?: number` page the related quantities, starting at zero with ten per page.

**Output:** `{ name, symbol, value, value_truncated, unit, uncertainty, uncertainty_relative, description, codata_id, exact, match_strategy, dataset_version, related, total_matches, nextOffset? }`. The total excludes the primary. `symbol`, `description` and `related[].symbol` can be null. `value_truncated` distinguishes an exact quantity printed with an ellipsis from a full-precision value.

**Errors:**
- `no_match` (NotFound) — no constant matched. Recovery: try a more common name or alias (e.g., `"electron mass"`, `"Planck constant"`, `"gravitational constant"`).

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_unit_convert`

**Description:** Convert a quantity between compatible units across 27 measures. The [unit table](../README.md#ref_unit_convert-tool) lists each accepted symbol, including superscript forms and flow rates. `m^2` and `m²` name the same unit. Surrounding spaces are ignored for matching. `kn` is a knot, `kN` a kilonewton. Spell out `nanometer` to avoid ambiguity with nautical miles and newton meters. Torque and energy remain distinct.

The international nautical mile (`nmi`) is exactly 1852 m. Density uses `kg/m3` as its base. The imperial factors use the avoirdupois pound (0.45359237 kg), international foot (0.3048 m) and inch (0.0254 m). The US survey foot is 1200/3937 m. A US liquid gallon is 231 cubic inches. Force and acceleration use standard gravity of 9.80665 m/s².

Variant conventions: `mt` = metric tonne (1000 kg), `t` = US short ton (907.18474 kg), `st` = avoirdupois stone (14 lb), `long-ton` = 2240 lb; `krm`–`kanna` = Swedish metric culinary volumes; `tsp`–`gal` and `tsp/s`–`gal/h` = US customary liquid volumes/flow rates, `gal-imp` = imperial gallon (4.54609 l); `mu` = microsecond, `month` = Julian 30.4375 d, `year` = Julian 365.25 d; `mph`/`m/h`/`mi/h` = mile per hour, `kph` = `km/h`; digital `Kb`–`Tb`, `KB`–`TB`, and IEC `KiB`–`TiB` use binary powers of 1024 (`1 Kb = 1024 b`, `1 KB = 1024 B`); custom units `atm` (standard atmosphere, 101325 Pa), `mmHg` (conventional 0 °C, 133.322387415 Pa), `cal` (thermochemical, 4.184 J), `kcal` (4184 J), `BTU` (IT, 1055.05585262 J), `eV` (1.602176634e-19 J), `hp` (mechanical, 745.69987158227022 W). Also accepts case-insensitive full unit names (singular/plural and `-er`/`-re` variants, e.g., `"fahrenheit"`, `"liters"`, `"square meters"`, `"tonnes"`), resolving them to canonical abbreviations with an enrichment notice; abbreviations and aliases are case-sensitive and emit no notice.

**Input:**
- `value: number` — numeric quantity to convert
- `from: string` — source unit abbreviation, alias, or full name (e.g., `"km"`, `"C"`, `"mph"`, `"fahrenheit"`, `"liters"`)
- `to: string` — target unit abbreviation, alias, or full name (e.g., `"mi"`, `"F"`, `"m/s"`, `"celsius"`, `"gallons"`)
- `inputAliases`: `from_unit` → `from`; `to_unit` → `to`

**Output:** `{ value, from_unit, to_unit, result, result_precision, measure }` plus optional enrichment `notice` when resolved via full unit names. `from_unit` and `to_unit` echo the spelling the caller sent. An exact zero renders as `0`.

**Errors:**
- `incompatible_units` (ValidationError) — units measure different quantities. Recovery: check that from and to units measure the same physical quantity (e.g., both length, both mass). Error message names the quantity each unit measures.
- `unknown_unit` (ValidationError) — unrecognized unit string. Recovery gives one spelling per measure.
- `below_absolute_zero` (ValidationError) — the input temperature is below absolute zero. Recovery: provide a temperature at or above 0 K; the message carries the Kelvin equivalent.
- `result_out_of_range` (ValidationError) — the converted result, in either sign, is larger in magnitude than a double holds. Recovery: convert a smaller magnitude, or convert to a larger unit; the message names the value and both units as sent. Only a result that is itself beyond a double fails, and no input bound or clamp applies. The unit catalog holds each scale as an exact decimal ratio, so `1 ft` → `in` is `12` and `1 g` → `mg` is `1000`. A value whose intermediate product would overflow is multiplied once by the rounded ratio (`1e308 km` → `mi` returns `6.2e307 mi`). Measures left to `convert-units`, such as time and digital storage, are recomputed the same way when scaling through its anchor unit overflows.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_http_status`

**Description:** Look up an HTTP status code by number or description keyword across 64 IANA HTTP status codes (including reserved unused `306 (Unused)` and `418` with its RFC 9110 §15.5.19 `(Unused)` note). Returns reason phrase, description, category (1xx–5xx), `registry_status` (`assigned`, `unused`, `temporary` or `obsoleted`), default cacheability (per RFC 9110 §15.1, plus RFC 7725 §3 for `451`), defining RFC or draft with optional section reference, and `dataset_version`.

**Input:**
- `query: string` — numeric code (e.g., `"422"`), status line (`HTTP/1.1 404 Not Found`) or keyword (e.g., `"unprocessable"`, `"too many"`, `"not found"`)

**Output:** `{ code, reason_phrase, description, category, registry_status, cacheable, rfc, rfc_section, alternatives?, dataset_version }`. For keyword queries that match multiple codes, returns the closest match plus `alternatives`. Exact phrases and former names outrank phrase substrings, then description and category matches. Each tier uses code order. Both numbers and words ignore surrounding whitespace.

**Errors:**
- `no_match` (NotFound) — no code matched. Recovery: use the numeric code directly or broaden the keyword.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_mime_type`

**Description:** Look up a MIME type by type string or file extension. Accepts `"image/webp"`, `".webp"`, or `"webp"`. Returns the canonical MIME type, known file extensions, whether the type is compressible (relevant for Content-Encoding decisions), the data source (`iana`, `apache`, `nginx`), and `dataset_version`. Extension lookups rank candidates with the `jshttp/mime-types` `mimeScore` algorithm (RFC 6838 facet + source + top-level type + length) and return remaining candidates in `alternatives`.

**Input:**
- `query: string` — MIME type string (e.g., `"application/json"`) or file extension with or without leading dot (e.g., `".webp"`, `"webp"`)

**Output:** `{ type, extensions, compressible, source, deprecated, replaced_by, alternatives?, dataset_version }`. IANA annotations determine deprecation, including on alternatives. A null replacement means none is specified. The extension index and direct type lookup share one table, including IANA registrations missing from `mime-db`. Both ignore surrounding whitespace.

**Errors:**
- `no_match` (NotFound) — unrecognized MIME type or extension. Recovery: check spelling or use the full IANA type string (e.g., `"application/octet-stream"`).

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

### `ref_unicode_lookup`

**Description:** Identify every code point in a string, or look up code points written as U+XXXX or as decimal numbers, or search by name. Each code point returns its Unicode name (or code point label and aliases), general category, code point type, block, script, whitespace, default-ignorable, bidi-control, and invisible flags, UTF-8 and UTF-16 encodings, its NFC/NFD/NFKC/NFKD forms, and the grapheme cluster it belongs to. The summary covers the whole input and lists the index of every invisible, bidi-control, NFKC-changed and ASCII lookalike code point. Use it to find zero-width spaces, non-breaking spaces, bidi overrides, compatibility look-alikes, and other hidden characters, or to see how an emoji sequence or a combining mark is built; pass by `"text"` for any text you did not write yourself.

**Input:**
- `query: string` — text to inspect, or code points to look up; 1–4,096 code points (a character above U+FFFF counts as one)
- `by?: 'auto' | 'text' | 'code_point' | 'decimal' | 'name'` — how to read `query` (default: auto). `auto` reads code point notation when every token is `U+` followed by hex digits, otherwise literal text; `text` inspects every code point as written, whitespace included; `code_point` takes tokens of 1–6 hex digits, optionally written `U+XXXX`, `0xXXXX`, or `\u{XXXX}`, separated by spaces or commas; `decimal` takes decimal tokens from 0 to 1114111. Pass `text` for any text the caller did not write itself: `auto` reads text made only of `U+` tokens as the code points they name, so a string that happens to read `U+202E` is reported as that bidi override, not as its six characters (`interpreted_as` reports the reading used). `auto` never reads decimal digits or bare hex as code points: `"8203"` is the four characters 8, 2, 0, 3, and the response carries a notice naming how to look it up as a code point. In `auto`, a trailing comma (`U+0041,`) is ignored; a `U+` token with more than 6 hex digits fails with `invalid_code_point`.
- `name` matches a complete Unicode name or alias first. Otherwise all search terms must appear as substrings in a stored name. Results follow code point order.
- `records?: 'all' | 'flagged'` — select before paging. A flagged record occurs in at least one of the invisible, bidi-control or NFKC-changed index lists. Positions remain relative to the whole input.
- `offset?: number` — index of the first selected record to return (default 0)
- `limit?: number` — code points per page (default 32; a value above 128 returns 128 with a notice)

**Output:** `{ interpreted_as, records, unicode_version, summary, code_points, truncated, next_offset }`.
- `summary` describes the whole input, not the page: `code_point_count`, `grapheme_cluster_count`, `utf16_length`, `utf8_length` (null when the input holds a surrogate), `well_formed`, `invisible_indices`, `bidi_control_indices`, `nfkc_changed_indices`, `ascii_lookalike_indices` and `scripts` (first-seen order, excluding Common and Inherited).
- Each record carries `index`, `utf16_offset`, `cluster_index`, `code_point`, `char`, `decimal`, `name`, `label`, `aliases`, `category`, `category_name`, `code_point_type`, `block`, `script`, `ascii_lookalike` (ASCII prototype or null), the whitespace, default-ignorable, bidi-control, and invisible flags, `utf8`, `utf16`, and `normalization` (NFC, NFD, NFKC, NFKD as `U+XXXX` lists).
- Code points without a Unicode Name (controls, private-use, surrogates, noncharacters, reserved) return `name: null` and a code point `label` such as `<control-0009>`; `aliases` carries the NameAliases.txt entries (NULL, LINE FEED, BOM).
- `is_invisible` is Default_Ignorable, White_Space, or Cc, excluding TAB, LF, CR, and SPACE, so ordinary text does not report hidden characters.
- Every integer from 0 to 0x10FFFF returns a record, including surrogates, noncharacters, private-use, and reserved code points. An `offset` past the last code point returns an empty page with a notice.

**Display safety:** `char` is the character itself only when it displays safely, and null for controls, format and bidi controls, separators, combining marks, spaces, default-ignorable, private-use, surrogate, noncharacter, and reserved code points. The text output shows `\u{XXXX}` in those places, the notation `by: "code_point"` accepts. No response carries a hidden character raw.

**Errors:**
- `no_match` (NotFound) — no name matches. Try fewer terms.
- `invalid_code_point` (ValidationError) — a token is malformed, the query holds no tokens, or a value is above U+10FFFF. Recovery: with `by: "decimal"`, write each code point as decimal digits from 0 to 1114111; otherwise as `U+` followed by 1–6 hex digits (U+0000–U+10FFFF); separate code points with spaces or commas, or pass `by: "text"`. Following it with `by` unchanged reaches the code point in every mode. A token made only of digits of its notation but longer than a code point takes (more than six hex digits, or more than seven decimal digits) gets a message naming its digit count.

**Annotations:** `readOnlyHint: true`, `openWorldHint: false`

---

## Known Limitations

- **Timezone metadata:** City coverage is limited by `@vvo/tzdb` and the GeoNames population threshold. IANA links can lack country or city metadata even when their clock rules are available.
- **Currency exchange rates not included:** Currency data covers 160 ISO 4217 letter and numeric codes, names, symbols and decimal places. Exchange rates change continuously and are not reference data — use a financial API for live rates.
- **Unit conversion scope:** The server converts compatible numeric quantities across 27 measures. Unsupported units return `unknown_unit`.
- **Periodic table data vintage:** The generated element dataset (`CIAAW 2024 + PubChem Periodic Table (2026-12-29)`) carries CIAAW and PubChem values plus committed editorial metadata; experimentally inaccessible properties return `null`, estimated atomic masses set `atomic_mass_estimated: true`, predicted electron configurations are labeled for Z ≥ 109, and predicted phases are labeled for Z = 110–118.
- **No compound/molecular data:** Element lookup covers individual elements only. Compound lookups (H₂O, NaCl) belong in a chemistry server (pubchem-mcp-server).
