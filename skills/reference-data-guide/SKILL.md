---
name: reference-data-guide
description: Resolve country and timezone identities with ref_* tools before converting meeting times. Use for scheduling across locations, ambiguous timezone names, daylight-saving transitions, and checking country-search coverage.
license: Apache-2.0
metadata:
  author: "cyanheads"
  version: "1.3"
---

## Scope

Use this guide when a scheduling task starts with a country or city rather than a known timezone, or when a daylight-saving transition makes a wall-clock time uncertain. For a direct reference lookup, the tool descriptions carry the contract. These tools convert individual moments; they do not create calendar events or identify the next DST transition.

## Identifiers

Carry the country `alpha2` returned by `ref_geo_search` or `ref_geo_lookup` into `ref_timezone_lookup` when enumerating that country's zones. Carry a returned `iana_id` into `ref_timezone_convert`. Country codes identify countries, not a single local timezone.

## Gates

- If the location is a country, resolve it to its two-letter code first. For Armenia, pass `{"query":"AM","by":"country"}` to `ref_timezone_lookup` and use `Asia/Yerevan`. The city of Armenia in Colombia uses `America/Bogota`. Ask which location the caller means if the context leaves both plausible.
- Look up the whole city name before converting. `ref_timezone_lookup` searches `@vvo/tzdb` plus a bundled GeoNames city fallback (population ≥ 100,000 and verified English exonyms), and returns every matching zone for shared city names such as `Springfield`, `Cambridge`, `Richmond`, `St Petersburg`, or `Kingston`. Passing an ambiguous city directly to `ref_timezone_convert` fails with `invalid_timezone`, country-labeled `(CC)` hints, and `candidate_details`. Use the intended country or city to select the zone, then pass that exact IANA ID to conversion; ask for the location when the available details leave several candidates.
- Evaluate timezone state at the event's instant, not at the current time. `ref_timezone_lookup` parses `at` strictly as ISO 8601 and evaluates offset-free values as UTC (deterministic across deployments). Pass an explicit UTC offset when the event time is known in a non-UTC offset. This differs from conversion, where the offset-free datetime is local to the source zone.
- Check for repeated fall-back hours on conversion. During a fall-back transition, `ref_timezone_convert` defaults to `occurrence: "earlier"` across all zones and emits an enrichment `notice` naming both valid occurrences (their UTC offsets and UTC instants). If the caller intended the second occurrence, call `ref_timezone_convert` with `occurrence: "later"` directly rather than working around via UTC.
- If conversion rejects a spring-forward gap, obtain a real replacement time; do not silently shift the meeting into the next valid hour.
- Before reporting a country search as exhaustive, inspect `totalMatches`, `truncated`, and `nextOffset`. `ref_geo_search` supports `offset` + `nextOffset` paging (values of `limit` above `100` are clamped to `100` with a notice); page through remaining results with `nextOffset` or narrow the filters, because a partial list cannot establish absence.
- If country mode returns `no_match` for a known code, ask for the exact IANA ID. A country can lack a zone mapping even when the runtime recognizes the ID. Never infer a location or offset from missing metadata.

## Core chain

For a meeting described by location: resolve the country if needed, enumerate its zones when the city is unknown, resolve the actual city's zone, then convert the agreed local datetime with the resolved source and target IANA IDs. Ask for the city when the country leaves the zone unresolved. Report both local calendar dates, resolved zones, and UTC offsets so a date change is visible.

For a country shortlist feeding a scheduling task: check search completeness before resolving each selected country's full record. Keep its returned country code attached to its zones; do not pair countries and zones by result position.
