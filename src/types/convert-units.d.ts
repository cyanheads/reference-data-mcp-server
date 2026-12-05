/**
 * @fileoverview Type declarations for convert-units v2.x.
 * @module types/convert-units
 */

declare module 'convert-units' {
  interface UnitDescription {
    abbr: string;
    measure: string;
    plural: string;
    singular: string;
    system: string;
  }

  interface Converter {
    from(unit: string): Converter;
    list(measure?: string): UnitDescription[];
    measures(): string[];
    possibilities(measure?: string): string[];
    to(unit: string): number;
  }

  function convert(value?: number): Converter;

  export default convert;
}
