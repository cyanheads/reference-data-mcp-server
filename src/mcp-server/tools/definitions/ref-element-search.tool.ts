/**
 * @fileoverview Tool for filtering periodic table elements by category, group, period, or property ranges.
 * @module mcp-server/tools/definitions/ref-element-search
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { escapeMarkdownInline } from '@cyanheads/mcp-ts-core/utils';
import { elementSummarySchema } from '@/services/elements/element-schema.js';
import {
  type ElementFilters,
  getElementsService,
  ranges,
} from '@/services/elements/elements-service.js';
import { quoteCallerFilter } from '@/services/unicode/display-escape.js';

const RangeSchema = z.object({
  min: z.number().optional().describe('Inclusive lower bound.'),
  max: z.number().optional().describe('Inclusive upper bound.'),
});

const VALID_CATEGORIES_LIST =
  'alkali metal, alkaline earth metal, transition metal, post-transition metal, metalloid, reactive nonmetal, noble gas, lanthanide, actinide, metal, nonmetal, rare earth, rare earth metal, or halogen (group 17)';

const filtersSchema = z.object({
  category: z
    .string()
    .optional()
    .describe(
      `Category (singular, plural or word-start partial match): ${VALID_CATEGORIES_LIST}. Rare earths include Sc, Y and the lanthanides.`,
    ),
  group: z
    .number()
    .int()
    .min(1)
    .max(18)
    .optional()
    .describe(
      'Periodic table group (1–18). Lu and Lr are in group 3. Other lanthanides and actinides have no group.',
    ),
  period: z.number().int().min(1).max(7).optional().describe('Periodic table period (1–7).'),
  atomic_number_range: RangeSchema.optional().describe('Atomic number range.'),
  atomic_mass_range: RangeSchema.optional().describe('Atomic mass range in u.'),
  melting_point_k_range: RangeSchema.optional().describe('Melting point range in kelvin.'),
  boiling_point_k_range: RangeSchema.optional().describe('Boiling point range in kelvin.'),
  density_range: RangeSchema.optional().describe('Density range in g/cm³.'),
  electronegativity_range: RangeSchema.optional().describe('Pauling electronegativity range.'),
});

function describeFilters(filters: z.infer<typeof filtersSchema>): string {
  const parts: string[] = [];
  if (filters.category) parts.push(`category=${quoteCallerFilter(filters.category)}`);
  if (filters.group != null) parts.push(`group=${filters.group}`);
  if (filters.period != null) parts.push(`period=${filters.period}`);
  for (const [key, , label, unit] of ranges) {
    const { min, max } = filters[key] ?? {};
    if (min != null && max != null) parts.push(`${label}=${min}–${max}${unit}`);
    else if (min != null) parts.push(`${label}≥${min}${unit}`);
    else if (max != null) parts.push(`${label}≤${max}${unit}`);
  }
  return parts.join(', ');
}

export const refElementSearch = tool('ref_element_search', {
  title: 'Element Search',
  description:
    'Filter elements by category, group, period, atomic number, mass, melting or boiling point, density and Pauling electronegativity. Supply at least one filter. Ranges accept either or both inclusive bounds. Empty ranges are ignored. Unknown values are excluded only for filtered properties. Use ref_element_lookup for full records.',
  annotations: { readOnlyHint: true, openWorldHint: false },
  input: filtersSchema,
  output: z.object({
    results: z
      .array(elementSummarySchema.describe('Summary for a matching element.'))
      .describe('All matching elements in atomic number order.'),
  }),
  enrichment: {
    totalMatches: z.number().int().describe('Number of elements matching all filters.'),
    appliedFilters: filtersSchema.describe('Active filters applied to the search.'),
    notice: z
      .string()
      .optional()
      .describe('Missing property counts before numeric filtering and guidance for empty results.'),
  },

  enrichmentTrailer: {
    notice: {
      render: (notice) => (notice === undefined ? '' : `> ${escapeMarkdownInline(notice)}`),
    },
    totalMatches: { label: 'Total Matches' },
    appliedFilters: {
      render: (filters) => `**Applied Filters:** ${escapeMarkdownInline(describeFilters(filters))}`,
    },
  },

  errors: [
    {
      reason: 'no_filters',
      severity: 'notice',
      code: JsonRpcErrorCode.ValidationError,
      when: 'No filter was provided.',
      recovery: 'Provide category, group, period or a property range with min or max.',
    },
  ],

  handler(input, ctx) {
    const appliedFilters: ElementFilters = {};
    if (input.category?.trim()) appliedFilters.category = input.category;
    if (input.group != null) appliedFilters.group = input.group;
    if (input.period != null) appliedFilters.period = input.period;
    for (const [key] of ranges) {
      const bounds = input[key];
      if (bounds && (bounds.min != null || bounds.max != null)) appliedFilters[key] = bounds;
    }
    if (!Object.keys(appliedFilters).length)
      throw ctx.fail('no_filters', 'At least one filter is required.');

    const { results, missing } = getElementsService().search(appliedFilters, ctx);
    ctx.enrich({ totalMatches: results.length, appliedFilters });
    const notices: string[] = [];
    if (!results.length) {
      const hint = appliedFilters.category
        ? `Valid categories: ${VALID_CATEGORIES_LIST}.`
        : 'Try a broader category or wider range.';
      notices.push(`No elements matched filters: ${describeFilters(appliedFilters)}. ${hint}`);
    }
    if (missing.length)
      notices.push(
        `Missing values before range filtering (${missing.join(', ')}). Elements missing a filtered property are excluded.`,
      );
    if (notices.length) ctx.enrich.notice(notices.join(' '));
    return { results };
  },

  format: (result) => {
    const lines: string[] = [];
    for (const el of result.results) {
      const massStr =
        el.atomic_mass != null
          ? `${el.atomic_mass} u${el.atomic_mass_estimated ? ' (est.)' : ''}`
          : 'N/A';
      const melting = el.melting_point_k == null ? 'N/A' : `${el.melting_point_k} K`;
      const boiling = el.boiling_point_k == null ? 'N/A' : `${el.boiling_point_k} K`;
      const density = el.density_g_per_cm3 == null ? 'N/A' : `${el.density_g_per_cm3} g/cm³`;
      lines.push(
        `**${el.number}. ${el.symbol}** — ${el.name} | Mass: ${massStr} | ${el.category} | Melting: ${melting} | Boiling: ${boiling} | Density: ${density} | Electronegativity (Pauling): ${el.electronegativity_pauling ?? 'N/A'}`,
      );
    }
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
