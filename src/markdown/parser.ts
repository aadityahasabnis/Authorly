import { createNodeId } from '../core/model/ids';
import { clampHeadingLevel, normalizeDocument, normalizeInlineNodes } from '../core/model/schema';
import type { AuthorlyDocument, BlockNode, CalloutType, InlineNode, ListType, Mark } from '../core/model/types';
import { normalizeCodeLanguage } from '../syntax/languages';
import { sanitizeUrl } from '../core/serialization/sanitize-shared';
import { parseFrontmatter } from './frontmatter';

const CALLOUT_MAP: Record<string, CalloutType> = {
  NOTE: 'note',
  INFO: 'info',
  TIP: 'tip',
  IMPORTANT: 'note',
  SUCCESS: 'success',
  WARNING: 'warning',
  CAUTION: 'error',
  ERROR: 'error',
};

/**
 * Parses inline Markdown (bold, italic, strike, code, highlight ==...==, sup/sub, inline math $...$,
 * links, footnote refs [^id], #hashtags) into normalized `InlineNode[]`.
 */
export function parseInlineMarkdown(input: string, inheritedMarks: Mark[] = []): InlineNode[] {
  const out: InlineNode[] = [];
  let i = 0;

  const pushText = (txt: string) => {
    if (!txt) return;
    out.push(inheritedMarks.length > 0 ? { type: 'text', text: txt, marks: [...inheritedMarks] } : { type: 'text', text: txt });
  };

  while (i < input.length) {
    // Inline code
    if (input[i] === '`') {
      const dbl = input.startsWith('``', i);
      const delim = dbl ? '``' : '`';
      const end = input.indexOf(delim, i + delim.length);
      if (end !== -1) {
        const inner = input.slice(i + delim.length, end).trim();
        out.push({ type: 'text', text: inner, marks: [...inheritedMarks, { type: 'code' }] });
        i = end + delim.length;
        continue;
      }
    }

    // Inline math $...$
    if (input[i] === '$' && input[i + 1] !== '$' && input[i + 1] !== ' ') {
      const end = input.indexOf('$', i + 1);
      if (end !== -1 && end > i + 1) {
        const latex = input.slice(i + 1, end);
        if (!latex.includes('\n')) {
          out.push({ type: 'inlineMath', attrs: { latex } });
          i = end + 1;
          continue;
        }
      }
    }

    // Footnote ref [^id]
    if (input.startsWith('[^', i)) {
      const end = input.indexOf(']', i + 2);
      if (end !== -1) {
        const id = input.slice(i + 2, end).trim();
        if (id) {
          out.push({ type: 'footnoteRef', attrs: { id, label: id } });
          i = end + 1;
          continue;
        }
      }
    }

    // Link [label](url "title")
    if (input[i] === '[') {
      const close = input.indexOf('](', i + 1);
      if (close !== -1) {
        const closeParen = input.indexOf(')', close + 2);
        if (closeParen !== -1) {
          const label = input.slice(i + 1, close);
          const targetRaw = input.slice(close + 2, closeParen).trim();
          const m = targetRaw.match(/^(\S+)(?:\s+"([^"]*)")?$/);
          const href = m ? sanitizeUrl(m[1], 'link') : '';
          if (href) {
            const linkMark: Mark = { type: 'link', attrs: { href, ...(m?.[2] ? { title: m[2] } : {}) } };
            out.push(...parseInlineMarkdown(label, [...inheritedMarks, linkMark]));
            i = closeParen + 1;
            continue;
          }
        }
      }
    }

    // Bold **...**
    if (input.startsWith('**', i)) {
      const end = input.indexOf('**', i + 2);
      if (end !== -1) {
        out.push(...parseInlineMarkdown(input.slice(i + 2, end), [...inheritedMarks, { type: 'bold' }]));
        i = end + 2;
        continue;
      }
    }

    // Strikethrough ~~...~~
    if (input.startsWith('~~', i)) {
      const end = input.indexOf('~~', i + 2);
      if (end !== -1) {
        out.push(...parseInlineMarkdown(input.slice(i + 2, end), [...inheritedMarks, { type: 'strikethrough' }]));
        i = end + 2;
        continue;
      }
    }

    // Highlight ==...==
    if (input.startsWith('==', i)) {
      const end = input.indexOf('==', i + 2);
      if (end !== -1) {
        out.push(...parseInlineMarkdown(input.slice(i + 2, end), [...inheritedMarks, { type: 'highlight', attrs: { color: '#fef08a' } }]));
        i = end + 2;
        continue;
      }
    }

    // Italic *...*
    if (input[i] === '*' && input[i + 1] !== '*') {
      const end = input.indexOf('*', i + 1);
      if (end !== -1 && end > i + 1) {
        out.push(...parseInlineMarkdown(input.slice(i + 1, end), [...inheritedMarks, { type: 'italic' }]));
        i = end + 1;
        continue;
      }
    }

    // Simple HTML inline tags (<u>, <sup>, <sub>)
    const simpleTag = input.slice(i).match(/^<(u|sup|sub)>([\s\S]*?)<\/\1>/i);
    if (simpleTag) {
      const tag = simpleTag[1].toLowerCase();
      const mark: Mark = tag === 'u' ? { type: 'underline' } : tag === 'sup' ? { type: 'sup' } : { type: 'sub' };
      out.push(...parseInlineMarkdown(simpleTag[2], [...inheritedMarks, mark]));
      i += simpleTag[0].length;
      continue;
    }

    // Hashtag at word boundary
    if (input[i] === '#' && (i === 0 || /\s/.test(input[i - 1]))) {
      const m = input.slice(i).match(/^#([\p{L}\p{N}_-]+)/u);
      if (m) {
        out.push({ type: 'hashtag', attrs: { tag: m[1] } });
        i += m[0].length;
        continue;
      }
    }

    pushText(input[i]);
    i += 1;
  }

  return normalizeInlineNodes(out);
}

/**
 * Full Markdown (GFM + frontmatter + callouts + math + mermaid + footnotes) -> `AuthorlyDocument`.
 */
export function parseMarkdownToDocument(markdown: string): AuthorlyDocument {
  const { meta, body } = parseFrontmatter(markdown);
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const blocks: BlockNode[] = [];
  const footnotes: Record<string, BlockNode[]> = {};
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // Blank line
    if (!line.trim()) {
      i += 1;
      continue;
    }

    // Footnote definition [^id]: text
    const fnMatch = line.match(/^\[\^([^\]]+)\]:\s*(.*)$/);
    if (fnMatch) {
      footnotes[fnMatch[1]] = [
        { id: createNodeId('p'), type: 'paragraph', attrs: {}, content: parseInlineMarkdown(fnMatch[2]) },
      ];
      i += 1;
      continue;
    }

    // Fenced code or mermaid block
    const fenceMatch = line.match(/^(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      const fence = fenceMatch[1];
      const info = fenceMatch[2].trim();
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].startsWith(fence)) {
        bodyLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;

      const langRaw = info.split(/\s+/)[0] ?? '';
      if (langRaw.toLowerCase() === 'mermaid') {
        blocks.push({
          id: createNodeId('mmd'),
          type: 'mermaid',
          attrs: { code: bodyLines.join('\n'), theme: 'auto' },
        });
      } else {
        const titleMatch = info.match(/title="([^"]*)"/);
        const hlMatch = info.match(/\{([^}]+)\}/);
        blocks.push({
          id: createNodeId('cod'),
          type: 'code',
          attrs: {
            language: normalizeCodeLanguage(langRaw),
            code: bodyLines.join('\n'),
            ...(titleMatch ? { filename: titleMatch[1] } : {}),
            ...(hlMatch ? { highlightLines: hlMatch[1] } : {}),
            ...(info.includes('lineNumbers') ? { lineNumbers: true } : {}),
            ...(info.includes('wrap') ? { wrapLines: true } : {}),
            ...(info.includes('diff') ? { diff: true } : {}),
          },
        });
      }
      continue;
    }

    // Display math block $$...$$
    if (line.trim() === '$$') {
      const mathLines: string[] = [];
      i += 1;
      while (i < lines.length && lines[i].trim() !== '$$') {
        mathLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({
        id: createNodeId('mth'),
        type: 'math',
        attrs: { latex: mathLines.join('\n') },
      });
      continue;
    }

    // Heading (# - ######)
    const headingMatch = line.match(/^(#{1,6})\s+(.*)$/);
    if (headingMatch) {
      blocks.push({
        id: createNodeId('h'),
        type: 'heading',
        attrs: { level: clampHeadingLevel(headingMatch[1].length, 2) },
        content: parseInlineMarkdown(headingMatch[2].trim()),
      });
      i += 1;
      continue;
    }

    // Horizontal divider
    if (/^(?:---|\*\*\*|___)\s*$/.test(line.trim())) {
      blocks.push({ id: createNodeId('hr'), type: 'divider', attrs: { style: 'solid' } });
      i += 1;
      continue;
    }

    // Standalone image ![alt](url "caption")
    const imgMatch = line.trim().match(/^!\[([^\]]*)\]\((\S+)(?:\s+"([^"]*)")?\)$/);
    if (imgMatch) {
      const safeSrc = sanitizeUrl(imgMatch[2], 'image');
      if (safeSrc) {
        blocks.push({
          id: createNodeId('img'),
          type: 'image',
          attrs: {
            src: safeSrc,
            alt: imgMatch[1],
            align: 'center',
            ...(imgMatch[3] ? { caption: imgMatch[3] } : {}),
          },
        });
        i += 1;
        continue;
      }
    }

    // Blockquote or GitHub/Obsidian callout (> [!INFO] Optional Title)
    if (line.startsWith('>')) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].startsWith('>')) {
        qLines.push(lines[i].replace(/^>\s?/, ''));
        i += 1;
      }
      const calloutHeader = qLines[0]?.match(/^\[!([A-Z]+)\]\s*(.*)$/i);
      if (calloutHeader) {
        const type = CALLOUT_MAP[calloutHeader[1].toUpperCase()] ?? 'info';
        const title = calloutHeader[2].trim() || undefined;
        const innerDoc = parseMarkdownToDocument(qLines.slice(1).join('\n'));
        blocks.push({
          id: createNodeId('clt'),
          type: 'callout',
          attrs: { calloutType: type, ...(title ? { title } : {}) },
          children: innerDoc.blocks,
        });
      } else {
        const last = qLines[qLines.length - 1] ?? '';
        let citation: string | undefined;
        if (/^—\s+/.test(last)) {
          citation = last.replace(/^—\s+/, '').trim();
          qLines.pop();
        }
        const innerDoc = parseMarkdownToDocument(qLines.join('\n'));
        blocks.push({
          id: createNodeId('qt'),
          type: 'quote',
          attrs: { ...(citation ? { citation } : {}) },
          children: innerDoc.blocks,
        });
      }
      continue;
    }

    // GFM Table
    if (line.includes('|') && i + 1 < lines.length && /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1].trim())) {
      const parseRowCells = (raw: string) =>
        raw
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());

      const headerCells = parseRowCells(line);
      const sepCells = parseRowCells(lines[i + 1]);
      const aligns = sepCells.map((s) => {
        if (s.startsWith(':') && s.endsWith(':')) return 'center' as const;
        if (s.endsWith(':')) return 'right' as const;
        if (s.startsWith(':')) return 'left' as const;
        return undefined;
      });
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && lines[i].trim() !== '') {
        bodyRows.push(parseRowCells(lines[i]));
        i += 1;
      }
      const makeRow = (cells: string[], isHeader: boolean): BlockNode => ({
        id: createNodeId('tr'),
        type: 'tableRow',
        attrs: isHeader ? { header: true } : {},
        children: cells.map((cellText, ci) => ({
          id: createNodeId('tc'),
          type: 'tableCell',
          attrs: {
            ...(isHeader ? { header: true } : {}),
            ...(aligns[ci] ? { align: aligns[ci] } : {}),
          },
          children: [
            { id: createNodeId('p'), type: 'paragraph', attrs: {}, content: parseInlineMarkdown(cellText) },
          ],
        })),
      });
      blocks.push({
        id: createNodeId('tbl'),
        type: 'table',
        attrs: { hasHeaderRow: true },
        children: [makeRow(headerCells, true), ...bodyRows.map((r) => makeRow(r, false))],
      });
      continue;
    }

    // Lists (bullet, ordered, check)
    const listMatch = line.match(/^(\s*)(- \[[ xX]\] |[-*+] |\d+\. )(.*)$/);
    if (listMatch) {
      const detectType = (m: string): ListType =>
        /^-\s*\[[ xX]\]\s/.test(m) ? 'check' : /^\d+\.\s/.test(m) ? 'ordered' : 'bullet';
      const listType = detectType(listMatch[2]);
      const startNum = listType === 'ordered' ? Number(listMatch[2].match(/^(\d+)/)?.[1] ?? 1) : undefined;
      const items: BlockNode[] = [];

      while (i < lines.length) {
        const lm = lines[i].match(/^(\s*)(- \[[ xX]\] |[-*+] |\d+\. )(.*)$/);
        if (!lm) break;
        const itemType = detectType(lm[2]);
        if (lm[1].length === listMatch[1].length && itemType !== listType) break;
        const checked = itemType === 'check' ? /\[[xX]\]/.test(lm[2]) : undefined;
        items.push({
          id: createNodeId('li'),
          type: 'listItem',
          attrs: listType === 'check' ? { checked: Boolean(checked) } : {},
          children: [
            { id: createNodeId('p'), type: 'paragraph', attrs: {}, content: parseInlineMarkdown(lm[3]) },
          ],
        });
        i += 1;
      }

      blocks.push({
        id: createNodeId('lst'),
        type: 'list',
        attrs: {
          listType,
          ...(listType === 'ordered' && startNum && startNum !== 1 ? { start: startNum } : {}),
        },
        children: items,
      });
      continue;
    }

    // Paragraph (collect contiguous lines)
    const pLines: string[] = [];
    while (i < lines.length && lines[i].trim() !== '' && !/^(#{1,6}\s|>|`{3}|~{3}|\$\$|---|\*\*\*|___|- \[[ xX]\] |[-*+] |\d+\. )/.test(lines[i])) {
      pLines.push(lines[i]);
      i += 1;
    }
    blocks.push({
      id: createNodeId('p'),
      type: 'paragraph',
      attrs: {},
      content: parseInlineMarkdown(pLines.join('\n')),
    });
  }

  return normalizeDocument({
    schemaVersion: 2,
    ...(Object.keys(meta).length > 0 ? { meta } : {}),
    blocks,
    ...(Object.keys(footnotes).length > 0 ? { footnotes } : {}),
  });
}
