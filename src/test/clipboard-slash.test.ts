import { describe, expect, it } from 'vitest';
import { createDefaultRegistry, createListBlock, createParagraph, createTableBlock } from '../core';
import {
  cleanPastedHtml,
  extractBlocksPlainText,
  looksLikeMarkdown,
  readBlocksFromClipboard,
  writeBlocksToClipboard,
  AUTHORLY_CLIPBOARD_MIME,
} from '../core/serialization/clipboard';
import { matchMarkdownInputRule } from '../markdown/input-rules';
import { filterSlashItems } from '../react/ui/SlashMenu';

function createMockDataTransfer(seed: Record<string, string> = {}): DataTransfer {
  const store = new Map(Object.entries(seed));
  return {
    getData: (type: string) => store.get(type) ?? '',
    setData: (type: string, value: string) => {
      store.set(type, value);
    },
    clearData: () => store.clear(),
    files: [] as unknown as FileList,
  } as unknown as DataTransfer;
}

describe('clipboard, slash ranking, and code fence rules', () => {
  it('extracts structured plain text for lists, quotes, code blocks, and TSV tables', () => {
    const list = createListBlock('check', ['Buy milk', 'Ship v2']);
    list.children![0].attrs.checked = true;
    const table = createTableBlock(2, 2, true);
    const code = { id: 'c1', type: 'code', attrs: { language: 'ts', code: 'const x = 1;' } };

    const plain = extractBlocksPlainText([list, code, table]);
    expect(plain).toContain('[x] Buy milk');
    expect(plain).toContain('[ ] Ship v2');
    expect(plain).toContain('```ts\nconst x = 1;\n```');
    expect(plain).toContain('\t');
  });

  it('round-trips lossless Authorly JSON blocks with fresh IDs on paste', () => {
    const dt = createMockDataTransfer();
    const original = [createParagraph('Alpha', 'orig_1'), createListBlock('bullet', ['One', 'Two'])];
    writeBlocksToClipboard(dt, original);

    expect(dt.getData(AUTHORLY_CLIPBOARD_MIME)).toContain('Alpha');
    expect(dt.getData('text/html')).toContain('Alpha');
    expect(dt.getData('text/plain')).toContain('- One');

    const pasted = readBlocksFromClipboard(dt);
    expect(pasted).toHaveLength(2);
    expect(pasted[0].id).not.toBe('orig_1');
    expect(pasted[1].type).toBe('list');
  });

  it('detects and auto-parses pasted Markdown into real rich blocks', () => {
    const md = '# Hello\n\n- item one\n- item two\n\n```tsx\nconst a = 1;\n```';
    expect(looksLikeMarkdown(md)).toBe(true);
    expect(looksLikeMarkdown('just plain text')).toBe(false);

    const dt = createMockDataTransfer({ 'text/plain': md });
    const blocks = readBlocksFromClipboard(dt);
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'list', 'code']);
    expect(blocks[2].attrs.language).toBe('tsx');
  });

  it('cleans Google Docs wrapper tags without stripping pre/code indentation', () => {
    const dirty =
      '<!--StartFragment--><b id="docs-internal-guid-1" style="font-weight:normal"><span>Hello</span><pre><code>  const x = 1;\n    return x;</code></pre></b><!--EndFragment-->';
    const cleaned = cleanPastedHtml(dirty);
    expect(cleaned).not.toContain('docs-internal-guid');
    expect(cleaned).toContain('  const x = 1;\n    return x;');
  });

  it('ranks slash commands by relevance (/h -> Heading first, /cal -> Callout first)', () => {
    const items = createDefaultRegistry().getSlashItems();
    const hResults = filterSlashItems(items, 'h');
    expect(hResults[0].blockType).toBe('heading');

    const calResults = filterSlashItems(items, 'cal');
    expect(calResults[0].blockType).toBe('callout');
    expect(calResults.some((i) => i.blockType === 'quote')).toBe(false);
  });

  it('does NOT trigger fenced code block prematurely while typing ```tsx', () => {
    expect(matchMarkdownInputRule('```t')).toBeNull();
    expect(matchMarkdownInputRule('```tsx')).toBeNull();
    expect(matchMarkdownInputRule('```typescript')).toBeNull();
    const matched = matchMarkdownInputRule('```tsx ');
    expect(matched?.block.type).toBe('code');
    expect(matched?.block.attrs.language).toBe('tsx');
  });
});
