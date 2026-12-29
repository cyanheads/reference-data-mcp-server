/**
 * @fileoverview Caller text stays literal in search enrichment renderers.
 * @module tests/tools/enrichment-markdown.test
 */

import { runToolContract } from '@cyanheads/mcp-ts-core/testing';
import MarkdownIt from 'markdown-it';
import { beforeAll, describe, expect, it } from 'vitest';
import { refElementSearch } from '@/mcp-server/tools/definitions/ref-element-search.tool.js';
import { refGeoSearch } from '@/mcp-server/tools/definitions/ref-geo-search.tool.js';
import { initElementsService } from '@/services/elements/elements-service.js';
import {
  DATASET_VERSION as GEO_DATASET_VERSION,
  initGeoService,
} from '@/services/geo/geo-service.js';
import { initTimezoneService } from '@/services/timezone/timezone-service.js';
import { expectAllText } from '../test-helpers.js';

beforeAll(() => {
  initTimezoneService();
  initGeoService();
  initElementsService();
});

describe('enrichment Markdown', () => {
  it('keeps country filters raw in structured output and literal in both trailer lines', async () => {
    const result = await runToolContract(refGeoSearch, {
      keyword: '*missing* [x](https://example.com)',
    });
    expect(result.structuredContent).toMatchObject({
      appliedFilters: { keyword: '*missing* [x](https://example.com)' },
      notice:
        'No countries matched filters: keyword="*missing* [x](https://example.com)". Try broadening your search by removing or changing a filter.',
    });
    const text = expectAllText(result.content);
    const tokens = new MarkdownIt('commonmark').parse(text, {});
    const inline = tokens.flatMap((token) => token.children ?? []);
    expect(inline.some((token) => token.type === 'link_open' || token.type === 'em_open')).toBe(
      false,
    );
    expect(
      inline
        .filter((token) => token.type === 'text' && token.content !== '')
        .map((token) => token.content),
    ).toEqual([
      'Dataset:',
      ` ${GEO_DATASET_VERSION}`,
      'Total Matches:',
      ' 0',
      'Truncated:',
      ' false',
      'Applied Filters:',
      ' keyword="*missing* [x](https://example.com)", limit=20',
      'No countries matched filters: keyword="*missing* [x](https://example.com)". Try broadening your search by removing or changing a filter.',
    ]);
  });

  it('keeps element filters raw in structured output and literal in both trailer lines', async () => {
    const result = await runToolContract(refElementSearch, {
      category: '*missing* [x](https://example.com)',
    });
    expect(result.structuredContent).toMatchObject({
      appliedFilters: { category: '*missing* [x](https://example.com)' },
      notice:
        'No elements matched filters: category="*missing* [x](https://example.com)". Valid categories: alkali metal, alkaline earth metal, transition metal, post-transition metal, metalloid, reactive nonmetal, noble gas, lanthanide, actinide, metal, nonmetal, rare earth, rare earth metal, or halogen (group 17).',
    });
    const text = expectAllText(result.content);
    const tokens = new MarkdownIt('commonmark').parse(text, {});
    const inline = tokens.flatMap((token) => token.children ?? []);
    expect(inline.some((token) => token.type === 'link_open' || token.type === 'em_open')).toBe(
      false,
    );
    expect(
      inline
        .filter((token) => token.type === 'text' && token.content !== '')
        .map((token) => token.content),
    ).toEqual([
      'Total Matches:',
      ' 0',
      'Applied Filters:',
      ' category="*missing* [x](https://example.com)"',
      'No elements matched filters: category="*missing* [x](https://example.com)". Valid categories: alkali metal, alkaline earth metal, transition metal, post-transition metal, metalloid, reactive nonmetal, noble gas, lanthanide, actinide, metal, nonmetal, rare earth, rare earth metal, or halogen (group 17).',
    ]);
  });

  it('mirrors paginated country Next Offset and offset filter cleanly on both surfaces (#62)', async () => {
    const result = await runToolContract(refGeoSearch, {
      region: 'Europe',
      offset: 5,
      limit: 5,
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toMatchObject({
      truncated: true,
      nextOffset: 10,
      appliedFilters: { region: 'Europe', offset: 5, limit: 5 },
      dataset_version: GEO_DATASET_VERSION,
    });
    const text = expectAllText(result.content);
    const tokens = new MarkdownIt('commonmark').parse(text, {});
    const inline = tokens.flatMap((token) => token.children ?? []);
    const texts = inline
      .filter((token) => token.type === 'text' && token.content !== '')
      .map((token) => token.content);
    expect(texts).toContain('Next Offset:');
    expect(texts).toContain(' 10');
    expect(texts).toContain('Applied Filters:');
    expect(texts).toContain(' region="Europe", offset=5, limit=5');
    expect(texts).toContain('Dataset:');
    expect(texts).toContain(` ${GEO_DATASET_VERSION}`);
  });
});
