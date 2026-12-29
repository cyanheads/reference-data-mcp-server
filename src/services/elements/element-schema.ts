/**
 * @fileoverview Shared element fields for search, lookup and resource reads.
 * @module services/elements/element-schema
 */
import { z } from '@cyanheads/mcp-ts-core';

/** Properties available on every search result. */
export const elementSummarySchema = z.object({
  number: z.number().int().describe('Atomic number.'),
  symbol: z.string().describe('Chemical symbol.'),
  name: z.string().describe('English element name.'),
  atomic_mass: z
    .number()
    .nullable()
    .describe(
      'Atomic mass in u from CIAAW 2024 (abridged for intervals) or PubChem where no standard weight exists.',
    ),
  atomic_mass_estimated: z
    .boolean()
    .describe('True for a PubChem estimate without a CIAAW standard atomic weight.'),
  category: z.string().describe('Stored category, such as transition metal or noble gas.'),
  melting_point_k: z
    .number()
    .nullable()
    .describe(
      'Melting point in kelvin, or null if unknown. Helium melts at 0.95 K under elevated pressure.',
    ),
  boiling_point_k: z
    .number()
    .nullable()
    .describe('Boiling point in kelvin at standard pressure, or null if unknown.'),
  density_g_per_cm3: z
    .number()
    .nullable()
    .describe('Density in grams per cubic centimeter at STP, or null if unknown.'),
  electronegativity_pauling: z
    .number()
    .nullable()
    .describe('Pauling electronegativity, or null if unknown.'),
});

/** Full record with dataset attribution for the lookup tool and element resource. */
export const elementOutput = elementSummarySchema.extend({
  oxidation_states: z
    .array(z.string().describe('State as written by PubChem, including any sign.'))
    .nullable()
    .describe(
      'Oxidation states in PubChem order, or null if absent. Order does not imply prevalence.',
    ),
  ionization_energy_ev: z
    .number()
    .nullable()
    .describe('First ionization energy in electronvolts, or null if unknown.'),
  atomic_radius_pm: z
    .number()
    .nullable()
    .describe('van der Waals radius in picometers, or null if unknown.'),
  electron_affinity_ev: z
    .number()
    .nullable()
    .describe('Electron affinity in electronvolts, or null if unknown.'),
  electron_configuration: z
    .string()
    .describe('Electron configuration using noble gas shorthand. Predictions are labeled.'),
  group: z
    .number()
    .int()
    .nullable()
    .describe('Periodic table group (1–18). Null for lanthanides and actinides except Lu and Lr.'),
  period: z.number().int().describe('Periodic table period (1–7).'),
  block: z.string().describe('Electron block (s, p, d or f).'),
  discovery_year: z
    .number()
    .int()
    .nullable()
    .describe('Year of discovery, or null for elements known since antiquity.'),
  discovery_scientists: z
    .string()
    .nullable()
    .describe('Discovery credits, Ancient for elements known since antiquity, or null if unknown.'),
  appearance: z.string().nullable().describe('Physical appearance, or null if unknown.'),
  phase_at_stp: z
    .string()
    .describe('Phase at standard temperature and pressure, with predicted phases labeled.'),
  radioactive: z.boolean().describe('True if all isotopes are radioactive.'),
  natural: z.boolean().describe('True if the element occurs naturally on Earth.'),
  dataset_version: z.string().describe('CIAAW edition and PubChem snapshot date.'),
});
