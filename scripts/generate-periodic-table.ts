#!/usr/bin/env bun
/**
 * @fileoverview Generates `src/data/periodic-table.ts` from PubChem's Periodic Table JSON
 * combined with committed editorial metadata (periodic structure, 9-category taxonomy,
 * natural/radioactive flags, appearance, and paired discovery credits). Exits non-zero
 * if the emitted module does not match the parsed source verbatim.
 *
 * The PubChem JSON is cached in `.cache/pubchem-periodic-table.json` and downloaded only
 * when missing there.
 *
 * @example
 * // bun run generate:elements
 *
 * @module scripts/generate-periodic-table
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import process from 'node:process';

const DATASET_VERSION = 'PubChem Periodic Table (2026)';
const PUBCHEM_URL = 'https://pubchem.ncbi.nlm.nih.gov/rest/pug/periodictable/JSON';
const DOWNLOAD_TIMEOUT_MS = 60_000;
const LINE_WIDTH = 100;
const ELEMENT_COUNT = 118;

const ROOT_DIR = join(import.meta.dirname, '..');
const CACHE_FILE = join(ROOT_DIR, '.cache', 'pubchem-periodic-table.json');
const OUTPUT_FILE = join(ROOT_DIR, 'src', 'data', 'periodic-table.ts');

type Block = 's' | 'p' | 'd' | 'f';
type ElementCategory =
  | 'alkali metal'
  | 'alkaline earth metal'
  | 'transition metal'
  | 'post-transition metal'
  | 'metalloid'
  | 'reactive nonmetal'
  | 'noble gas'
  | 'lanthanide'
  | 'actinide';

type EditorialTuple = readonly [
  group: number | null,
  period: number,
  block: Block,
  category: ElementCategory,
  atomic_mass_estimated: boolean,
  radioactive: boolean,
  natural: boolean,
  appearance: string | null,
  discovery_year: number | null,
  discovery_scientists: string | null,
];

interface GeneratedElement {
  appearance: string | null;
  atomic_mass: number | null;
  atomic_mass_estimated: boolean;
  block: string;
  boiling_point_k: number | null;
  category: string;
  density_g_per_cm3: number | null;
  discovery_scientists: string | null;
  discovery_year: number | null;
  electron_configuration: string;
  electronegativity_pauling: number | null;
  group: number | null;
  melting_point_k: number | null;
  name: string;
  natural: boolean;
  number: number;
  period: number;
  phase_at_stp: string;
  radioactive: boolean;
  symbol: string;
}

interface PubChemTableResponse {
  Table?: {
    Columns?: { Column?: unknown };
    Row?: unknown;
  };
}

/**
 * Editorial metadata absent from or incompatible with PubChem's periodic table JSON:
 * `[group, period, block, category, atomic_mass_estimated, radioactive, natural, appearance,
 * discovery_year, discovery_scientists]`.
 *
 * Categories keep the 9-category taxonomy used by `ref_element_search`; discovery year and
 * scientists stay paired so antiquity credits remain consistent.
 */
const EDITORIAL_METADATA: Record<number, EditorialTuple> = {
  1: [1, 1, 's', 'reactive nonmetal', false, false, true, 'colorless gas', 1766, 'Henry Cavendish'],
  2: [
    18,
    1,
    's',
    'noble gas',
    false,
    false,
    true,
    'colorless gas',
    1868,
    'Pierre Janssen, Norman Lockyer',
  ],
  3: [
    1,
    2,
    's',
    'alkali metal',
    false,
    false,
    true,
    'silvery-white metal',
    1817,
    'Johan August Arfwedson',
  ],
  4: [
    2,
    2,
    's',
    'alkaline earth metal',
    false,
    false,
    true,
    'silvery-white metal',
    1798,
    'Louis-Nicolas Vauquelin',
  ],
  5: [
    13,
    2,
    'p',
    'metalloid',
    false,
    false,
    true,
    'black-brown solid',
    1808,
    'Joseph Louis Gay-Lussac, Louis Jacques Thénard',
  ],
  6: [
    14,
    2,
    'p',
    'reactive nonmetal',
    false,
    false,
    true,
    'black solid (graphite) or transparent crystal (diamond)',
    null,
    'Ancient',
  ],
  7: [
    15,
    2,
    'p',
    'reactive nonmetal',
    false,
    false,
    true,
    'colorless gas',
    1772,
    'Daniel Rutherford',
  ],
  8: [
    16,
    2,
    'p',
    'reactive nonmetal',
    false,
    false,
    true,
    'colorless gas',
    1774,
    'Carl Wilhelm Scheele, Joseph Priestley',
  ],
  9: [
    17,
    2,
    'p',
    'reactive nonmetal',
    false,
    false,
    true,
    'pale yellow gas',
    1886,
    'Henri Moissan',
  ],
  10: [
    18,
    2,
    'p',
    'noble gas',
    false,
    false,
    true,
    'colorless gas',
    1898,
    'William Ramsay, Morris Travers',
  ],
  11: [1, 3, 's', 'alkali metal', false, false, true, 'silvery-white metal', 1807, 'Humphry Davy'],
  12: [
    2,
    3,
    's',
    'alkaline earth metal',
    false,
    false,
    true,
    'shiny gray solid',
    1755,
    'Joseph Black',
  ],
  13: [
    13,
    3,
    'p',
    'post-transition metal',
    false,
    false,
    true,
    'silvery gray metallic',
    1825,
    'Hans Christian Ørsted',
  ],
  14: [
    14,
    3,
    'p',
    'metalloid',
    false,
    false,
    true,
    'crystalline, reflective with bluish-tinge',
    1824,
    'Jöns Jacob Berzelius',
  ],
  15: [
    15,
    3,
    'p',
    'reactive nonmetal',
    false,
    false,
    true,
    'waxy white/yellow; red; violet/purple; black',
    1669,
    'Hennig Brand',
  ],
  16: [16, 3, 'p', 'reactive nonmetal', false, false, true, 'pale yellow solid', null, 'Ancient'],
  17: [
    17,
    3,
    'p',
    'reactive nonmetal',
    false,
    false,
    true,
    'pale yellow-green gas',
    1774,
    'Carl Wilhelm Scheele',
  ],
  18: [
    18,
    3,
    'p',
    'noble gas',
    false,
    false,
    true,
    'colorless gas',
    1894,
    'Lord Rayleigh, William Ramsay',
  ],
  19: [1, 4, 's', 'alkali metal', false, false, true, 'silvery gray', 1807, 'Humphry Davy'],
  20: [
    2,
    4,
    's',
    'alkaline earth metal',
    false,
    false,
    true,
    'dull gray, silver',
    1808,
    'Humphry Davy',
  ],
  21: [
    3,
    4,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery white',
    1879,
    'Lars Fredrik Nilson',
  ],
  22: [
    4,
    4,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery metallic',
    1791,
    'William Gregor',
  ],
  23: [
    5,
    4,
    'd',
    'transition metal',
    false,
    false,
    true,
    'blue-silver-grey metal',
    1801,
    'Andrés Manuel del Río',
  ],
  24: [
    6,
    4,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery metallic',
    1797,
    'Louis Nicolas Vauquelin',
  ],
  25: [
    7,
    4,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery metallic',
    1774,
    'Carl Wilhelm Scheele',
  ],
  26: [
    8,
    4,
    'd',
    'transition metal',
    false,
    false,
    true,
    'lustrous metallic with a grayish tinge',
    null,
    'Ancient',
  ],
  27: [
    9,
    4,
    'd',
    'transition metal',
    false,
    false,
    true,
    'hard lustrous blue-gray metal',
    1735,
    'Georg Brandt',
  ],
  28: [
    10,
    4,
    'd',
    'transition metal',
    false,
    false,
    true,
    'lustrous, metallic, silvery-white',
    1751,
    'Axel Fredrik Cronstedt',
  ],
  29: [
    11,
    4,
    'd',
    'transition metal',
    false,
    false,
    true,
    'red-orange metallic luster',
    null,
    'Ancient',
  ],
  30: [
    12,
    4,
    'd',
    'post-transition metal',
    false,
    false,
    true,
    'silvery-gray metal',
    null,
    'Ancient',
  ],
  31: [
    13,
    4,
    'p',
    'post-transition metal',
    false,
    false,
    true,
    'silver-white',
    1875,
    'Lecoq de Boisbaudran',
  ],
  32: [14, 4, 'p', 'metalloid', false, false, true, 'grayish-white', 1886, 'Clemens Winkler'],
  33: [
    15,
    4,
    'p',
    'metalloid',
    false,
    false,
    true,
    'metallic gray',
    null,
    'Ancient/Albertus Magnus 1250',
  ],
  34: [
    16,
    4,
    'p',
    'reactive nonmetal',
    false,
    false,
    true,
    'black, red, and gray (not shown) allotropes',
    1817,
    'Jöns Jacob Berzelius',
  ],
  35: [
    17,
    4,
    'p',
    'reactive nonmetal',
    false,
    false,
    true,
    'fuming red-brown liquid',
    1826,
    'Antoine Jérôme Balard',
  ],
  36: [
    18,
    4,
    'p',
    'noble gas',
    false,
    false,
    true,
    'colorless gas',
    1898,
    'William Ramsay, Morris Travers',
  ],
  37: [
    1,
    5,
    's',
    'alkali metal',
    false,
    false,
    true,
    'grey white',
    1861,
    'Robert Bunsen, Gustav Kirchhoff',
  ],
  38: [
    2,
    5,
    's',
    'alkaline earth metal',
    false,
    false,
    true,
    'silvery white metallic',
    1790,
    'Adair Crawford',
  ],
  39: [3, 5, 'd', 'transition metal', false, false, true, 'silvery-white', 1794, 'Johan Gadolin'],
  40: [
    4,
    5,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery white',
    1789,
    'Martin Heinrich Klaproth',
  ],
  41: [
    5,
    5,
    'd',
    'transition metal',
    false,
    false,
    true,
    'gray metallic',
    1801,
    'Charles Hatchett',
  ],
  42: [
    6,
    5,
    'd',
    'transition metal',
    false,
    false,
    true,
    'gray metallic',
    1781,
    'Carl Wilhelm Scheele',
  ],
  43: [
    7,
    5,
    'd',
    'transition metal',
    true,
    true,
    false,
    'shiny gray metal',
    1937,
    'Carlo Perrier, Emilio Segrè',
  ],
  44: [
    8,
    5,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery white metallic',
    1844,
    'Karl Ernst Claus',
  ],
  45: [
    9,
    5,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery white metallic',
    1803,
    'William Hyde Wollaston',
  ],
  46: [
    10,
    5,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery white',
    1803,
    'William Hyde Wollaston',
  ],
  47: [11, 5, 'd', 'transition metal', false, false, true, 'lustrous white metal', null, 'Ancient'],
  48: [
    12,
    5,
    'd',
    'post-transition metal',
    false,
    false,
    true,
    'silvery bluish-gray metallic',
    1817,
    'Karl Samuel Leberecht Hermann',
  ],
  49: [
    13,
    5,
    'p',
    'post-transition metal',
    false,
    false,
    true,
    'silvery lustrous gray',
    1863,
    'Ferdinand Reich, Hieronymous Theodor Richter',
  ],
  50: [
    14,
    5,
    'p',
    'post-transition metal',
    false,
    false,
    true,
    'silvery-white metal',
    null,
    'Ancient',
  ],
  51: [15, 5, 'p', 'metalloid', false, false, true, 'silvery lustrous gray', null, 'Ancient'],
  52: [
    16,
    5,
    'p',
    'metalloid',
    false,
    false,
    true,
    'silvery lustrous',
    1782,
    'Franz-Joseph Müller von Reichenstein',
  ],
  53: [
    17,
    5,
    'p',
    'reactive nonmetal',
    false,
    false,
    true,
    'lustrous metallic gray',
    1811,
    'Bernard Courtois',
  ],
  54: [
    18,
    5,
    'p',
    'noble gas',
    false,
    false,
    true,
    'colorless gas',
    1898,
    'William Ramsay, Morris Travers',
  ],
  55: [
    1,
    6,
    's',
    'alkali metal',
    false,
    false,
    true,
    'silvery gold',
    1860,
    'Robert Bunsen, Gustav Kirchhoff',
  ],
  56: [
    2,
    6,
    's',
    'alkaline earth metal',
    false,
    false,
    true,
    'pale silvery white',
    1808,
    'Humphry Davy',
  ],
  57: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1839,
    'Carl Gustaf Mosander',
  ],
  58: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1803,
    'Martin Heinrich Klaproth, Jöns Jacob Berzelius',
  ],
  59: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'grayish white',
    1885,
    'Carl Auer von Welsbach',
  ],
  60: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1885,
    'Carl Auer von Welsbach',
  ],
  61: [
    null,
    6,
    'f',
    'lanthanide',
    true,
    true,
    false,
    'metallic',
    1945,
    'Charles D. Coryell, Jacob A. Marinsky, Lawrence E. Glendenin',
  ],
  62: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1879,
    'Lecoq de Boisbaudran',
  ],
  63: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1901,
    'Eugène-Anatole Demarçay',
  ],
  64: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1880,
    'Jean Charles Galissard de Marignac',
  ],
  65: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1843,
    'Carl Gustaf Mosander',
  ],
  66: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1886,
    'Lecoq de Boisbaudran',
  ],
  67: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1878,
    'Marc Delafontaine, Jacques-Louis Soret',
  ],
  68: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1843,
    'Carl Gustaf Mosander',
  ],
  69: [null, 6, 'f', 'lanthanide', false, false, true, 'silvery gray', 1879, 'Per Teodor Cleve'],
  70: [
    null,
    6,
    'f',
    'lanthanide',
    false,
    false,
    true,
    'silvery white',
    1878,
    'Jean Charles Galissard de Marignac',
  ],
  71: [3, 6, 'd', 'lanthanide', false, false, true, 'silvery white', 1906, 'Georges Urbain'],
  72: [
    4,
    6,
    'd',
    'transition metal',
    false,
    false,
    true,
    'steel gray',
    1923,
    'Dirk Coster, George de Hevesy',
  ],
  73: [
    5,
    6,
    'd',
    'transition metal',
    false,
    false,
    true,
    'gray blue',
    1802,
    'Anders Gustaf Ekeberg',
  ],
  74: [
    6,
    6,
    'd',
    'transition metal',
    false,
    false,
    true,
    'grayish white, lustrous',
    1783,
    'Juan José Elhuyar, Fausto Elhuyar',
  ],
  75: [
    7,
    6,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery-grayish',
    1925,
    'Walter Noddack, Ida Noddack',
  ],
  76: [
    8,
    6,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery, blue cast',
    1803,
    'Smithson Tennant',
  ],
  77: [
    9,
    6,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery white',
    1803,
    'Smithson Tennant',
  ],
  78: [
    10,
    6,
    'd',
    'transition metal',
    false,
    false,
    true,
    'silvery white',
    1748,
    'Antonio de Ulloa',
  ],
  79: [11, 6, 'd', 'transition metal', false, false, true, 'metallic yellow', null, 'Ancient'],
  80: [12, 6, 'd', 'post-transition metal', false, false, true, 'silvery', null, 'Ancient'],
  81: [
    13,
    6,
    'p',
    'post-transition metal',
    false,
    false,
    true,
    'silvery white',
    1861,
    'William Crookes',
  ],
  82: [14, 6, 'p', 'post-transition metal', false, false, true, 'metallic gray', null, 'Ancient'],
  83: [
    15,
    6,
    'p',
    'post-transition metal',
    false,
    false,
    true,
    'lustrous silver, with a pink tinge',
    null,
    'Ancient',
  ],
  84: [
    16,
    6,
    'p',
    'post-transition metal',
    true,
    true,
    true,
    'silvery',
    1898,
    'Marie Curie, Pierre Curie',
  ],
  85: [
    17,
    6,
    'p',
    'metalloid',
    true,
    true,
    true,
    null,
    1940,
    'Dale R. Corson, Kenneth Ross MacKenzie, Emilio Segrè',
  ],
  86: [18, 6, 'p', 'noble gas', true, true, true, 'colorless gas', 1900, 'Friedrich Ernst Dorn'],
  87: [1, 7, 's', 'alkali metal', true, true, true, null, 1939, 'Marguerite Perey'],
  88: [
    2,
    7,
    's',
    'alkaline earth metal',
    true,
    true,
    true,
    'silvery white metallic',
    1898,
    'Marie Curie, Pierre Curie',
  ],
  89: [null, 7, 'f', 'actinide', true, true, true, null, 1899, 'André-Louis Debierne'],
  90: [
    null,
    7,
    'f',
    'actinide',
    false,
    true,
    true,
    'silvery, often with black tarnish',
    1829,
    'Jöns Jacob Berzelius',
  ],
  91: [
    null,
    7,
    'f',
    'actinide',
    false,
    true,
    true,
    'bright, silvery metallic luster',
    1913,
    'Kasimir Fajans, Otto Göhring',
  ],
  92: [
    null,
    7,
    'f',
    'actinide',
    false,
    true,
    true,
    'silvery gray metallic',
    1789,
    'Martin Heinrich Klaproth',
  ],
  93: [
    null,
    7,
    'f',
    'actinide',
    true,
    true,
    true,
    'silvery metallic',
    1940,
    'Edwin McMillan, Philip H. Abelson',
  ],
  94: [
    null,
    7,
    'f',
    'actinide',
    true,
    true,
    true,
    'silvery white, tarnishing to dark gray in air',
    1940,
    'Glenn T. Seaborg et al.',
  ],
  95: [null, 7, 'f', 'actinide', true, true, false, null, 1944, 'Glenn T. Seaborg et al.'],
  96: [null, 7, 'f', 'actinide', true, true, false, null, 1944, 'Glenn T. Seaborg et al.'],
  97: [null, 7, 'f', 'actinide', true, true, false, null, 1949, 'Glenn T. Seaborg et al.'],
  98: [null, 7, 'f', 'actinide', true, true, false, null, 1950, 'Glenn T. Seaborg et al.'],
  99: [null, 7, 'f', 'actinide', true, true, false, null, 1952, 'Albert Ghiorso et al.'],
  100: [null, 7, 'f', 'actinide', true, true, false, null, 1952, 'Albert Ghiorso et al.'],
  101: [null, 7, 'f', 'actinide', true, true, false, null, 1955, 'Albert Ghiorso et al.'],
  102: [null, 7, 'f', 'actinide', true, true, false, null, 1958, 'Albert Ghiorso et al.'],
  103: [3, 7, 'd', 'actinide', true, true, false, null, 1961, 'Albert Ghiorso et al.'],
  104: [4, 7, 'd', 'transition metal', true, true, false, null, 1969, 'Albert Ghiorso et al.'],
  105: [5, 7, 'd', 'transition metal', true, true, false, null, 1970, 'Albert Ghiorso et al.'],
  106: [6, 7, 'd', 'transition metal', true, true, false, null, 1974, 'Albert Ghiorso et al.'],
  107: [
    7,
    7,
    'd',
    'transition metal',
    true,
    true,
    false,
    null,
    1981,
    'Peter Armbruster, Gottfried Münzenberg',
  ],
  108: [
    8,
    7,
    'd',
    'transition metal',
    true,
    true,
    false,
    null,
    1984,
    'Peter Armbruster, Gottfried Münzenberg',
  ],
  109: [
    9,
    7,
    'd',
    'transition metal',
    true,
    true,
    false,
    null,
    1982,
    'Peter Armbruster, Gottfried Münzenberg',
  ],
  110: [
    10,
    7,
    'd',
    'transition metal',
    true,
    true,
    false,
    null,
    1994,
    'Peter Armbruster, Gottfried Münzenberg et al.',
  ],
  111: [
    11,
    7,
    'd',
    'transition metal',
    true,
    true,
    false,
    null,
    1994,
    'Peter Armbruster, Gottfried Münzenberg et al.',
  ],
  112: [
    12,
    7,
    'd',
    'post-transition metal',
    true,
    true,
    false,
    null,
    1996,
    'Peter Armbruster, Gottfried Münzenberg et al.',
  ],
  113: [13, 7, 'p', 'post-transition metal', true, true, false, null, 2004, 'RIKEN team (Japan)'],
  114: [
    14,
    7,
    'p',
    'post-transition metal',
    true,
    true,
    false,
    null,
    1999,
    'Joint Institute for Nuclear Research',
  ],
  115: [
    15,
    7,
    'p',
    'post-transition metal',
    true,
    true,
    false,
    null,
    2003,
    'Joint Institute for Nuclear Research',
  ],
  116: [
    16,
    7,
    'p',
    'post-transition metal',
    true,
    true,
    false,
    null,
    2000,
    'Joint Institute for Nuclear Research',
  ],
  117: [
    17,
    7,
    'p',
    'metalloid',
    true,
    true,
    false,
    null,
    2010,
    'Joint Institute for Nuclear Research',
  ],
  118: [
    18,
    7,
    'p',
    'noble gas',
    true,
    true,
    false,
    null,
    2002,
    'Joint Institute for Nuclear Research',
  ],
};

await downloadIfMissing();
const records = buildElements(readFileSync(CACHE_FILE, 'utf8'));
const source = emitModule(records);
writeFileSync(OUTPUT_FILE, source);
console.log(
  `wrote ${relative(ROOT_DIR, OUTPUT_FILE)}: ${records.length} elements (${Buffer.byteLength(source)} bytes)`,
);

const generated = await import('../src/data/periodic-table.js');
process.exit(verify(records, generated.elements, generated.DATASET_VERSION) ? 0 : 1);

// ── Sources ─────────────────────────────────────────────────────────────────

async function downloadIfMissing(): Promise<void> {
  if (existsSync(CACHE_FILE)) return;
  mkdirSync(dirname(CACHE_FILE), { recursive: true });
  const response = await fetch(PUBCHEM_URL, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Download of ${PUBCHEM_URL} failed: HTTP ${response.status}.`);
  }
  writeFileSync(CACHE_FILE, Buffer.from(await response.arrayBuffer()));
  console.log(`downloaded ${PUBCHEM_URL}`);
}

// ── Parsing ─────────────────────────────────────────────────────────────────

function parseOptionalNumber(raw: string, label: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid numeric value for ${label}: ${JSON.stringify(raw)}`);
  }
  return parsed;
}

function requireText(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (trimmed === '') throw new Error(`Missing required text for ${label}.`);
  return trimmed;
}

function buildElements(jsonText: string): GeneratedElement[] {
  const payload = JSON.parse(jsonText) as PubChemTableResponse;
  const rawColumns = payload.Table?.Columns?.Column;
  const rawRows = payload.Table?.Row;
  if (!Array.isArray(rawColumns) || !Array.isArray(rawRows)) {
    throw new Error('Unexpected PubChem periodic table JSON shape: missing Table.Columns or Row.');
  }

  const columnIndex = new Map<string, number>();
  for (const [idx, col] of rawColumns.entries()) {
    if (typeof col !== 'string') throw new Error(`Non-string column name at index ${idx}.`);
    columnIndex.set(col, idx);
  }

  const requiredColumns = [
    'AtomicNumber',
    'Symbol',
    'Name',
    'AtomicWeight',
    'ElectronConfiguration',
    'Electronegativity',
    'StandardState',
    'MeltingPoint',
    'BoilingPoint',
    'Density',
  ] as const;
  for (const col of requiredColumns) {
    if (!columnIndex.has(col)) throw new Error(`Missing PubChem column "${col}".`);
  }

  const cell = (cells: string[], col: (typeof requiredColumns)[number]): string => {
    const idx = columnIndex.get(col);
    if (idx === undefined) throw new Error(`Missing column index for "${col}".`);
    return cells[idx] ?? '';
  };

  const results: GeneratedElement[] = [];
  for (const [rowIdx, row] of rawRows.entries()) {
    const cells = (row as { Cell?: unknown }).Cell;
    if (!Array.isArray(cells) || !cells.every((c): c is string => typeof c === 'string')) {
      throw new Error(`Invalid Cell array at PubChem row ${rowIdx}.`);
    }

    const num = Number(cell(cells, 'AtomicNumber'));
    if (!Number.isInteger(num) || num < 1 || num > ELEMENT_COUNT) {
      throw new Error(`Invalid AtomicNumber at row ${rowIdx}: ${cell(cells, 'AtomicNumber')}`);
    }

    const editorial = EDITORIAL_METADATA[num];
    if (!editorial) throw new Error(`Missing editorial metadata for atomic number ${num}.`);

    const [
      group,
      period,
      block,
      category,
      atomic_mass_estimated,
      radioactive,
      natural,
      appearance,
      discovery_year,
      discovery_scientists,
    ] = editorial;

    const symbol = requireText(cell(cells, 'Symbol'), `Z=${num} Symbol`);
    const name = requireText(cell(cells, 'Name'), `Z=${num} Name`);

    results.push({
      number: num,
      symbol,
      name,
      atomic_mass: parseOptionalNumber(cell(cells, 'AtomicWeight'), `${symbol}.AtomicWeight`),
      atomic_mass_estimated,
      electron_configuration: requireText(
        cell(cells, 'ElectronConfiguration'),
        `${symbol}.ElectronConfiguration`,
      ),
      group,
      period,
      block,
      category,
      electronegativity_pauling: parseOptionalNumber(
        cell(cells, 'Electronegativity'),
        `${symbol}.Electronegativity`,
      ),
      density_g_per_cm3: parseOptionalNumber(cell(cells, 'Density'), `${symbol}.Density`),
      melting_point_k: parseOptionalNumber(cell(cells, 'MeltingPoint'), `${symbol}.MeltingPoint`),
      boiling_point_k: parseOptionalNumber(cell(cells, 'BoilingPoint'), `${symbol}.BoilingPoint`),
      discovery_year,
      discovery_scientists,
      appearance,
      phase_at_stp: requireText(cell(cells, 'StandardState'), `${symbol}.StandardState`),
      radioactive,
      natural,
    });
  }

  results.sort((a, b) => a.number - b.number);
  if (results.length !== ELEMENT_COUNT) {
    throw new Error(`Expected ${ELEMENT_COUNT} elements, got ${results.length}.`);
  }
  for (let i = 0; i < ELEMENT_COUNT; i++) {
    if (results[i]?.number !== i + 1) {
      throw new Error(`Expected atomic number ${i + 1} at index ${i}, got ${results[i]?.number}.`);
    }
  }
  return results;
}

// ── Output ──────────────────────────────────────────────────────────────────

function formatString(value: string): string {
  if (value.includes("'") && !value.includes('"')) return `"${value}"`;
  return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
}

function formatValue(value: string | number | boolean | null): string {
  if (value === null) return 'null';
  if (typeof value === 'string') return formatString(value);
  return String(value);
}

function formatProp(key: string, value: string | number | boolean | null): string {
  const rendered = formatValue(value);
  const single = `    ${key}: ${rendered},`;
  if (single.length <= LINE_WIDTH) return single;
  return `    ${key}:\n      ${rendered},`;
}

function emitModule(records: GeneratedElement[]): string {
  const header = [
    '/**',
    ' * @fileoverview Periodic table data — 118 elements with full property sets.',
    ` * Generated by scripts/generate-periodic-table.ts from PubChem Periodic Table JSON`,
    ' * combined with committed editorial metadata. Do not edit by hand: run',
    ' * `bun run generate:elements`.',
    ' * @module data/periodic-table',
    ' */',
    '',
    'export interface Element {',
    '  appearance: string | null;',
    '  atomic_mass: number | null;',
    '  atomic_mass_estimated: boolean;',
    '  block: string;',
    '  boiling_point_k: number | null;',
    '  category: string;',
    '  density_g_per_cm3: number | null;',
    '  discovery_scientists: string | null;',
    '  discovery_year: number | null;',
    '  electron_configuration: string;',
    '  electronegativity_pauling: number | null;',
    '  group: number | null;',
    '  melting_point_k: number | null;',
    '  name: string;',
    '  natural: boolean;',
    '  number: number;',
    '  period: number;',
    '  phase_at_stp: string;',
    '  radioactive: boolean;',
    '  symbol: string;',
    '}',
    '',
    `export const DATASET_VERSION = ${formatString(DATASET_VERSION)};`,
    '',
    'export const elements: Element[] = [',
  ];

  const body: string[] = [];
  for (const el of records) {
    body.push('  {');
    body.push(formatProp('number', el.number));
    body.push(formatProp('symbol', el.symbol));
    body.push(formatProp('name', el.name));
    body.push(formatProp('atomic_mass', el.atomic_mass));
    body.push(formatProp('atomic_mass_estimated', el.atomic_mass_estimated));
    body.push(formatProp('electron_configuration', el.electron_configuration));
    body.push(formatProp('group', el.group));
    body.push(formatProp('period', el.period));
    body.push(formatProp('block', el.block));
    body.push(formatProp('category', el.category));
    body.push(formatProp('electronegativity_pauling', el.electronegativity_pauling));
    body.push(formatProp('density_g_per_cm3', el.density_g_per_cm3));
    body.push(formatProp('melting_point_k', el.melting_point_k));
    body.push(formatProp('boiling_point_k', el.boiling_point_k));
    body.push(formatProp('discovery_year', el.discovery_year));
    body.push(formatProp('discovery_scientists', el.discovery_scientists));
    body.push(formatProp('appearance', el.appearance));
    body.push(formatProp('phase_at_stp', el.phase_at_stp));
    body.push(formatProp('radioactive', el.radioactive));
    body.push(formatProp('natural', el.natural));
    body.push('  },');
  }

  return `${[...header, ...body, '];'].join('\n')}\n`;
}

// ── Verification ────────────────────────────────────────────────────────────

function verify(
  expected: GeneratedElement[],
  actual: GeneratedElement[],
  actualVersion: string,
): boolean {
  if (actualVersion !== DATASET_VERSION) {
    console.error(`FAIL DATASET_VERSION expected "${DATASET_VERSION}", got "${actualVersion}"`);
    return false;
  }
  if (actual.length !== expected.length) {
    console.error(`FAIL element count expected ${expected.length}, got ${actual.length}`);
    return false;
  }
  for (let i = 0; i < expected.length; i++) {
    const exp = JSON.stringify(expected[i]);
    const act = JSON.stringify(actual[i]);
    if (exp !== act) {
      console.error(`FAIL Z=${i + 1} mismatch:\n  expected: ${exp}\n  actual:   ${act}`);
      return false;
    }
  }
  console.log(`ok   all ${expected.length} elements match PubChem + editorial metadata verbatim`);
  return true;
}
