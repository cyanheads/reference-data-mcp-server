# Changelog

All notable changes to this project. Each entry links to its full per-version file in [changelog/](changelog/).

## [0.6.0](changelog/0.6.x/0.6.0.md) — 2026-12-29 · ⚠️ Breaking

Use the same timezone rules on Bun and Node, look up all 355 CODATA quantities and search Unicode characters by name.

## [0.5.1](changelog/0.5.x/0.5.1.md) — 2026-12-20

Convert element densities and nautical miles, and avoid selecting a city timezone for a country such as Armenia.

## [0.5.0](changelog/0.5.x/0.5.0.md) — 2026-12-05 · ⚠️ Breaking

Country lookup handles aliases, diacritics, and ambiguous matches; timezone adds GeoNames cities, UTC-default at, and fall-back occurrence; units add 9 custom units and full names; periodic table regenerates from PubChem; HTTP, MIME, Unicode, and dataset versions updated.

## [0.4.0](changelog/0.4.x/0.4.0.md) — 2026-11-22 · ⚠️ Breaking

Timezone lookup uses complete location names and lists ambiguous matches. Conversion requires an exact IANA ID for ambiguous cities and uses each zone’s historical rules.

## [0.3.0](changelog/0.3.x/0.3.0.md) — 2026-11-21 · ⚠️ Breaking

Adds ref_unicode_lookup for code point and hidden-character lookup, resolves timezone location names written with spaces, accepts mph and kph in ref_unit_convert, and decodes resource IDs once; the city name Rishon LeTsiyyon no longer resolves after the @vvo/tzdb update.

## [0.2.0](changelog/0.2.x/0.2.0.md) — 2026-10-28

Publishes a country/timezone scheduling guide over MCP and plugins, adopts mcp-ts-core 0.13.18 with the HTTP memory-retention fix from 0.13.17, and refreshes plugin and desktop-bundle packaging.

## [0.1.18](changelog/0.1.x/0.1.18.md) — 2026-10-25

Literal Markdown rendering for errors and search context, refreshed timezone data, and mcp-ts-core 0.13.16.

## [0.1.17](changelog/0.1.x/0.1.17.md) — 2026-10-09

mcp-ts-core 0.13.6 → 0.13.14: tool errors carry a request ID, numeric strings and null optionals are repaired on value, limit, and period, integers are accepted for string queries, the MCP Registry HTTP entry starts the HTTP transport, and the Docker image installs dependencies on the build platform.

## [0.1.16](changelog/0.1.x/0.1.16.md) — 2026-09-20 · ⚠️ Breaking

Adopt @cyanheads/mcp-ts-core ^0.13.6: the Bun floor rises to 1.4.0, the development skill tree moves to framework-skills/ so plugin installs no longer pick it up, and tool error text now closes with the reason term a caller can branch on.

## [0.1.15](changelog/0.1.x/0.1.15.md) — 2026-08-24

Adopt @cyanheads/mcp-ts-core ^0.12.3: strict tool inputs, declared structured-error schemas, MCP 2026-07-28 HTTP support, public cache and recovery hints, stateless runtime alignment, Bun 1.4/TypeScript 7 tooling, and synced framework maintenance assets.

## [0.1.14](changelog/0.1.x/0.1.14.md) — 2026-07-16

ref_timezone_convert rejects out-of-range and DST spring-forward-gap datetimes; ref_element_lookup accepts IUPAC/international spellings; ref_constant_lookup reports exact_name for name queries; unit_convert mt/t disambiguation and a README constant-count correction.

## [0.1.13](changelog/0.1.x/0.1.13.md) — 2026-07-16

Adopt @cyanheads/mcp-ts-core ^0.10.14 with install-time supply-chain guards (Socket scanner, minimum release age, Docker --ignore-scripts); fix HTTP cacheability flags (#29), UK ccTLD (#30), molar-volume value (#31), and constant relatedness (#33, #36).

## [0.1.12](changelog/0.1.x/0.1.12.md) — 2026-06-20

Adopt @cyanheads/mcp-ts-core ^0.10.9; new dependency-specifier devcheck guard, plugin-manifest packaging checks, fresh-scaffold/worktree devcheck guards, synced framework skills.

## [0.1.11](changelog/0.1.x/0.1.11.md) — 2026-06-15

ref_constant_lookup surfaces a match_strategy field; ref_geo_lookup emits a fuzzy-match enrichment notice.

## [0.1.10](changelog/0.1.x/0.1.10.md) — 2026-06-12

Adopt @cyanheads/mcp-ts-core ^0.10.6; explicit createApp name/title identity; reclassify InvalidParams error contracts to ValidationError; Dockerfile HEALTHCHECK + version label; .mcpb bundle cleanup.

## [0.1.9](changelog/0.1.x/0.1.9.md) — 2026-06-04

Fix ref_unit_convert describe examples (mph→m/h, BTU→kJ); remove unreachable validation guards in timezone-service convert().

## [0.1.8](changelog/0.1.x/0.1.8.md) — 2026-06-02

Adopt @cyanheads/mcp-ts-core ^0.9.21: per-request log context fix, secret-scrubbing in fetchWithTimeout errors, withRetry fail-fast, ctx.fail retryable flag.

## [0.1.7](changelog/0.1.x/0.1.7.md) — 2026-05-30

enrichment adoption on ref_geo_search and ref_element_search — applied-filter echo, true match totals, and empty-result guidance in typed enrichment block

## [0.1.6](changelog/0.1.x/0.1.6.md) — 2026-05-28 · 🛡️ Security

mcp-ts-core ^0.9.9 → ^0.9.13: 413 body cap, HTTP session-init gate, quieter error logs, GET /mcp keywords; ValidationError reclassifications; dep refresh

## [0.1.5](changelog/0.1.x/0.1.5.md) — 2026-05-26

Add hosted server endpoint, FUNDING.yml, publish-mcp script, hosted URL badge

## [0.1.4](changelog/0.1.x/0.1.4.md) — 2026-05-24

Drop tsx, align all scripts to bun-native execution, revert Dockerfile build stage to oven/bun:1.3, add funding block

## [0.1.3](changelog/0.1.x/0.1.3.md) — 2026-05-24

Field-test fixes: 7 bugs resolved across tool definitions, service internals, and resource routing; 12 files simplified; 15 regression tests added

## [0.1.2](changelog/0.1.x/0.1.2.md) — 2026-05-24

Scope npm package to @cyanheads/reference-data-mcp-server; fix bundle script and author field

## [0.1.1](changelog/0.1.x/0.1.1.md) — 2026-05-24

Launch release — 10 tools, 3 resources, 7 services, 97 tests; field-test fixes across all domains

## [0.1.0](changelog/0.1.x/0.1.0.md) — 2026-05-24

Initial release — pure in-memory reference data server covering geo, timezone, elements, physical constants, units, HTTP status codes, and MIME types
