/**
 * @fileoverview Timezone service domain types.
 * @module services/timezone/types
 */

/** The same boundary instant expressed with its outgoing and incoming offsets. */
export interface TimezoneTransition {
  at: string;
  dst_after: boolean;
  local_after: string;
  local_before: string;
  offset_after: string;
  offset_before: string;
}

export interface TimezoneRecord {
  countries: string[];
  current_offset_hours: number;
  dst_abbreviation: string | null;
  dst_active: boolean;
  iana_id: string;
  major_cities: string[];
  next_transition: TimezoneTransition | null;
  previous_transition: TimezoneTransition | null;
  standard_abbreviation: string | null;
  standard_offset_hours: number;
}

export interface ConversionResult {
  source: {
    datetime: string;
    tz: string;
    offset: string;
  };
  target: {
    datetime: string;
    tz: string;
    offset: string;
  };
  utc_equivalent: string;
}

export type AmbiguousOccurrence = 'earlier' | 'later';

export interface RepeatedOccurrenceDetails {
  earlier: {
    offset: string;
    utc_equivalent: string;
  };
  later: {
    offset: string;
    utc_equivalent: string;
  };
  selected: AmbiguousOccurrence;
}

export interface ConversionOutcome {
  repeated?: RepeatedOccurrenceDetails;
  result: ConversionResult;
  utcMs: number;
}

export interface TimezoneCandidate {
  countries: string[];
  iana_id: string;
}

/**
 * A reason a format-valid local datetime cannot be converted from its source zone, paired
 * with an actionable recovery hint. Returned by TimezoneService.validateConvertibleDatetime;
 * the tool handler raises it as the `invalid_datetime` error.
 */
export interface DatetimeIssue {
  hint: string;
  message: string;
}
