/**
 * @fileoverview Shared lookup and resource schema for IANA clock state.
 * @module services/timezone/timezone-schema
 */
import { z } from '@cyanheads/mcp-ts-core';

const transition = z.object({
  at: z.string().describe('UTC instant of the offset change.'),
  local_before: z.string().describe('Boundary expressed with the outgoing offset.'),
  local_after: z.string().describe('Boundary expressed with the incoming offset.'),
  offset_before: z.string().describe('UTC offset before the change.'),
  offset_after: z.string().describe('UTC offset after the change.'),
  dst_after: z.boolean().describe('Whether daylight saving applies after the change.'),
});

/** Null means no change in that direction in the bundled rules. */
export const transitionFields = {
  previous_transition: transition
    .nullable()
    .describe('Latest offset change at or before the evaluation instant, or null.'),
  next_transition: transition
    .nullable()
    .describe('First offset change strictly after the evaluation instant, or null.'),
};
