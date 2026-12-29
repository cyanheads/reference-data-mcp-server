/**
 * @fileoverview Resource for fetching a full element record by atomic number.
 * @module mcp-server/resources/definitions/ref-elements
 */

import { resource, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { elementOutput } from '@/services/elements/element-schema.js';
import { DATASET_VERSION, getElementsService } from '@/services/elements/elements-service.js';
import { escapeCallerText } from '@/services/unicode/display-escape.js';

export const refElementsResource = resource('ref://elements/{number}', {
  name: 'ref-element',
  description:
    'Read a full element record by atomic number (ref://elements/6 for Carbon). Includes atomic mass, electron configuration, group, period, block, category, oxidation states, ionization energy, electron affinity, van der Waals radius, Pauling electronegativity, density, melting and boiling points, phase and discovery data. Unknown properties are null.',
  mimeType: 'application/json',
  cacheHint: { ttlMs: 86_400_000, cacheScope: 'public' },

  params: z.object({
    number: z
      .string()
      .describe(
        'Atomic number as a string of ASCII digits (1–118, e.g., "6" for Carbon, "79" for Gold).',
      ),
  }),

  output: elementOutput,

  errors: [
    {
      reason: 'invalid_atomic_number',
      code: JsonRpcErrorCode.NotFound,
      when: 'The requested value is not an atomic number from 1 to 118.',
      recovery:
        'Use an atomic number from 1 to 118, or find the element by name or symbol with ref_element_lookup.',
      severity: 'notice',
    },
  ],

  handler(params, ctx) {
    const el = getElementsService().getByNumber(params.number);
    if (!el) {
      throw ctx.fail(
        'invalid_atomic_number',
        `Atomic number "${escapeCallerText(params.number)}" is not valid. Use an integer from 1 to 118.`,
        { number: params.number },
      );
    }
    return { ...structuredClone(el), dataset_version: DATASET_VERSION };
  },
});
