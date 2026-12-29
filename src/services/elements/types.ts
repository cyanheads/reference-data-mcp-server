/**
 * @fileoverview Elements service domain types.
 * @module services/elements/types
 */

import type { z } from '@cyanheads/mcp-ts-core';
import type { elementOutput, elementSummarySchema } from './element-schema.js';

/** Bundled row before dataset attribution. */
export type ElementRecord = Omit<z.infer<typeof elementOutput>, 'dataset_version'>;

/** Subset returned by a property search. */
export type ElementSummary = z.infer<typeof elementSummarySchema>;
