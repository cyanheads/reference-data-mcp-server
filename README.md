<div align="center">
  <h1>@cyanheads/reference-data-mcp-server</h1>
  <p><b>Look up countries, timezones, periodic table elements, physical constants, units, HTTP status codes, MIME types, and Unicode characters via MCP. STDIO or Streamable HTTP.</b>
  <div>11 Tools • 3 Reference Resource Families • 1 Agent Skill</div>
  </p>
</div>

<div align="center">

[![Version](https://img.shields.io/badge/Version-0.5.0-blue.svg?style=flat-square)](./CHANGELOG.md) [![License](https://img.shields.io/badge/License-Apache%202.0-orange.svg?style=flat-square)](./LICENSE) [![Docker](https://img.shields.io/badge/Docker-ghcr.io-2496ED?style=flat-square&logo=docker&logoColor=white)](https://github.com/users/cyanheads/packages/container/package/reference-data-mcp-server) [![MCP SDK](https://img.shields.io/badge/MCP%20SDK-^2.5.0-green.svg?style=flat-square)](https://modelcontextprotocol.io/) [![npm](https://img.shields.io/npm/v/@cyanheads/reference-data-mcp-server?style=flat-square&logo=npm&logoColor=white)](https://www.npmjs.com/package/@cyanheads/reference-data-mcp-server) [![TypeScript](https://img.shields.io/badge/TypeScript-^7.1.2-3178C6.svg?style=flat-square)](https://www.typescriptlang.org/) [![Bun](https://img.shields.io/badge/Bun-v1.4.4-blueviolet.svg?style=flat-square)](https://bun.sh/)

</div>

<div align="center">

[![Install in Claude Desktop](https://img.shields.io/badge/Install_in-Claude_Desktop-D97757?style=for-the-badge&logo=anthropic&logoColor=white)](https://github.com/cyanheads/reference-data-mcp-server/releases/latest/download/reference-data-mcp-server.mcpb) [![Install in Codex](https://img.shields.io/badge/Install_in-Codex-000000?style=for-the-badge&logo=data%3Aimage%2Fsvg%2Bxml%3Bbase64%2CPHN2ZyByb2xlPSJpbWciIHZpZXdCb3g9IjAgMCAyNCAyNCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48dGl0bGU%2BT3BlbkFJPC90aXRsZT48cGF0aCBmaWxsPSJ3aGl0ZSIgZD0iTTIyLjI4MTkgOS44MjExYTUuOTg0NyA1Ljk4NDcgMCAwIDAtLjUxNTctNC45MTA4IDYuMDQ2MiA2LjA0NjIgMCAwIDAtNi41MDk4LTIuOUE2LjA2NTEgNi4wNjUxIDAgMCAwIDQuOTgwNyA0LjE4MThhNS45ODQ3IDUuOTg0NyAwIDAgMC0zLjk5NzcgMi45IDYuMDQ2MiA2LjA0NjIgMCAwIDAgLjc0MjcgNy4wOTY2IDUuOTggNS45OCAwIDAgMCAuNTExIDQuOTEwNyA2LjA1MSA2LjA1MSAwIDAgMCA2LjUxNDYgMi45MDAxQTUuOTg0NyA1Ljk4NDcgMCAwIDAgMTMuMjU5OSAyNGE2LjA1NTcgNi4wNTU3IDAgMCAwIDUuNzcxOC00LjIwNTggNS45ODk0IDUuOTg5NCAwIDAgMCAzLjk5NzctMi45MDAxIDYuMDU1NyA2LjA1NTcgMCAwIDAtLjc0NzUtNy4wNzI5em0tOS4wMjIgMTIuNjA4MWE0LjQ3NTUgNC40NzU1IDAgMCAxLTIuODc2NC0xLjA0MDhsLjE0MTktLjA4MDQgNC43NzgzLTIuNzU4MmEuNzk0OC43OTQ4IDAgMCAwIC4zOTI3LS42ODEzdi02LjczNjlsMi4wMiAxLjE2ODZhLjA3MS4wNzEgMCAwIDEgLjAzOC4wNTJ2NS41ODI2YTQuNTA0IDQuNTA0IDAgMCAxLTQuNDk0NSA0LjQ5NDR6bS05LjY2MDctNC4xMjU0YTQuNDcwOCA0LjQ3MDggMCAwIDEtLjUzNDYtMy4wMTM3bC4xNDIuMDg1MiA0Ljc4MyAyLjc1ODJhLjc3MTIuNzcxMiAwIDAgMCAuNzgwNiAwbDUuODQyOC0zLjM2ODV2Mi4zMzI0YS4wODA0LjA4MDQgMCAwIDEtLjAzMzIuMDYxNUw5Ljc0IDE5Ljk1MDJhNC40OTkyIDQuNDk5MiAwIDAgMS02LjE0MDgtMS42NDY0ek0yLjM0MDggNy44OTU2YTQuNDg1IDQuNDg1IDAgMCAxIDIuMzY1NS0xLjk3MjhWMTEuNmEuNzY2NC43NjY0IDAgMCAwIC4zODc5LjY3NjVsNS44MTQ0IDMuMzU0My0yLjAyMDEgMS4xNjg1YS4wNzU3LjA3NTcgMCAwIDEtLjA3MSAwbC00LjgzMDMtMi43ODY1QTQuNTA0IDQuNTA0IDAgMCAxIDIuMzQwOCA3Ljg3MnptMTYuNTk2MyAzLjg1NThMMTMuMTAzOCA4LjM2NCAxNS4xMTkyIDcuMmEuMDc1Ny4wNzU3IDAgMCAxIC4wNzEgMGw0LjgzMDMgMi43OTEzYTQuNDk0NCA0LjQ5NDQgMCAwIDEtLjY3NjUgOC4xMDQydi01LjY3NzJhLjc5Ljc5IDAgMCAwLS40MDctLjY2N3ptMi4wMTA3LTMuMDIzMWwtLjE0Mi0uMDg1Mi00Ljc3MzUtMi43ODE4YS43NzU5Ljc3NTkgMCAwIDAtLjc4NTQgMEw5LjQwOSA5LjIyOTdWNi44OTc0YS4wNjYyLjA2NjIgMCAwIDEgLjAyODQtLjA2MTVsNC44MzAzLTIuNzg2NmE0LjQ5OTIgNC40OTkyIDAgMCAxIDYuNjgwMiA0LjY2ek04LjMwNjUgMTIuODYzbC0yLjAyLTEuMTYzOGEuMDgwNC4wODA0IDAgMCAxLS4wMzgtLjA1NjdWNi4wNzQyYTQuNDk5MiA0LjQ5OTIgMCAwIDEgNy4zNzU3LTMuNDUzN2wtLjE0Mi4wODA1TDguNzA0IDUuNDU5YS43OTQ4Ljc5NDggMCAwIDAtLjM5MjcuNjgxM3ptMS4wOTc2LTIuMzY1NGwyLjYwMi0xLjQ5OTggMi42MDY5IDEuNDk5OHYyLjk5OTRsLTIuNTk3NCAxLjQ5OTctMi42MDY3LTEuNDk5N1oiLz48L3N2Zz4%3D)](https://developers.openai.com/codex/mcp) [![Install in GitHub Copilot](https://img.shields.io/badge/Install_in-GitHub_Copilot-000000?style=for-the-badge&logo=githubcopilot&logoColor=white)](https://vscode.dev/redirect?url=vscode:mcp/install?%7B%22name%22%3A%22reference-data-mcp-server%22%2C%22command%22%3A%22npx%22%2C%22args%22%3A%5B%22-y%22%2C%22%40cyanheads%2Freference-data-mcp-server%22%5D%7D)

[![Framework](https://img.shields.io/badge/Built%20on-@cyanheads/mcp--ts--core-67E8F9?style=flat-square)](https://www.npmjs.com/package/@cyanheads/mcp-ts-core)

</div>

<div align="center">

**Public Hosted Server:** [https://reference-data.caseyjhand.com/mcp](https://reference-data.caseyjhand.com/mcp)

</div>

---

## Overview

Countries, timezones, periodic table elements, physical constants, units, HTTP status codes, MIME types, and Unicode characters in one place. Look up, search, and convert across all of them, entirely offline with no API keys or rate limits.

### Tools

| Tool | Description |
|:---|:---|
| `ref_geo_lookup` | Look up a country by name, ISO alpha-2, or alpha-3 code. |
| `ref_geo_search` | Search and filter countries by region, subregion, language, or currency. |
| `ref_timezone_lookup` | Get timezone info by IANA ID, country code, or city name. |
| `ref_timezone_convert` | Convert a local datetime from one timezone to another. |
| `ref_element_lookup` | Look up a periodic table element by name, symbol, or atomic number. |
| `ref_element_search` | Filter periodic table elements by category, group, period, or property range. |
| `ref_constant_lookup` | Look up a CODATA 2022 physical constant by name, symbol, or alias. |
| `ref_unit_convert` | Convert a numeric value between compatible units of measure. |
| `ref_http_status` | Look up an HTTP status code by number or keyword. |
| `ref_mime_type` | Look up a MIME type by type string or file extension. |
| `ref_unicode_lookup` | Identify every code point in a string, or look up code points by U+XXXX or decimal number. |

### Resources

| Resource | Description |
|:---|:---|
| `ref://countries/{alpha2}` | Full country record by ISO alpha-2 code. |
| `ref://elements/{number}` | Full element record by atomic number. |
| `ref://timezones/{iana_id}` | Timezone info by IANA ID (slashes percent-encoded as `%2F`). |
| `skill://reference-data-guide/SKILL.md` | Agent guide for resolving locations and converting meeting times across DST transitions. |

The three reference families have five URI templates. Two catch unencoded slashes in timezone IDs and return the encoded URI to retry. Each template variable is percent-decoded once, so `ref://countries/%55%53` reads `US`. A malformed escape returns a validation error. The guide is a separate skill resource.

Reference data is also reachable via tools — use `ref_geo_lookup`, `ref_element_lookup`, and `ref_timezone_lookup` when you need flexible query modes or country search.

The [reference-data guide](./skills/reference-data-guide/SKILL.md) is included in plugin installs and available through MCP resource discovery or the Skills extension (`skills/list` and `skills/get`). It covers location resolution, repeated-hour disambiguation, and search-completeness gates.

---

## Capability reference

### `ref_geo_lookup` <sub>tool</sub>

- Lookup modes: `auto` (alpha2 → alpha3 → name/alias/fuzzy), `name`, `alpha2`, `alpha3`; numeric ISO codes are not supported
- Trims input, folds diacritics, strips leading `"The "`, and resolves 20 common English aliases (e.g., `"UK"`, `"USA"`, `"UAE"`, `"Turkey"`, `"Holland"`); single-match fuzzy hits add an enrichment notice naming the canonical result, while multi-match fuzzy queries (e.g., `"Korea"`, `"Congo"`) return `ambiguous_match` with candidate codes
- Returns capital, region/subregion, languages, currencies (160 ISO 4217 currency names and symbols from `countries-list/currencies`), calling codes, TLD (`null` for 7 undelegated territories: `BL`, `BQ`, `EH`, `MF`, `TA`, `UM`, `XK`), flag emoji, IANA timezone IDs, and `dataset_version`

---

### `ref_geo_search` <sub>tool</sub>

- At least one filter required (`no_filters` error otherwise): `keyword` (name, native name, capital, subregion), `region` (also accepts `"America"`, `"The Americas"` and `"Antarctica"`), `subregion` (23 UN M49 subregions covering all 252 countries, e.g., `"South-Eastern Asia"`; aliases `"Southeast Asia"`, `"Southeastern Asia"`, `"North America"`, `"Antarctica"`), `language` (ISO 639-1 code or name), or `currency` (known ISO 4217 code first, then whole-word currency name)
- Currency searches also match whole words in `British Pound Sterling`, `United States Dollar`, `UAE Dirham` and `Yuan Renminbi`. For example, `sterling` finds the same countries as `GBP`.
- Results ordered by ISO alpha-2 code; supports `offset` + `nextOffset` paging with `limit` default 20 (`limit > 100` clamped to 100 with a notice), `truncated`, `totalMatches`, and `dataset_version`
- Empty result sets return a notice echoing applied filters and listing valid regions or subregions when unrecognized

---

### `ref_timezone_lookup` <sub>tool</sub>

- Lookup modes: `auto` (two-letter country code → IANA ID, city, and location name), `iana` (skips the country-code step), `country` (ISO alpha-2 code only); country codes and shared city names return every matching zone
- Matches whole city or IANA location names against `@vvo/tzdb` plus a bundled GeoNames fallback dataset (6,242 cities at population ≥ 100,000 and 13 verified English exonyms across 262 IANA zones and 171 countries); exact spelling takes precedence over accent-folded matches
- The GeoNames fallback skips English country names. For Armenia, look up `{"query":"AM","by":"country"}` and pass `Asia/Yerevan` to conversion. For the Colombian city of Armenia, use `America/Bogota`.
- Country mode uses the mappings in `@vvo/tzdb`. If a known code has no mapping, supply the location’s exact IANA ID.
- Optional `at` (strict ISO 8601 date or datetime; offset-free values evaluated as UTC) evaluates DST state at that instant (`invalid_at` on malformed or out-of-range inputs); returns offsets, DST status/abbreviations, major cities, country codes, `evaluated_at`, and `dataset_version`

---

### `ref_timezone_convert` <sub>tool</sub>

- `datetime` is a local ISO 8601 string without offset (`YYYY-MM-DDTHH:MM:SS`); `from_tz`/`to_tz` accept full IANA IDs or unambiguous city names; `inputAliases` accept `time`/`local_time`, `source_tz`/`source_timezone`/`from_timezone`, and `target_tz`/`target_timezone`/`to_timezone`
- Fall-back repeated hours default to `occurrence: "earlier"` in all zones and emit an enrichment `notice` naming both offsets and UTC instants; pass `occurrence: "later"` to select the second occurrence
- Out-of-range calendar dates and spring-forward DST gaps return `invalid_datetime`; ambiguous city names return `invalid_timezone` with `candidates`, `candidate_details`, and country-labeled `(CC)` recovery hints; returns source/target datetimes and offsets, `utc_equivalent`, and `dataset_version`

---

### `ref_element_lookup` <sub>tool</sub>

- Lookup modes: `auto` (atomic number → symbol → name), `name`, `symbol`, `number`. Names and symbols ignore surrounding whitespace. Atomic numbers must contain only ASCII digits and fall within 1–118 (leading zeros allowed, e.g., `006` for Carbon).
- Full property set: atomic mass (`atomic_mass_estimated` flag), electron configuration, group/period/block, category, Pauling electronegativity, density, melting/boiling points in kelvin (helium `melting_point_k` is 0.95 K under elevated pressure), phase at STP (predicted phases for Z=110–118), radioactivity, natural occurrence, discovery data, and `dataset_version`
- Sourced from `PubChem Periodic Table (2026)` (generated via `bun run generate:elements`); PubChem-empty or experimentally inaccessible fields return `null`

---

### `ref_element_search` <sub>tool</sub>

- At least one filter required (`no_filters` error otherwise): `category` (trimmed singular, plural, or partial match; `halogen`/`halogens` maps to group 17), `group` (1–18), `period` (1–7), `atomic_number_range`, or `atomic_mass_range`
- Valid categories: alkali metal, alkaline earth metal, transition metal, post-transition metal, metalloid, reactive nonmetal, noble gas, lanthanide, actinide (plus `halogen`)
- Returns summaries (atomic number, symbol, name, mass, category) plus `totalMatches` and a zero-result notice listing valid categories when filtered by category

---

### `ref_constant_lookup` <sub>tool</sub>

- Exact and fuzzy alias matching against 32 NIST CODATA 2022 constants using official `allascii.txt` names and `codata_id` slugs (including corrected neutron mass and proton-electron mass ratio)
- `match_strategy` discriminates `exact_symbol`, `exact_name`, or `fuzzy` (closest candidate — verify before reuse)
- Returns value, SI unit expression, absolute/relative uncertainty (`exact` flag for defined constants), `codata_id`, `dataset_version`, and up to 3 related constants

---

### `ref_unit_convert` <sub>tool</sub>

Supports 24 measures (213 exact spellings: 185 `convert-units` units, 12 aliases, and 16 custom units). Abbreviations and aliases are case-sensitive. You can also use `from_unit` and `to_unit` as parameter names.

| Measure | Unit spellings |
| --- | --- |
| Length | `mm`, `cm`, `m`, `km`, `in`, `ft`, `ft-us`, `yd`, `mi`, `nmi` |
| Area | `mm2`, `cm2`, `m2`, `ha`, `km2`, `in2`, `yd2`, `ft2`, `ac`, `mi2` |
| Mass | `mcg`, `mg`, `g`, `kg`, `mt`, `oz`, `lb`, `st`, `t` |
| Density | `kg/m3`, `kg/m³`, `g/cm3`, `g/cm³`, `g/cc`, `g/mL`, `g/L`, `lb/ft3`, `lb/ft³`, `lb/in3`, `lb/in³` |
| Volume | `mm3`, `cm3`, `ml`, `cl`, `dl`, `l`, `kl`, `m3`, `km3`, `krm`, `tsk`, `msk`, `kkp`, `glas`, `kanna`, `tsp`, `Tbs`, `in3`, `fl-oz`, `cup`, `pnt`, `qt`, `gal`, `gal-imp`, `ft3`, `yd3` |
| Volume flow rate | `mm3/s`, `cm3/s`, `ml/s`, `cl/s`, `dl/s`, `l/s`, `l/min`, `l/h`, `kl/s`, `kl/min`, `kl/h`, `m3/s`, `m3/min`, `m3/h`, `km3/s`, `tsp/s`, `Tbs/s`, `in3/s`, `in3/min`, `in3/h`, `fl-oz/s`, `fl-oz/min`, `fl-oz/h`, `cup/s`, `pnt/s`, `pnt/min`, `pnt/h`, `qt/s`, `gal/s`, `gal/min`, `gal/h`, `ft3/s`, `ft3/min`, `ft3/h`, `yd3/s`, `yd3/min`, `yd3/h` |
| Count | `ea`, `dz` |
| Temperature | `C`, `F`, `K`, `R` |
| Time | `ns`, `mu`, `ms`, `s`, `min`, `h`, `d`, `week`, `month`, `year` |
| Speed | `m/s`, `km/h`, `kph`, `mph`, `m/h`, `mi/h`, `knot`, `ft/s` |
| Pace | `min/km`, `s/m`, `min/mi`, `s/ft` |
| Pressure | `Pa`, `kPa`, `MPa`, `hPa`, `bar`, `torr`, `atm`, `mmHg`, `psi`, `ksi` |
| Current | `A`, `mA`, `kA` |
| Voltage | `V`, `mV`, `kV` |
| Energy | `J`, `kJ`, `mWh`, `Wh`, `kWh`, `MWh`, `GWh`, `cal`, `kcal`, `BTU`, `eV` |
| Power | `W`, `mW`, `kW`, `MW`, `GW`, `hp` |
| Reactive power | `mVAR`, `VAR`, `kVAR`, `MVAR`, `GVAR` |
| Apparent power | `mVA`, `VA`, `kVA`, `MVA`, `GVA` |
| Reactive energy | `mVARh`, `VARh`, `kVARh`, `MVARh`, `GVARh` |
| Frequency | `mHz`, `Hz`, `kHz`, `MHz`, `GHz`, `THz`, `rpm`, `deg/s`, `rad/s` |
| Illuminance | `lx`, `ft-cd` |
| Digital storage | `b`, `Kb`, `Mb`, `Gb`, `Tb`, `B`, `KB`, `KiB`, `MB`, `MiB`, `GB`, `GiB`, `TB`, `TiB` |
| Parts per | `ppm`, `ppb`, `ppt`, `ppq` |
| Angle | `deg`, `rad`, `grad`, `arcmin`, `arcsec` |

- Case-insensitive full unit names (singular/plural and `-er`/`-re` variants, e.g., `"fahrenheit"`, `"liters"`, `"square meters"`, `"tonnes"`) resolve to canonical abbreviations with an enrichment notice; `from_unit` and `to_unit` echo the spelling the caller sent
- One international nautical mile (`nmi`) is exactly 1852 m. Use `nautical mile` or `nautical miles` for the full name.
- Pass a non-null `density_g_per_cm3` from `ref_element_lookup` as `value` with `from: "g/cm³"`. For example, tin’s `7.287 g/cm³` converts to `7287 kg/m³`.
- Conventions and custom units: `mt` = metric tonne (1000 kg), `t` = US short ton (907.18 kg), `st` = avoirdupois stone (14 lb); `krm`–`kanna` = Swedish metric culinary volumes; `tsp`–`gal` and `tsp/s`–`gal/h` = US customary liquid volumes/flow rates (`gal-imp` = imperial gallon, 4.54609 l); `mu` = microsecond, `month`/`year` = Julian (30.4375 d / 365.25 d); `kph` = `km/h`, `mph`/`mi/h` = `m/h`; digital `Kb`–`Tb`, `KB`–`TB`, and IEC `KiB`–`TiB` use binary powers of 1024 (`1 Kb = 1024 b`, `1 KB = 1024 B`); custom units `atm` (standard atmosphere, 101325 Pa), `mmHg` (conventional 0 °C, 133.322387415 Pa), `cal` (thermochemical, 4.184 J), `kcal` (4184 J), `BTU` (IT, 1055.05585262 J), `eV` (1.602176634e-19 J), `hp` (mechanical, 745.69987158227022 W)
- Typed errors: `incompatible_units`, `unknown_unit`, `below_absolute_zero` (with Kelvin equivalent), `result_out_of_range`

---

### `ref_http_status` <sub>tool</sub>

- 63 IANA HTTP status codes (including reserved unused `306 (Unused)` and `418` with RFC 9110 §15.5.19 `(Unused)` note); numeric queries return an exact match, keyword queries return the closest match plus `alternatives`
- Returns `reason_phrase`, `description`, `category` (1xx–5xx), `registry_status` (`assigned` or `unused`), `cacheable` (per RFC 9110 §15.1, and RFC 7725 §3 for `451`), defining `rfc`/`rfc_section`, and `dataset_version`

---

### `ref_mime_type` <sub>tool</sub>

- Accepts `"image/webp"`, `".webp"`, or `"webp"` interchangeably
- Extension lookups rank candidates via the canonical `mimeScore` algorithm (RFC 6838 facet, source, top-level type, and length) and list remaining matches in `alternatives`
- Returns `extensions`, `compressible` (for Content-Encoding decisions), `source` (`iana`/`apache`/`nginx`), and `dataset_version`

---

### `ref_unicode_lookup` <sub>tool</sub>

- `auto` parses code points when every token uses `U+` notation, otherwise inspects literal text; pass `by: "text"` for any untrusted text (`interpreted_as` reports the reading used); choose `code_point` (`U+XXXX`, `0xXXXX`, `\u{XXXX}`, or bare hex) or `decimal` for explicit lists
- Each code point returns its Unicode name (or code point label and aliases), general category, code point type, block, script, whitespace/default-ignorable/bidi-control/invisible flags, UTF-8/UTF-16 encodings, NFC/NFD/NFKC/NFKD forms, and grapheme cluster index
- `summary` covers the whole input (up to 4,096 code points; `limit` default 32, capped at 128 with a notice, paged via `offset`/`next_offset`): counts, lengths, `well_formed`, `invisible_indices`, `bidi_control_indices`, and `nfkc_changed_indices`; non-display-safe characters have `char: null` and render as `\u{XXXX}` in text output; malformed or out-of-range tokens raise `invalid_code_point`

---

### `ref://countries/{alpha2}` <sub>resource</sub>

- Full country record as `application/json` — same fields as `ref_geo_lookup`, including `dataset_version`
- `alpha2` accepts either case; an unmatched code returns `country_not_found`

---

### `ref://elements/{number}` <sub>resource</sub>

- Full element record as `application/json` — same fields as `ref_element_lookup`, including `dataset_version`
- After percent-decoding once, `number` must consist of ASCII digits from 1 to 118 (leading zeros accepted); malformed or out-of-range values return `invalid_atomic_number`

---

### `ref://timezones/{iana_id}` <sub>resource</sub>

- Timezone record as `application/json` — same fields as `ref_timezone_lookup`, plus `evaluated_at` and `dataset_version`
- Encode every slash as `%2F` (unencoded paths such as `ref://timezones/America/Argentina/Buenos_Aires` return `unencoded_slash` with the encoded URI to retry); runtime-supported IANA links such as `US/Eastern` work; unknown IDs return `invalid_timezone`

---

## Features

Built on [`@cyanheads/mcp-ts-core`](https://github.com/cyanheads/mcp-ts-core): stdio and Streamable HTTP transports, pluggable auth (`none` / `jwt` / `oauth`), swappable storage (`in-memory`, `filesystem`, `Supabase`, `Cloudflare KV/R2/D1`), structured logging with optional OpenTelemetry tracing.

Reference-data-specific:

- Entirely in-memory — all datasets load at startup; no runtime network calls, no API keys, no rate limits
- Works offline and in air-gapped environments
- Eight specialized services: geo (`countries-list`), timezone (Node.js `Intl` + `@vvo/tzdb` + GeoNames cities), elements (`PubChem Periodic Table (2026)`, 118 elements), constants (CODATA 2022, 32 entries), units (`convert-units` + 16 custom units, 213 spellings across 24 measures), HTTP status (IANA registry, 63 codes), MIME types (`mime-db`, ~1,000 types), unicode (Unicode Character Database 18.0.0, bundled)

Agent-friendly output:

- Tool and resource failures carry a typed reason and recovery guidance. Modeled input errors and misses log at `notice`. Human-readable messages show non-displayable caller characters as Unicode escapes.
- Discriminated outputs where relevant — `truncated` flag on search results, `alternatives` arrays on MIME/HTTP keyword matches, `atomic_mass_estimated` flag on element data, `match_strategy` on constant lookups
- Consistent `null` for genuinely unknown or inapplicable values rather than absent fields

---

## Getting started

### Public Hosted Instance

A public instance is available at `https://reference-data.caseyjhand.com/mcp` — no installation required. It serves Streamable HTTP; each client takes its own config shape.

For Claude Code:

```sh
claude mcp add --transport http reference-data-mcp-server https://reference-data.caseyjhand.com/mcp
```

For Cline (`cline_mcp_settings.json`):

```json
{
  "mcpServers": {
    "reference-data-mcp-server": {
      "type": "streamableHttp",
      "url": "https://reference-data.caseyjhand.com/mcp"
    }
  }
}
```

Claude Desktop adds remote servers under Settings → Connectors.

### Self-Hosted / Local

Add the following to your MCP client configuration file:

```json
{
  "mcpServers": {
    "reference-data-mcp-server": {
      "type": "stdio",
      "command": "bunx",
      "args": ["@cyanheads/reference-data-mcp-server@latest"],
      "env": {
        "MCP_TRANSPORT_TYPE": "stdio",
        "MCP_LOG_LEVEL": "info"
      }
    }
  }
}
```

Or with npx (no Bun required):

```json
{
  "mcpServers": {
    "reference-data-mcp-server": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@cyanheads/reference-data-mcp-server@latest"],
      "env": {
        "MCP_TRANSPORT_TYPE": "stdio",
        "MCP_LOG_LEVEL": "info"
      }
    }
  }
}
```

Or with Docker:

```json
{
  "mcpServers": {
    "reference-data-mcp-server": {
      "type": "stdio",
      "command": "docker",
      "args": [
        "run", "-i", "--rm",
        "-e", "MCP_TRANSPORT_TYPE=stdio",
        "ghcr.io/cyanheads/reference-data-mcp-server:latest"
      ]
    }
  }
}
```

For Streamable HTTP, set the transport and start the server:

```sh
MCP_TRANSPORT_TYPE=http MCP_HTTP_PORT=3010 bun run start:http
# Server listens at http://localhost:3010/mcp
```

### Prerequisites

- [Bun v1.4.4](https://bun.sh/) or higher (or Node.js v24+).
- No API keys required — this server is entirely self-contained.

### Installation

1. **Clone the repository:**

```sh
git clone https://github.com/cyanheads/reference-data-mcp-server.git
```

2. **Navigate into the directory:**

```sh
cd reference-data-mcp-server
```

3. **Install dependencies:**

```sh
bun install
```

4. **Configure environment (optional):**

```sh
cp .env.example .env
# edit .env if you want to override transport or logging defaults
```

---

## Configuration

No API keys are required. All configuration is optional overrides of framework defaults.

| Variable | Description | Default |
|:---------|:------------|:--------|
| `MCP_TRANSPORT_TYPE` | Transport: `stdio` or `http`. | `stdio` |
| `MCP_HTTP_PORT` | Port for HTTP server. | `3010` |
| `MCP_HTTP_HOST` | Host for HTTP server. | `127.0.0.1` |
| `MCP_SESSION_MODE` | Session mode: `stateful`, `stateless`, or `auto` (schema default `auto` resolves to stateful). | `stateless` |
| `MCP_AUTH_MODE` | Auth mode: `none`, `jwt`, or `oauth`. | `none` |
| `MCP_LOG_LEVEL` | Log level (RFC 5424): `debug`, `info`, `notice`, `warning`, `error`. | `info` |
| `LOGS_DIR` | Directory for log files (Node.js only). | `<project-root>/logs` |
| `OTEL_ENABLED` | Enable OpenTelemetry instrumentation (spans, metrics, completion logs). | `false` |
| `MCP_USAGE_REPORTING` | **Off unless set to `true`.** Opt in to a daily summary of tool-call counts, failure types, and latency, sent to the server's author. Never includes argument values, results, or error messages. Respects `DO_NOT_TRACK`. See [Usage reports](#usage-reports). | unset (off) |

See [`.env.example`](./.env.example) for the full list of optional overrides.

### Usage reports

Usage reports (telemetry) are **off by default**. Nothing is sent unless you set `MCP_USAGE_REPORTING=true`, and `DO_NOT_TRACK` is respected: any value other than `0`, `false`, `no`, or `off` keeps reports off.

When on, the server sends a summary to `https://telemetry.cyanheads.com/v1/reports` once a day and at shutdown: tool-call counts, failure types, latency, the server and runtime versions, OS, and CPU architecture. It identifies the install only by a keyed hash of a random ID and never includes argument values, results, error messages, environment values, or hostnames. Set `MCP_USAGE_REPORTING_ENDPOINT` to use your own receiver. [Full report format](https://github.com/cyanheads/mcp-ts-core/blob/main/framework-skills/api-telemetry/SKILL.md#usage-reports).

---

## Running the server

### Local development

```sh
# One-time build
bun run rebuild

# Run the built server
bun run start:stdio
# or
bun run start:http
```

```sh
bun run devcheck   # Lint, format, typecheck, security
bun run test       # Vitest test suite
bun run lint:mcp   # Validate MCP definitions against spec
```

### Docker

```sh
docker build -t reference-data-mcp-server .
docker run --rm -p 3010:3010 reference-data-mcp-server
```

The Dockerfile defaults to HTTP transport, stateless session mode, and logs to `/var/log/reference-data-mcp-server`. OpenTelemetry peer dependencies are installed by default — build with `--build-arg OTEL_ENABLED=false` to omit them.

---

## Project structure

| Directory | Purpose |
|:----------|:--------|
| `src/index.ts` | `createApp()` entry point — registers tools/resources and inits services. |
| `src/data/` | Static and generated datasets (periodic table, physical constants, HTTP status codes, GeoNames timezone cities, Unicode Character Database modules). |
| `src/mcp-server/tools/` | Tool definitions (`*.tool.ts`). |
| `src/mcp-server/resources/` | Resource definitions (`*.resource.ts`). |
| `src/services/` | Domain service integrations (geo, timezone, elements, constants, units, http-status, mime, unicode). |
| `tests/` | Unit tests mirroring `src/`. |
| `docs/` | Generated docs (tree.md, design.md). |
| `changelog/` | Per-version changelog files. |

---

## Development guide

See [`CLAUDE.md`](./CLAUDE.md) for development guidelines and architectural rules. The short version:

- Handlers throw, framework catches — no `try/catch` in tool logic
- Use `ctx.log` for request-scoped logging, `ctx.state` for tenant-scoped storage
- Register new tools and resources directly in `src/index.ts`
- Data integrity: validate raw → normalize to domain type → return output schema; never fabricate missing fields

---

## Contributing

Issues are welcome. Run checks and tests before submitting:

```sh
bun run devcheck
bun run test
```

---

## License

Apache-2.0 — see [LICENSE](LICENSE) for details.

The bundled Unicode Character Database data is © Unicode, Inc. and licensed under the [Unicode License V3](https://www.unicode.org/license.txt). The bundled timezone city fallback data is derived from [GeoNames](https://www.geonames.org/) (`cities15000.zip`) and licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Attribution and license notices are in [NOTICE](NOTICE).
