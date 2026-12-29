---
name: reference-data-guide
description: Resolve country and timezone identities with ref_* tools before converting meeting times. Use for scheduling across locations, ambiguous timezone names, daylight-saving transitions, and checking country-search coverage.
license: Apache-2.0
metadata:
  author: "cyanheads"
  version: "1.4"
---

## Scope

Use this guide when a scheduling task starts with a country or city, when a clock change makes a local time uncertain, or when several destinations need the same instant. These tools resolve and convert times. They do not create calendar events.

## Identifiers

Carry the country `alpha2` returned by `ref_geo_search` or `ref_geo_lookup` into `ref_timezone_lookup` when enumerating that country's zones. Carry a returned `iana_id` into `ref_timezone_convert`. Country codes identify countries, not a single local timezone.

## Gates

- If the location is a country, resolve it to its two-letter code first. For Armenia, pass `{"query":"AM","by":"country"}` to `ref_timezone_lookup` and use `Asia/Yerevan`. The city of Armenia in Colombia uses `America/Bogota`. Ask which location the caller means if the context leaves both plausible.
- Look up the whole city name before converting. `ref_timezone_lookup` searches `@vvo/tzdb` plus a bundled GeoNames city fallback (population ≥ 100,000 and verified English exonyms), and returns every matching zone for shared city names such as `Springfield`, `Cambridge`, `Richmond`, `St Petersburg`, or `Kingston`. Passing an ambiguous city directly to `ref_timezone_convert` fails with `invalid_timezone`, country-labeled `(CC)` hints, and `candidate_details`. Use the intended country or city to select the zone, then pass that exact IANA ID to conversion; ask for the location when the available details leave several candidates.
- Evaluate timezone state at the event’s instant. `ref_timezone_lookup` parses `at` strictly as ISO 8601 and evaluates offset-free values as UTC (deterministic across deployments). Pass an explicit UTC offset when the event time is known in a non-UTC offset. This differs from conversion, where the offset-free datetime is local to the source zone.
- If the caller gives an abbreviation such as `PST`, use the suggested zones for the relevant year to ask which location they mean. Even a valid short IANA link may differ from a city’s historical rules. For recurring meetings, check `next_transition` in each location. Convert the next meeting again if a clock changes between meetings. A transition at the evaluation instant belongs to `previous_transition`.
- Check for repeated fall-back hours on conversion. During a fall-back transition, `ref_timezone_convert` defaults to `occurrence: "earlier"` across all zones and emits an enrichment `notice` naming both valid occurrences (their UTC offsets and UTC instants). If the caller intended the second occurrence, call `ref_timezone_convert` with `occurrence: "later"` directly rather than working around via UTC.
- If conversion rejects a spring-forward gap, obtain a real replacement time; do not silently shift the meeting into the next valid hour.
- Before reporting a country search as exhaustive, inspect `totalMatches`, `truncated`, and `nextOffset`. `ref_geo_search` supports `offset` + `nextOffset` paging (values of `limit` above `100` are clamped to `100` with a notice); page through remaining results with `nextOffset` or narrow the filters, because a partial list cannot establish absence.
- If country mode returns `no_match` for a known code, ask for the exact IANA ID. A country can lack a zone mapping even when the server recognizes the ID. Never infer a location or offset from missing metadata.

## Core chain

Resolve the source and destination cities first. If a country has several zones and the city is unknown, ask which location to use. Convert the agreed local time with the exact source and primary target IDs. For additional locations pass `more_to_tz` in the same call. Match successes by their `query` and failures by their zero-based `index` in `unresolved`. Correct or split those entries and retry. An invalid primary destination fails the whole call.

For a country shortlist, use `ref_geo_search` with `detail: "full"` to get the zone IDs on each row. Check completeness before using that list. Keep each country code attached to its zones and report local dates, zone IDs and UTC offsets so date changes are visible.
