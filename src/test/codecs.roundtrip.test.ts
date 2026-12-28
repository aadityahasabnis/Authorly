import { describe, expect, it } from 'vitest';
import {
  normalizeCodeLanguage,
  parseHtmlToDocument,
  serializeDocumentToHtml,
  tokenizeCode,
} from '../core';
import {
  matchMarkdownInputRule,
  parseMarkdownToDocument,
  serializeDocumentToMarkdown,
} from '../markdown';

describe('Authorly v2 Bidirectional Codecs (HTML ⇄ JSON ⇄ Markdown)', () => {
  it('preserves tsx/ts/python languages and leading indentation in Prism engine', () => {
    expect(normalizeCodeLanguage('tsx')).toBe('tsx');
    expect(normalizeCodeLanguage('ts')).toBe('typescript');
    expect(normalizeCodeLanguage('py')).toBe('python');
    expect(normalizeCodeLanguage('sh')).toBe('bash');

    const python = '    indented = True\nprint(indented)';
    const lines = tokenizeCode(python, 'python');
    const firstLineText = lines[0].tokens.map((t) => t.content).join('');
    expect(firstLineText.startsWith('    ')).toBe(true);
  });

  it('round-trips full rich Markdown with frontmatter, checklist, callout, code meta, table, math, mermaid & footnotes', () => {
    const md = `---
title: "Hello v2"
tags: ["docs", "editor"]
---

# Title

- [x] Done task
- [ ] Open task

> [!NOTE] Important
> Nested body text

\`\`\`tsx title="Demo.tsx" {1,3} lineNumbers
export const x = 1;
\`\`\`

| A | B |
| :--- | ---: |
| 1 | 2 |

$$
E = mc^2
$$

\`\`\`mermaid
flowchart LR
  A --> B
\`\`\`

Here is a note[^1].

[^1]: Footnote explanation.
`;
    const doc = parseMarkdownToDocument(md);
    expect(doc.meta?.title).toBe('Hello v2');
    expect(doc.meta?.tags).toEqual(['docs', 'editor']);
    expect(doc.footnotes?.['1']).toBeDefined();

    const codeBlock = doc.blocks.find((b) => b.type === 'code');
    expect(codeBlock?.attrs.language).toBe('tsx');
    expect(codeBlock?.attrs.filename).toBe('Demo.tsx');
    expect(codeBlock?.attrs.highlightLines).toBe('1,3');

    const checklist = doc.blocks.find((b) => b.type === 'list');
    expect(checklist?.attrs.listType).toBe('check');
    expect(checklist?.children?.[0].attrs.checked).toBe(true);
    expect(checklist?.children?.[1].attrs.checked).toBe(false);

    const outMd = serializeDocumentToMarkdown(doc);
    expect(outMd).toContain('> [!NOTE] Important');
    expect(outMd).toContain('- [x] Done task');
    expect(outMd).toContain('```tsx title="Demo.tsx"');
    expect(outMd).toContain('[^1]:');
  });

  it('produces genuinely distinct publish vs roundtrip HTML and suppresses empty video boxes', () => {
    const doc = parseHtmlToDocument(`
      <h1>Doc</h1>
      <ul data-authorly-list-type="check">
        <li data-authorly-checked="true"><input type="checkbox" checked><p>Ship v2</p></li>
      </ul>
      <aside data-authorly-callout-type="note"><p>Note text</p></aside>
      <figure data-authorly-block="video" data-authorly-url=""></figure>
      <pre data-authorly-language="tsx"><code>const a = &lt;div /&gt;;</code></pre>
    `);

    const publish = serializeDocumentToHtml(doc, { mode: 'publish' });
    const roundtrip = serializeDocumentToHtml(doc, { mode: 'roundtrip' });

    expect(publish).not.toBe(roundtrip);
    expect(publish).toContain('disabled'); // checklist input disabled in publish HTML
    expect(publish).not.toContain('authorly-video-frame'); // no 290px blank video rectangle!
    expect(publish).toContain('authorly-callout-note');
    expect(publish).toContain('<svg'); // callout icon preserved!
    expect(publish).toContain('data-authorly-language="tsx"');
    expect(roundtrip).toContain('data-authorly-id=');
  });

  it('matches all new Markdown live input rules', () => {
    expect(matchMarkdownInputRule('#### ')?.block.attrs.level).toBe(4);
    expect(matchMarkdownInputRule('[x] ')?.block.children?.[0].attrs.checked).toBe(true);
    expect(matchMarkdownInputRule('> [!WARNING]')?.block.attrs.calloutType).toBe('warning');
    expect(matchMarkdownInputRule('```tsx')).toBeNull();
    expect(matchMarkdownInputRule('```tsx ')?.block.attrs.language).toBe('tsx');
    expect(matchMarkdownInputRule('---')?.block.type).toBe('divider');
    expect(matchMarkdownInputRule('$$')?.block.type).toBe('math');
  });
});
