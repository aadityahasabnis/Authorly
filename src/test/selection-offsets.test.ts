import { describe, expect, it } from 'vitest';
import {
  findSlashQueryBeforeCaret,
  matchInlineMarkdownRule,
  mergeInlineArrays,
  splitInlineAtOffset,
} from '../react/dom/selection-offsets';

describe('selection-offsets inline & slash helpers', () => {
  it('splits and merges InlineNode[] preserving marks accurately', () => {
    const nodes = [
      { type: 'text' as const, text: 'hello ' },
      { type: 'text' as const, text: 'world', marks: [{ type: 'bold' as const }] },
    ];
    const { before, after } = splitInlineAtOffset(nodes, 8);
    expect(before).toEqual([
      { type: 'text', text: 'hello ' },
      { type: 'text', text: 'wo', marks: [{ type: 'bold' }] },
    ]);
    expect(after).toEqual([{ type: 'text', text: 'rld', marks: [{ type: 'bold' }] }]);
    expect(mergeInlineArrays(before, after)).toEqual(nodes);
  });

  it('detects live /query at line start and after whitespace, but ignores URLs mid-word', () => {
    expect(findSlashQueryBeforeCaret('/', 1)).toEqual({ query: '', slashStart: 0, caretEnd: 1 });
    expect(findSlashQueryBeforeCaret('/call', 5)).toEqual({ query: 'call', slashStart: 0, caretEnd: 5 });
    expect(findSlashQueryBeforeCaret('hello /cod', 10)).toEqual({ query: 'cod', slashStart: 6, caretEnd: 10 });
    expect(findSlashQueryBeforeCaret('https://example.com/path', 24)).toBeNull();
  });

  it('matches live inline Markdown rules with clean post-mark offsets', () => {
    const code = matchInlineMarkdownRule('use `foo`', 9);
    expect(code?.nodes).toEqual([{ type: 'text', text: 'foo', marks: [{ type: 'code' }] }]);
    expect(code?.caretAfterOffset).toBe(7);

    const bold = matchInlineMarkdownRule('**hi**', 6);
    expect(bold?.nodes).toEqual([{ type: 'text', text: 'hi', marks: [{ type: 'bold' }] }]);

    const link = matchInlineMarkdownRule('see [docs](https://example.com)', 31);
    expect(link?.nodes).toEqual([
      { type: 'text', text: 'docs', marks: [{ type: 'link', attrs: { href: 'https://example.com', target: '_blank' } }] },
    ]);
  });
});
