#!/usr/bin/env bun
/**
 * @fileoverview Generates the bundled GeoNames city dataset (`src/data/geonames-cities.ts`)
 * from GeoNames `cities15000.zip` at `population >= 100,000`, verifying all curated English
 * exonyms verbatim against column 4 (`alternatenames`) and excluding two-letter keys that
 * collide with ISO 3166-1 alpha-2 country codes.
 *
 * The source archive is read from `.cache/geonames/cities15000.zip` and downloaded from
 * geonames.org only when missing there.
 *
 * @example
 * // bun run generate:timezone-cities
 *
 * @module scripts/generate-timezone-cities
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import process from 'node:process';
import { gzipSync, inflateRawSync } from 'node:zlib';
import { countries } from 'countries-list';

const MIN_POPULATION = 100_000;
const SOURCE_URL = 'https://download.geonames.org/export/dump/cities15000.zip';
const ZIP_ENTRY = 'cities15000.txt';
const DOWNLOAD_TIMEOUT_MS = 60_000;
const LINE_WIDTH = 100;

const ROOT_DIR = join(import.meta.dirname, '..');
const CACHE_DIR = join(ROOT_DIR, '.cache', 'geonames');
const CACHE_ZIP = join(CACHE_DIR, 'cities15000.zip');
const OUTPUT_FILE = join(ROOT_DIR, 'src', 'data', 'geonames-cities.ts');

/**
 * Curated English exonyms keyed by GeoNames `geonameid` for major cities whose GeoNames
 * primary `name` is local/official. Every entry is verified verbatim against column 4
 * (`alternatenames`) during generation so no ungrounded alias can be emitted.
 *
 * `498817` (Saint Petersburg, RU) maps `'St. Petersburg'` so both `'St. Petersburg'` and
 * dot-folded `'St Petersburg'` surface both `America/New_York` (US) and `Europe/Moscow` (RU).
 */
const VERIFIED_EXONYMS: ReadonlyMap<string, readonly string[]> = new Map([
  ['104515', ['Mecca']],
  ['109223', ['Medina']],
  ['498817', ['St. Petersburg']],
  ['620127', ['Vitebsk']],
  ['1205733', ['Chittagong']],
  ['1277333', ['Bangalore']],
  ['2510911', ['Seville']],
  ['2542997', ['Marrakech']],
  ['2797656', ['Ghent']],
  ['2886242', ['Cologne']],
  ['2910831', ['Hanover']],
  ['2925533', ['Frankfurt']],
  ['6325494', ['Quebec City']],
]);

interface CityEntry {
  ascii: string;
  countryCode: string;
  name: string;
  timezone: string;
}

await downloadIfMissing();
const text = extractZipEntry(readFileSync(CACHE_ZIP), ZIP_ENTRY);
const { cities, exonyms, excludedCountryCodeCount, sourceCount } = parseCities(text);

const source = renderModule(cities, exonyms, sourceCount, excludedCountryCodeCount);
mkdirSync(dirname(OUTPUT_FILE), { recursive: true });
writeFileSync(OUTPUT_FILE, source);

const rawBytes = Buffer.byteLength(source);
const gzipBytes = gzipSync(source, { level: 9 }).length;
console.log(
  `wrote ${relative(ROOT_DIR, OUTPUT_FILE)}: ${count(cities.length)} cities, ${count(exonyms.length)} exonyms, ${count(new Set(cities.map((c) => c.timezone)).size)} zones (${count(rawBytes)} bytes, ${count(gzipBytes)} gzipped)`,
);

const generated = (await import('../src/data/geonames-cities.js')) as {
  GEONAMES_CITIES: string;
  GEONAMES_COUNTRIES: string;
  GEONAMES_EXONYMS: string;
  GEONAMES_MIN_POPULATION: number;
  GEONAMES_ZONES: string;
};
process.exit(verify(cities, exonyms, generated) ? 0 : 1);

// ── Download & ZIP extraction ───────────────────────────────────────────────

async function downloadIfMissing(): Promise<void> {
  if (existsSync(CACHE_ZIP)) return;
  mkdirSync(CACHE_DIR, { recursive: true });
  const response = await fetch(SOURCE_URL, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Download of ${SOURCE_URL} failed: HTTP ${response.status}.`);
  writeFileSync(CACHE_ZIP, Buffer.from(await response.arrayBuffer()));
  console.log(`downloaded ${SOURCE_URL}`);
}

/** Extracts a single UTF-8 text entry from a standard ZIP archive using its Central Directory. */
function extractZipEntry(zip: Buffer, targetName: string): string {
  const minEocd = Math.max(0, zip.length - 65_557);
  let eocdOffset = -1;
  for (let i = zip.length - 22; i >= minEocd; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) throw new Error('ZIP end-of-central-directory signature not found.');

  const totalEntries = zip.readUInt16LE(eocdOffset + 10);
  const cdOffset = zip.readUInt32LE(eocdOffset + 16);

  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (zip.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error(`Invalid ZIP central directory header at offset ${pos}.`);
    }
    const method = zip.readUInt16LE(pos + 10);
    const compressedSize = zip.readUInt32LE(pos + 20);
    const uncompressedSize = zip.readUInt32LE(pos + 24);
    const nameLen = zip.readUInt16LE(pos + 28);
    const extraLen = zip.readUInt16LE(pos + 30);
    const commentLen = zip.readUInt16LE(pos + 32);
    const localHeaderOffset = zip.readUInt32LE(pos + 42);
    const name = zip.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');
    pos += 46 + nameLen + extraLen + commentLen;

    if (name !== targetName) continue;
    if (zip.readUInt32LE(localHeaderOffset) !== 0x04034b50) {
      throw new Error(`Invalid ZIP local file header at offset ${localHeaderOffset}.`);
    }
    const localNameLen = zip.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = zip.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const payload = zip.subarray(dataStart, dataStart + compressedSize);

    let raw: Buffer;
    if (method === 0) raw = payload;
    else if (method === 8) raw = inflateRawSync(payload);
    else throw new Error(`Unsupported ZIP compression method ${method} for ${targetName}.`);

    if (raw.length !== uncompressedSize) {
      throw new Error(
        `Extracted size mismatch for ${targetName}: expected ${uncompressedSize}, got ${raw.length}.`,
      );
    }
    return raw.toString('utf8');
  }
  throw new Error(`Entry "${targetName}" not found in ZIP archive.`);
}

// ── Parsing & validation ────────────────────────────────────────────────────

function isIsoCountryCode(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length === 2 && Object.hasOwn(countries, trimmed.toUpperCase());
}

function assertValidIntlZone(tz: string): void {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
  } catch (error) {
    throw new Error(`GeoNames timezone "${tz}" is not accepted by Intl.DateTimeFormat.`, {
      cause: error,
    });
  }
}

function assertSafeField(value: string, label: string): void {
  if (/[|;\r\n"\\]/.test(value)) {
    throw new Error(`${label} "${value}" contains a forbidden delimiter or quote character.`);
  }
}

function compareCityEntry(a: CityEntry, b: CityEntry): number {
  return (
    a.name.localeCompare(b.name, 'en') ||
    a.timezone.localeCompare(b.timezone, 'en') ||
    a.countryCode.localeCompare(b.countryCode, 'en')
  );
}

function parseCities(text: string): {
  cities: CityEntry[];
  excludedCountryCodeCount: number;
  exonyms: CityEntry[];
  sourceCount: number;
} {
  const seenExonymIds = new Set<string>();
  const validatedZones = new Set<string>();
  const dedup = new Set<string>();
  const cities: CityEntry[] = [];
  const exonyms: CityEntry[] = [];
  let sourceCount = 0;
  let excludedCountryCodeCount = 0;

  for (const line of text.split('\n')) {
    if (!line) continue;
    const cols = line.split('\t');
    const geonameId = cols[0] ?? '';
    const name = (cols[1] ?? '').trim().normalize('NFC');
    const ascii = (cols[2] ?? '').trim().normalize('NFC');
    const alternates = (cols[3] ?? '').split(',');
    const countryCode = (cols[8] ?? '').trim().toUpperCase();
    const population = Number(cols[14] ?? 0);
    const timezone = (cols[17] ?? '').trim();

    if (!timezone || !countryCode || !name || population < MIN_POPULATION) continue;
    sourceCount++;

    if (!validatedZones.has(timezone)) {
      assertValidIntlZone(timezone);
      validatedZones.add(timezone);
    }

    const expectedExonyms = VERIFIED_EXONYMS.get(geonameId);
    if (expectedExonyms) {
      seenExonymIds.add(geonameId);
      const altSet = new Set(alternates.map((alt) => alt.trim().normalize('NFC')));
      for (const exonym of expectedExonyms) {
        const normalized = exonym.normalize('NFC');
        if (!altSet.has(normalized)) {
          throw new Error(
            `Exonym "${exonym}" for geonameid ${geonameId} (${name}) was not found verbatim in alternatenames.`,
          );
        }
        if (isIsoCountryCode(normalized)) {
          throw new Error(`Exonym "${exonym}" collides with an ISO alpha-2 country code.`);
        }
        assertSafeField(normalized, `exonym for ${geonameId}`);
        exonyms.push({ name: normalized, ascii: normalized, countryCode, timezone });
      }
    }

    if (isIsoCountryCode(name) || isIsoCountryCode(ascii)) {
      excludedCountryCodeCount++;
      continue;
    }

    assertSafeField(name, `city name (${geonameId})`);
    assertSafeField(ascii, `city asciiname (${geonameId})`);
    assertSafeField(countryCode, `country code (${geonameId})`);
    assertSafeField(timezone, `timezone (${geonameId})`);

    const dedupKey = `${name}|${ascii}|${countryCode}|${timezone}`;
    if (dedup.has(dedupKey)) continue;
    dedup.add(dedupKey);
    cities.push({ name, ascii, countryCode, timezone });
  }

  for (const geonameId of VERIFIED_EXONYMS.keys()) {
    if (!seenExonymIds.has(geonameId)) {
      throw new Error(
        `VERIFIED_EXONYMS geonameid ${geonameId} was not found among cities with population >= ${MIN_POPULATION}.`,
      );
    }
  }

  cities.sort(compareCityEntry);
  exonyms.sort(compareCityEntry);

  return { cities, exonyms, sourceCount, excludedCountryCodeCount };
}

// ── Output formatting ───────────────────────────────────────────────────────

function count(n: number): string {
  return n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function jsdoc(text: string): string {
  const single = `/** ${text} */`;
  if (single.length <= LINE_WIDTH) return single;
  return ['/**', ...wrap(text, LINE_WIDTH - 3).map((l) => ` * ${l}`), ' */'].join('\n');
}

function stringLiteral(value: string): string {
  // Biome prefers double quotes when a string contains single quotes and no double quotes.
  return value.includes("'") ? `"${value}"` : `'${value}'`;
}

function constExport(name: string, doc: string, value: string): string {
  const literal = stringLiteral(value);
  const single = `export const ${name}: string = ${literal};`;
  const statement =
    single.length <= LINE_WIDTH ? single : `export const ${name}: string =\n  ${literal};`;
  return `${jsdoc(doc)}\n${statement}`;
}

function required<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Missing ${what}.`);
  return value;
}

function renderModule(
  cities: CityEntry[],
  exonyms: CityEntry[],
  sourceCount: number,
  excludedCountryCodeCount: number,
): string {
  const zones = [...new Set([...cities, ...exonyms].map((c) => c.timezone))].sort();
  const countryCodes = [...new Set([...cities, ...exonyms].map((c) => c.countryCode))].sort();
  const zoneIndex = new Map(zones.map((z, i) => [z, i]));
  const countryIndex = new Map(countryCodes.map((c, i) => [c, i]));

  const encodeRow = (entry: CityEntry): string => {
    const asciiField = entry.ascii === entry.name ? '' : entry.ascii;
    const cc = required(countryIndex.get(entry.countryCode), entry.countryCode).toString(36);
    const tz = required(zoneIndex.get(entry.timezone), entry.timezone).toString(36);
    return `${entry.name}|${asciiField}|${cc}|${tz}`;
  };

  const summary = `GeoNames city-to-timezone fallback dataset (${count(cities.length)} unique cities from ${count(sourceCount)} rows at population >= ${count(MIN_POPULATION)}, excluding ${count(excludedCountryCodeCount)} two-letter ISO country-code collision${excludedCountryCodeCount === 1 ? '' : 's'}, plus ${count(exonyms.length)} verified English exonyms across ${count(zones.length)} IANA zones and ${count(countryCodes.length)} countries).`;
  const paragraphs = [
    `@fileoverview ${summary}`,
    `Generated by scripts/generate-timezone-cities.ts from GeoNames cities15000.zip. Do not edit by hand: change the generator and run \`bun run generate:timezone-cities\`.`,
    'Data © GeoNames (https://www.geonames.org/), licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/).',
  ];
  const header = paragraphs.map((p) =>
    wrap(p, LINE_WIDTH - 3)
      .map((l) => ` * ${l}`)
      .join('\n'),
  );

  const parts = [
    `/**\n${header.join('\n *\n')}\n * @module data/geonames-cities\n */`,
    `${jsdoc('Minimum GeoNames population threshold included in this dataset.')}\nexport const GEONAMES_MIN_POPULATION = ${MIN_POPULATION};`,
    constExport(
      'GEONAMES_ZONES',
      'Sorted distinct IANA timezone IDs referenced by city rows, semicolon-separated, indexed by base-36 zone index.',
      zones.join(';'),
    ),
    constExport(
      'GEONAMES_COUNTRIES',
      'Sorted distinct ISO 3166-1 alpha-2 country codes referenced by city rows, comma-separated, indexed by base-36 country index.',
      countryCodes.join(','),
    ),
    constExport(
      'GEONAMES_EXONYMS',
      'Generator-verified English exonyms (each checked verbatim against GeoNames alternatenames), as semicolon-separated `name||countryIdx|zoneIdx` rows.',
      exonyms.map(encodeRow).join(';'),
    ),
    constExport(
      'GEONAMES_CITIES',
      'GeoNames city rows at population >= 100,000, as semicolon-separated `name|asciiIfDifferent|countryIdx|zoneIdx` rows (indices in base-36).',
      cities.map(encodeRow).join(';'),
    ),
  ];

  return `${parts.join('\n\n')}\n`;
}

// ── Self-verification ───────────────────────────────────────────────────────

function decodeRows(packed: string, countriesList: string[], zonesList: string[]): CityEntry[] {
  if (!packed) return [];
  return packed.split(';').map((row) => {
    const [name = '', asciiField = '', ccIdx = '', tzIdx = ''] = row.split('|');
    return {
      name,
      ascii: asciiField || name,
      countryCode: countriesList[Number.parseInt(ccIdx, 36)] ?? '',
      timezone: zonesList[Number.parseInt(tzIdx, 36)] ?? '',
    };
  });
}

function verify(
  expectedCities: CityEntry[],
  expectedExonyms: CityEntry[],
  generated: {
    GEONAMES_CITIES: string;
    GEONAMES_COUNTRIES: string;
    GEONAMES_EXONYMS: string;
    GEONAMES_MIN_POPULATION: number;
    GEONAMES_ZONES: string;
  },
): boolean {
  const zones = generated.GEONAMES_ZONES.split(';');
  const countryCodes = generated.GEONAMES_COUNTRIES.split(',');
  const decodedCities = decodeRows(generated.GEONAMES_CITIES, countryCodes, zones);
  const decodedExonyms = decodeRows(generated.GEONAMES_EXONYMS, countryCodes, zones);

  if (generated.GEONAMES_MIN_POPULATION !== MIN_POPULATION) {
    console.error('FAIL min population mismatch');
    return false;
  }
  if (decodedCities.length !== expectedCities.length) {
    console.error(
      `FAIL city count: expected ${expectedCities.length}, got ${decodedCities.length}`,
    );
    return false;
  }
  for (let i = 0; i < expectedCities.length; i++) {
    const a = required(expectedCities[i], `expected city ${i}`);
    const b = required(decodedCities[i], `decoded city ${i}`);
    if (
      a.name !== b.name ||
      a.ascii !== b.ascii ||
      a.countryCode !== b.countryCode ||
      a.timezone !== b.timezone
    ) {
      console.error(`FAIL city mismatch at ${i}:`, { expected: a, actual: b });
      return false;
    }
    if (isIsoCountryCode(b.name) || isIsoCountryCode(b.ascii)) {
      console.error(`FAIL ISO country-code collision emitted: ${b.name}`);
      return false;
    }
  }
  if (decodedExonyms.length !== expectedExonyms.length) {
    console.error(
      `FAIL exonym count: expected ${expectedExonyms.length}, got ${decodedExonyms.length}`,
    );
    return false;
  }
  for (let i = 0; i < expectedExonyms.length; i++) {
    const a = required(expectedExonyms[i], `expected exonym ${i}`);
    const b = required(decodedExonyms[i], `decoded exonym ${i}`);
    if (a.name !== b.name || a.countryCode !== b.countryCode || a.timezone !== b.timezone) {
      console.error(`FAIL exonym mismatch at ${i}:`, { expected: a, actual: b });
      return false;
    }
  }
  console.log(
    `ok   verified ${count(decodedCities.length)} cities and ${count(decodedExonyms.length)} exonyms round-trip cleanly`,
  );
  return true;
}
