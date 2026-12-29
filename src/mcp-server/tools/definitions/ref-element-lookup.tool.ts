/**
 * @fileoverview Tool for looking up a periodic table element by name, symbol, or atomic number.
 * @module mcp-server/tools/definitions/ref-element-lookup
 */

import { tool, z } from '@cyanheads/mcp-ts-core';
import { JsonRpcErrorCode } from '@cyanheads/mcp-ts-core/errors';
import { elementOutput } from '@/services/elements/element-schema.js';
import { DATASET_VERSION, getElementsService } from '@/services/elements/elements-service.js';
import { escapeCallerText } from '@/services/unicode/display-escape.js';

export const refElementLookup = tool('ref_element_lookup', {
  title: 'Element Lookup',
  description:
    'Look up a periodic table element by name, chemical symbol or atomic number. Includes atomic mass, electron configuration, group, period, block, category, oxidation states, ionization energy, electron affinity, van der Waals radius, Pauling electronegativity, density, melting and boiling points, phase and discovery data. Unknown properties are null.',
  annotations: { readOnlyHint: true, openWorldHint: false },

  input: z.object({
    query: z
      .string()
      .describe(
        'Element name (e.g., "tungsten") or chemical symbol (e.g., "W"), ignoring surrounding whitespace. For an atomic number, use only ASCII digits (e.g., "74").',
      ),
    by: z
      .enum(['auto', 'name', 'symbol', 'number'])
      .default('auto')
      .describe('Lookup mode: auto tries atomic number, then symbol, then name.'),
  }),

  output: elementOutput,

  errors: [
    {
      reason: 'no_match',
      severity: 'notice',
      code: JsonRpcErrorCode.NotFound,
      when: 'No element matched the query.',
      recovery:
        'Use ref_element_search to browse by category, or check the IUPAC name or symbol spelling.',
    },
  ],

  handler(input, ctx) {
    if (!input.query.trim()) {
      throw ctx.fail('no_match', 'Empty query. Provide an element name, symbol, or atomic number.');
    }
    const el = getElementsService().lookup(input.query, input.by, ctx);
    if (!el) {
      throw ctx.fail(
        'no_match',
        `No element matched "${escapeCallerText(input.query)}". Use ref_element_search to browse by category, or check the IUPAC name or symbol spelling.`,
      );
    }
    return { ...structuredClone(el), dataset_version: DATASET_VERSION };
  },

  format: (result) => {
    const lines = [
      `# ${result.symbol} — ${result.name} (Z=${result.number})`,
      `**Category:** ${result.category} | **Period:** ${result.period} | **Group:** ${result.group ?? 'N/A'} | **Block:** ${result.block}`,
      `**Atomic mass:** ${result.atomic_mass != null ? `${result.atomic_mass} u${result.atomic_mass_estimated ? ' (estimated)' : ''}` : 'N/A'}`,
      `**Electron configuration:** ${result.electron_configuration}`,
      `**Oxidation states:** ${result.oxidation_states?.join(', ') ?? 'N/A'}`,
      `**Ionization energy:** ${result.ionization_energy_ev == null ? 'N/A' : `${result.ionization_energy_ev} eV`}`,
      `**van der Waals radius:** ${result.atomic_radius_pm == null ? 'N/A' : `${result.atomic_radius_pm} pm`}`,
      `**Electron affinity:** ${result.electron_affinity_ev == null ? 'N/A' : `${result.electron_affinity_ev} eV`}`,
      `**Phase at STP:** ${result.phase_at_stp}`,
      `**Radioactive:** ${result.radioactive ? 'Yes' : 'No'} | **Natural:** ${result.natural ? 'Yes' : 'No'}`,
      '',
      `**Electronegativity (Pauling):** ${result.electronegativity_pauling ?? 'N/A'}`,
      `**Density:** ${result.density_g_per_cm3 != null ? `${result.density_g_per_cm3} g/cm³` : 'N/A'}`,
      `**Melting point:** ${result.melting_point_k != null ? `${result.melting_point_k} K` : 'N/A'}`,
      `**Boiling point:** ${result.boiling_point_k != null ? `${result.boiling_point_k} K` : 'N/A'}`,
      `**Appearance:** ${result.appearance ?? 'N/A'}`,
      '',
      result.discovery_year == null && result.discovery_scientists === 'Ancient'
        ? '**Discovered:** Known since antiquity'
        : `**Discovered:** ${result.discovery_year ?? 'unknown year'} by ${result.discovery_scientists ?? 'unknown'}`,
      `**Dataset:** ${result.dataset_version}`,
    ];
    return [{ type: 'text', text: lines.join('\n') }];
  },
});
