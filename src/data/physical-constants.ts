/**
 * @fileoverview Editorial names, aliases and symbols for NIST CODATA quantities.
 * @module data/physical-constants
 */

import { quantities } from './codata-2022.js';

interface Metadata {
  aliases: string[];
  description: string;
  name: string;
  quantity?: string;
  symbol: string;
  uncertainty_relative?: string;
  unit?: string;
}

/** In lookup priority order. A quantity override binds a display name to its NIST spelling. */
const curated: Metadata[] = [
  {
    name: 'speed of light in vacuum',
    symbol: 'c',
    aliases: ['c', 'c_0', 'speed of light', 'light speed'],
    uncertainty_relative: 'exact (defined)',
    description:
      'The speed of light in vacuum, a fundamental constant defining the SI unit of length.',
  },
  {
    name: 'Planck constant',
    unit: 'J s',
    symbol: 'h',
    aliases: ['h', 'Planck', 'Planck constant', "Planck's constant"],
    uncertainty_relative: 'exact (defined)',
    description:
      'The Planck constant relates the energy of a photon to its frequency. Defined exactly in the 2019 SI revision.',
  },
  {
    name: 'reduced Planck constant',
    symbol: 'ℏ',
    aliases: ['hbar', 'h-bar', 'ℏ', 'reduced Planck constant', 'Dirac constant'],
    uncertainty_relative: 'exact (defined)',
    description:
      'The reduced Planck constant, ℏ = h / (2π). Used extensively in quantum mechanics.',
  },
  {
    name: 'elementary charge',
    symbol: 'e',
    aliases: ['e', 'elementary charge', 'electron charge', 'proton charge'],
    uncertainty_relative: 'exact (defined)',
    description:
      'The elementary electric charge, the magnitude of the charge of a single proton. Defined exactly in the 2019 SI revision.',
  },
  {
    name: 'Avogadro constant',
    symbol: 'N_A',
    aliases: ['N_A', 'Avogadro', 'Avogadro constant', "Avogadro's number", 'Avogadro number'],
    uncertainty_relative: 'exact (defined)',
    description:
      'The number of constituent particles in one mole of a substance. Defined exactly in the 2019 SI revision.',
  },
  {
    name: 'Boltzmann constant',
    symbol: 'k_B',
    aliases: ['k_B', 'k', 'Boltzmann', 'Boltzmann constant', "Boltzmann's constant"],
    uncertainty_relative: 'exact (defined)',
    description:
      'The Boltzmann constant relates the average kinetic energy of particles to temperature. Defined exactly in the 2019 SI revision.',
  },
  {
    name: 'gravitational constant',
    quantity: 'Newtonian constant of gravitation',
    symbol: 'G',
    aliases: [
      'gravitational constant',
      "Newton's gravitational constant",
      'universal gravitational constant',
    ],
    description: "Newton's gravitational constant, appearing in the law of universal gravitation.",
  },
  {
    name: 'electron mass',
    symbol: 'm_e',
    aliases: ['m_e', 'me', 'electron mass'],
    description: 'The rest mass of the electron.',
  },
  {
    name: 'proton mass',
    symbol: 'm_p',
    aliases: ['m_p', 'mp', 'proton mass'],
    description: 'The rest mass of the proton.',
  },
  {
    name: 'neutron mass',
    symbol: 'm_n',
    aliases: ['m_n', 'mn', 'neutron mass'],
    description: 'The rest mass of the neutron.',
  },
  {
    name: 'vacuum electric permittivity',
    symbol: 'ε₀',
    aliases: [
      'epsilon_0',
      'ε₀',
      'epsilon0',
      'permittivity of free space',
      'vacuum permittivity',
      'electric constant',
    ],
    description:
      'The vacuum electric permittivity (electric constant), relating electric field to electric displacement.',
  },
  {
    name: 'vacuum magnetic permeability',
    quantity: 'vacuum mag. permeability',
    symbol: 'μ₀',
    aliases: [
      'mu_0',
      'μ₀',
      'mu0',
      'permeability of free space',
      'vacuum permeability',
      'magnetic constant',
    ],
    description:
      'The vacuum magnetic permeability (magnetic constant), relating magnetic flux density to magnetic field intensity.',
  },
  {
    name: 'fine-structure constant',
    // Individual NIST entries give relative uncertainties before absolute errors are rounded.
    uncertainty_relative: '1.6 × 10⁻¹⁰',
    symbol: 'α',
    aliases: [
      'alpha',
      'α',
      'fine structure constant',
      'fine-structure constant',
      'Sommerfeld constant',
    ],
    description:
      'The fine-structure constant characterizes the strength of the electromagnetic interaction. Approximately 1/137.',
  },
  {
    name: 'Rydberg constant',
    symbol: 'R∞',
    aliases: ['R_inf', 'R∞', 'Rydberg constant', 'Rydberg'],
    description:
      'The Rydberg constant, related to the energy levels of the hydrogen atom and atomic spectra.',
  },
  {
    name: 'Faraday constant',
    symbol: 'F',
    aliases: ['F', 'Faraday', 'Faraday constant'],
    uncertainty_relative: 'exact (derived: N_A × e)',
    description:
      'The Faraday constant is the magnitude of electric charge per mole of electrons. Exactly N_A × e.',
  },
  {
    name: 'molar gas constant',
    symbol: 'R',
    aliases: [
      'R',
      'gas constant',
      'molar gas constant',
      'universal gas constant',
      'ideal gas constant',
    ],
    uncertainty_relative: 'exact (derived: N_A × k_B)',
    description:
      'The molar gas constant (ideal gas constant), relating energy to temperature and amount of substance. Exactly N_A × k_B.',
  },
  {
    name: 'Stefan-Boltzmann constant',
    symbol: 'σ',
    aliases: ['sigma', 'σ', 'Stefan-Boltzmann constant', 'Stefan Boltzmann constant'],
    uncertainty_relative: 'exact (derived)',
    description:
      'The Stefan-Boltzmann constant governs the total radiant heat energy emitted by a black body.',
  },
  {
    name: 'Wien displacement law constant',
    quantity: 'Wien wavelength displacement law constant',
    symbol: 'b',
    aliases: ['b', 'Wien constant', 'Wien displacement constant'],
    uncertainty_relative: 'exact (derived)',
    description:
      'The Wien displacement law constant relates the peak wavelength of blackbody radiation to the temperature.',
  },
  {
    name: 'atomic mass constant',
    symbol: 'm_u',
    aliases: ['m_u', 'u', 'amu', 'dalton', 'atomic mass unit'],
    description:
      'The unified atomic mass unit (dalton), defined as 1/12 of the mass of a carbon-12 atom.',
  },
  {
    name: 'Bohr radius',
    uncertainty_relative: '1.6 × 10⁻¹⁰',
    symbol: 'a₀',
    aliases: ['a_0', 'a₀', 'Bohr radius'],
    description:
      'The Bohr radius is the most probable distance between the proton and the electron in a hydrogen atom in its ground state.',
  },
  {
    name: 'Bohr magneton',
    symbol: 'μ_B',
    aliases: ['mu_B', 'μ_B', 'Bohr magneton'],
    description:
      'The Bohr magneton is the natural unit for expressing the magnetic moment of an electron due to its orbital or spin angular momentum.',
  },
  {
    name: 'nuclear magneton',
    uncertainty_relative: '3.1 × 10⁻¹⁰',
    symbol: 'μ_N',
    aliases: ['mu_N', 'μ_N', 'nuclear magneton'],
    description:
      'The nuclear magneton is the natural unit for expressing nuclear magnetic moments.',
  },
  {
    name: 'electron volt',
    symbol: 'eV',
    aliases: ['eV', 'electron volt', 'electronvolt'],
    uncertainty_relative: 'exact (derived: e × 1 V)',
    description:
      'The electron volt, the kinetic energy gained by an electron accelerating through 1 volt of potential difference. Equal to e (elementary charge) joules.',
  },
  {
    name: 'molar volume of ideal gas (STP)',
    quantity: 'molar volume of ideal gas (273.15 K, 101.325 kPa)',
    symbol: 'V_m',
    aliases: ['V_m', 'molar volume', 'molar volume of ideal gas'],
    uncertainty_relative: 'exact (at 273.15 K, 101.325 kPa / 1 atm)',
    description:
      'The molar volume of an ideal gas at standard temperature and pressure (0 °C, 101.325 kPa / 1 atm), from the ideal gas law.',
  },
  {
    name: 'standard acceleration of gravity',
    symbol: 'g_n',
    aliases: [
      'g',
      'g_n',
      'standard gravity',
      'acceleration of gravity',
      'gravitational acceleration',
    ],
    uncertainty_relative: 'exact (defined)',
    description: 'The standard acceleration of gravity at sea level, defined by ISO 80000-3.',
  },
  {
    name: 'standard atmosphere',
    symbol: 'atm',
    aliases: ['atm', 'standard atmosphere', 'atmosphere'],
    uncertainty_relative: 'exact (defined)',
    description: 'The standard atmosphere (atm), a unit of pressure. Defined as exactly 101325 Pa.',
  },
  {
    name: 'proton-electron mass ratio',
    symbol: 'm_p/m_e',
    aliases: ['proton-electron mass ratio', 'mp/me'],
    description: 'The ratio of the proton mass to the electron mass.',
  },
  {
    name: 'Compton wavelength',
    symbol: 'λ_C',
    aliases: ['lambda_C', 'λ_C', 'Compton wavelength'],
    description:
      'The Compton wavelength of the electron, the wavelength of a photon whose energy equals the rest-mass energy of the electron.',
  },
  {
    name: 'classical electron radius',
    uncertainty_relative: '4.7 × 10⁻¹⁰',
    symbol: 'r_e',
    aliases: [
      'r_e',
      're',
      'classical electron radius',
      'Lorentz radius',
      'Thomson scattering length',
    ],
    description:
      'The classical electron radius (Lorentz radius), the length scale at which the electrostatic potential energy of the electron equals its rest-mass energy.',
  },
  {
    name: 'von Klitzing constant',
    unit: 'Ω',
    symbol: 'R_K',
    aliases: ['R_K', 'von Klitzing constant', 'quantum of resistance'],
    uncertainty_relative: 'exact (derived: h/e²)',
    description:
      'The von Klitzing constant, the quantum of electrical resistance. Equal to h/e². Defines the quantum Hall resistance.',
  },
  {
    name: 'Josephson constant',
    symbol: 'K_J',
    aliases: ['K_J', 'Josephson constant'],
    uncertainty_relative: 'exact (derived: 2e/h)',
    description: 'The Josephson constant, appearing in the AC Josephson effect. Equal to 2e/h.',
  },
  {
    name: 'magnetic flux quantum',
    quantity: 'mag. flux quantum',
    symbol: 'Φ₀',
    aliases: ['Phi_0', 'Φ₀', 'magnetic flux quantum', 'flux quantum', 'mag. flux quantum'],
    uncertainty_relative: 'exact (derived: h/(2e))',
    description:
      'The magnetic flux quantum, the quantized unit of magnetic flux in a superconductor. Equal to h/(2e).',
  },
];

/** Each row has a unique local key, even when two quantities have identical values. */
export interface PhysicalConstant {
  aliases: string[];
  codata_id: string;
  description: string | null;
  exact: boolean;
  name: string;
  symbol: string | null;
  uncertainty: number | null;
  uncertainty_relative: string;
  unit: string;
  value: number;
  value_truncated: boolean;
}

const byName = new Map(quantities.map((row) => [row.name, row]));
const metadata = new Map(curated.map((item) => [item.quantity ?? item.name, item]));

/** NIST's value pages spell out what allascii.txt shortens: "gyromag. ratio", "mag. mom.". */
function unabbreviated(quantity: string): string {
  return quantity.replaceAll('mag.', 'magnetic').replaceAll('mom.', 'moment');
}

/** Keep curated candidates first, followed by the remaining quantities in NIST order. */
export const constants: PhysicalConstant[] = [
  ...new Set([...metadata.keys(), ...byName.keys()]),
].map((quantity) => {
  const row = byName.get(quantity);
  if (!row) throw new Error(`Missing CODATA quantity: ${quantity}`);
  const item = metadata.get(quantity);
  const name = item?.name ?? quantity;
  // Two established slugs use the unabbreviated display name.
  const slugName = quantity.includes('mag.') && item ? name : quantity;
  return {
    ...row,
    unit: item?.unit ?? row.unit,
    name,
    aliases: [
      ...(item?.aliases ?? []),
      ...(name === quantity ? [] : [quantity]),
      ...(/mag\.|mom\./.test(quantity) ? [unabbreviated(quantity)] : []),
      // An inverse hertz is a second.
      ...(quantity === 'Planck constant in eV/Hz' ? ['Planck constant in eV s'] : []),
    ],
    symbol: item?.symbol ?? null,
    description: item?.description ?? null,
    codata_id: slugName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/-$/, ''),
    exact: row.uncertainty === null,
    uncertainty_relative: item?.uncertainty_relative ?? row.uncertainty_relative,
  };
});
