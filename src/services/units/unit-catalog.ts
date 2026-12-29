/**
 * @fileoverview Unit names, supported spellings and linear scales missing or rounded in convert-units.
 * @module services/units/unit-catalog
 */
import convert from 'convert-units';

/** An exact decimal, or a quotient of two. Strings hold more digits than a double. */
type Scale = string;

const pound = '0.45359237';
const gravity = '9.80665';

// NIST SP 811, Appendix B. Each scale is the definition itself, never a rounded quotient.
const gallon = '3.785411784'; // 231 cubic inches
const poundForce = '4.4482216152605';
const footPound = '1.3558179483314004';
const linearScales = new Map<string, Scale>([
  ['in', '0.0254'],
  ['ft', '0.3048'],
  ['ft-us', '1200/3937'],
  ['yd', '0.9144'],
  ['mi', '1609.344'],
  ['in2', '0.00064516'],
  ['ft2', '0.09290304'],
  ['yd2', '0.83612736'],
  ['ac', '4046.8564224'],
  ['mi2', '2589988.110336'],
  ['oz', `${pound}/16`],
  ['lb', pound],
  ['t', '907.18474'],
  ['tsp', `${gallon}/768`],
  ['Tbs', `${gallon}/256`],
  ['in3', '0.016387064'],
  ['fl-oz', `${gallon}/128`],
  ['cup', `${gallon}/16`],
  ['pnt', `${gallon}/8`],
  ['qt', `${gallon}/4`],
  ['gal', gallon],
  ['ft3', '28.316846592'],
  ['yd3', '764.554857984'],
  ['knot', '1.852'],
  ['ft/s', '1.09728'],
  ['min/mi', '60/1609.344'],
  ['psi', `${poundForce}/0.00064516`],
  ['ksi', '4448.2216152605/0.00064516'],
  ['ft-cd', '1/0.09290304'],
  // The library's own factors for these round to a double before they reach the base unit.
  ['mcg', '1e-9'],
  ['torr', '101325/760'],
  ['s/ft', '1/0.3048'],
]);

// One scale per linear measure. Library units without corrections retain their registration and names.
const bases = new Map<string, string>([
  ['length', 'm'],
  ['area', 'm2'],
  ['mass', 'kg'],
  ['volume', 'l'],
  ['speed', 'km/h'],
  ['pace', 's/m'],
  ['pressure', 'Pa'],
  ['illuminance', 'lx'],
  ['energy', 'J'],
  ['power', 'W'],
  ['partsPer', 'ppm'],
]);

type CustomUnit = [symbol: string, measure: string, scale: Scale, singular: string, plural: string];

const customUnits: CustomUnit[] = [
  ['nmi', 'length', '1852', 'nautical mile', 'nautical miles'],
  ['um', 'length', '1e-6', 'micrometer', 'micrometers'],
  ['nanometer', 'length', '1e-9', 'nanometer', 'nanometers'],
  ['angstrom', 'length', '1e-10', 'angstrom', 'angstroms'],
  ['au', 'length', '149597870700', 'astronomical unit', 'astronomical units'],
  // 299792458 m/s over 31557600 s.
  ['ly', 'length', '9460730472580800', 'light year', 'light years'],
  // 648000 au divided by π.
  ['pc', 'length', '96939420213600000/3.141592653589793238462643', 'parsec', 'parsecs'],
  ['kg/m3', 'density', '1', 'kilogram per cubic meter', 'kilograms per cubic meter'],
  ['g/cm3', 'density', '1000', 'gram per cubic centimeter', 'grams per cubic centimeter'],
  ['g/mL', 'density', '1000', 'gram per milliliter', 'grams per milliliter'],
  ['g/L', 'density', '1', 'gram per liter', 'grams per liter'],
  ['lb/ft3', 'density', `${pound}/0.028316846592`, 'pound per cubic foot', 'pounds per cubic foot'],
  ['lb/in3', 'density', `${pound}/0.000016387064`, 'pound per cubic inch', 'pounds per cubic inch'],
  ['atm', 'pressure', '101325', 'atmosphere', 'atmospheres'],
  ['mmHg', 'pressure', '133.322387415', 'millimeter of mercury', 'millimeters of mercury'],
  ['inHg', 'pressure', '3386.388640341', 'inch of mercury', 'inches of mercury'],
  ['mbar', 'pressure', '100', 'millibar', 'millibars'],
  ['GPa', 'pressure', '1e9', 'gigapascal', 'gigapascals'],
  ['cal', 'energy', '4.184', 'calorie', 'calories'],
  ['kcal', 'energy', '4184', 'kilocalorie', 'kilocalories'],
  ['BTU', 'energy', '1055.05585262', 'British thermal unit', 'British thermal units'],
  ['eV', 'energy', '1.602176634e-19', 'electronvolt', 'electronvolts'],
  ['MJ', 'energy', '1e6', 'megajoule', 'megajoules'],
  ['GJ', 'energy', '1e9', 'gigajoule', 'gigajoules'],
  ['erg', 'energy', '1e-7', 'erg', 'ergs'],
  ['therm', 'energy', '105480400', 'therm', 'therms'],
  ['hp', 'power', '745.69987158227022', 'horsepower', 'horsepower'],
  ['st', 'mass', '6.35029318', 'stone', 'stones'],
  ['ng', 'mass', '1e-12', 'nanogram', 'nanograms'],
  ['gr', 'mass', '0.00006479891', 'grain', 'grains'],
  ['ozt', 'mass', '0.0311034768', 'troy ounce', 'troy ounces'],
  ['ct', 'mass', '0.0002', 'carat', 'carats'],
  ['long-ton', 'mass', '1016.0469088', 'long ton', 'long tons'],
  ['gal-imp', 'volume', '4.54609', 'imperial gallon', 'imperial gallons'],
  ['%', 'partsPer', '10000', 'percent', 'percents'],
  ['N', 'force', '1', 'newton', 'newtons'],
  ['kN', 'force', '1000', 'kilonewton', 'kilonewtons'],
  ['lbf', 'force', poundForce, 'pound-force', 'pounds-force'],
  ['kgf', 'force', gravity, 'kilogram-force', 'kilograms-force'],
  ['dyn', 'force', '1e-5', 'dyne', 'dynes'],
  ['N.m', 'torque', '1', 'newton meter', 'newton meters'],
  ['lbf.ft', 'torque', footPound, 'pound-force foot', 'pound-force feet'],
  ['lbf.in', 'torque', `${footPound}/12`, 'pound-force inch', 'pound-force inches'],
  ['m/s2', 'acceleration', '1', 'meter per second squared', 'meters per second squared'],
  ['ft/s2', 'acceleration', '0.3048', 'foot per second squared', 'feet per second squared'],
  ['g_n', 'acceleration', gravity, 'standard gravity', 'standard gravities'],
];

const aliases = new Map<string, string>([
  ['mph', 'm/h'],
  ['mi/h', 'm/h'],
  ['kph', 'km/h'],
  ['KiB', 'KB'],
  ['MiB', 'MB'],
  ['GiB', 'GB'],
  ['TiB', 'TB'],
  ['g/cc', 'g/cm3'],
  ['mL', 'ml'],
  ['L', 'l'],
  ['µL', 'mm3'],
  ['μL', 'mm3'],
  ['uL', 'mm3'],
  ['cc', 'cm3'],
  ['lbs', 'lb'],
  ['µg', 'mcg'],
  ['μg', 'mcg'],
  ['ug', 'mcg'],
  ['µs', 'mu'],
  ['μs', 'mu'],
  ['°C', 'C'],
  ['°F', 'F'],
  ['sq ft', 'ft2'],
  ['sq m', 'm2'],
  ['fl oz', 'fl-oz'],
  ['tbsp', 'Tbs'],
  ['hr', 'h'],
  ['sec', 's'],
  ['kn', 'knot'],
  ['kt', 'knot'],
  ['N·m', 'N.m'],
  ['lbf·ft', 'lbf.ft'],
  ['lbf·in', 'lbf.in'],
  ['µm', 'um'],
  ['μm', 'um'],
  ['Å', 'angstrom'],
]);

type Ratio = readonly [numerator: bigint, denominator: bigint];

function parseDecimal(text: string): Ratio {
  const [mantissa = '', exponent = '0'] = text.split('e');
  const [whole = '', fraction = ''] = mantissa.split('.');
  const digits = BigInt(whole + fraction);
  const power = Number(exponent) - fraction.length;
  return power < 0 ? [digits, 10n ** BigInt(-power)] : [digits * 10n ** BigInt(power), 1n];
}

function divide([a, b]: Ratio, [c, d]: Ratio): Ratio {
  return [a * d, b * c];
}

function parseScale(scale: Scale): Ratio {
  const [numerator = '', denominator = '1'] = scale.split('/');
  return divide(parseDecimal(numerator), parseDecimal(denominator));
}

/** Forty significant digits place the quotient well inside half a unit in the last place. */
function toDouble([numerator, denominator]: Ratio): number {
  const shift = 40 - numerator.toString().length + denominator.toString().length;
  const digits =
    shift < 0
      ? numerator / (denominator * 10n ** BigInt(-shift))
      : (numerator * 10n ** BigInt(shift)) / denominator;
  return Number(`${digits}e${-shift}`);
}

/**
 * Multiply by a ratio of integers when both fit a double exactly, which rounds only the product and
 * the quotient. Otherwise multiply once by the nearest double to the ratio. That also covers values
 * whose product would overflow or fall into the subnormal range.
 */
function applyRatio(value: number, ratio: Ratio): number {
  let [a, b] = ratio;
  while (b) [a, b] = [b, a % b];
  const numerator = Number(ratio[0] / a);
  const denominator = Number(ratio[1] / a);
  const product = value * numerator;
  const exact = Number.isSafeInteger(numerator) && Number.isSafeInteger(denominator);
  return exact && Number.isFinite(product) && Math.abs(product) >= 2 ** -1022
    ? product / denominator
    : value * toDouble(ratio);
}

/** The same catalog drives exact lookup, name resolution, conversions and the advertised spellings. */
function buildUnitCatalog() {
  const units = convert()
    .list()
    .map(({ abbr, measure, singular, plural }) => {
      // convert-units 2.3.4 labels cm2 as a length, hiding both names as ambiguous.
      if (abbr === 'cm2')
        return { abbr, measure, singular: 'Square Centimeter', plural: 'Square Centimeters' };
      return { abbr, measure, singular, plural };
    });
  const scales = new Map<string, Ratio>();
  for (const { abbr, measure } of units) {
    const base = bases.get(measure);
    if (base === undefined) continue;
    scales.set(abbr, parseScale(linearScales.get(abbr) ?? String(convert(1).from(abbr).to(base))));
  }
  for (const [abbr, measure, scale, singular, plural] of customUnits) {
    units.push({ abbr, measure, singular, plural });
    scales.set(abbr, parseScale(scale));
  }

  const exact = new Map<string, string>();
  const spellings = new Map<string, string[]>();
  function forms(abbr: string) {
    const names = spellings.get(abbr);
    if (!names) throw new Error(`Missing unit "${abbr}" in conversion catalog.`);
    return names;
  }
  function alias(key: string, abbr: string) {
    exact.set(key, abbr);
    forms(abbr).push(key);
  }
  for (const { abbr, measure } of units) {
    // "nm" conflicts with nautical mile. Every nanometer spelling goes through full-name lookup.
    if (abbr !== 'nanometer') exact.set(abbr, abbr);
    spellings.set(abbr, [abbr]);
    if (measure === 'volumeFlowRate') continue;
    const superscript = abbr.replaceAll('2', '²').replaceAll('3', '³');
    if (abbr !== superscript) alias(superscript, abbr);
  }
  for (const [key, abbr] of aliases) alias(key, abbr);

  for (const { abbr, measure } of units) {
    if (measure !== 'volumeFlowRate') continue;
    const slash = abbr.indexOf('/');
    const volume = abbr.slice(0, slash);
    const time = abbr.slice(slash + 1);
    const liters = scales.get(volume);
    if (liters === undefined) throw new Error(`Missing volume for "${abbr}".`);
    scales.set(abbr, divide(liters, parseDecimal(String(convert(1).from(time).to('s')))));
    // Expand only published volume/time pairs. For instance, mm³/sec exists but mm³/min does not.
    for (const numerator of forms(volume)) {
      for (const denominator of forms(time)) {
        const key = `${numerator}/${denominator}`;
        if (key !== abbr) alias(key, abbr);
      }
    }
  }

  /** Undefined when the library converts the measure itself (temperature, time, digital and others). */
  function scaled(value: number, from: string, to: string): number | undefined {
    const source = scales.get(from);
    const target = scales.get(to);
    return source && target && applyRatio(value, divide(source, target));
  }
  return { units, exact, scaled, forms };
}

/** The service and tool description use the same unit and alias registrations. */
export const unitCatalog = buildUnitCatalog();
