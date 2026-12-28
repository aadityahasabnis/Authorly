import { cloneBlockWithNewIds } from '../model/traversal';
import { validateDocument } from '../model/schema';
import type { AuthorlyDocument, BlockNode, InlineNode } from '../model/types';
import { parseMarkdownToDocument } from '../../markdown/parser';
import { parseHtmlToDocument } from './html-parser';
import { serializeDocumentToHtml } from './html-emitter';
import { sanitizeHtml } from './sanitize-browser';

export const AUTHORLY_CLIPBOARD_MIME = 'application/x-authorly+json';

export interface AuthorlyClipboardPayload {
  version: 2;
  blocks: BlockNode[];
}

function inlinePlainText(nodes?: InlineNode[]): string {
  if (!nodes) return '';
  return nodes
    .map((n) => {
      switch (n.type) {
        case 'text':
          return n.text;
        case 'hardBreak':
          return '\n';
        case 'hashtag':
          return `#${n.attrs.tag}`;
        case 'mention':
          return `@${n.attrs.label}`;
        case 'emoji':
          return n.attrs.char;
        case 'inlineMath':
          return `$${n.attrs.latex}$`;
        case 'date':
          return n.attrs.iso;
        case 'time':
          return `${n.attrs.hour}:${String(n.attrs.minute).padStart(2, '0')} ${n.attrs.period}`;
        case 'footnoteRef':
          return `[^${n.attrs.id}]`;
      }
    })
    .join('');
}

/**
 * Recursively extracts readable plain text (TSV for tables, fenced blocks for code,
 * list markers for bullet/ordered/checklists, `> ` for quotes) from any BlockNode tree.
 */
export function extractBlocksPlainText(blocks: BlockNode[], listDepth = 0): string {
  const indent = '  '.repeat(listDepth);
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'paragraph':
        case 'heading':
          return inlinePlainText(b.content);
        case 'code': {
          const lang = String(b.attrs.language ?? '');
          return `\`\`\`${lang}\n${String(b.attrs.code ?? '')}\n\`\`\``;
        }
        case 'divider':
          return '---';
        case 'math':
          return `$$\n${String(b.attrs.latex ?? '')}\n$$`;
        case 'mermaid':
          return `\`\`\`mermaid\n${String(b.attrs.code ?? '')}\n\`\`\``;
        case 'image':
          return String(b.attrs.alt ?? b.attrs.caption ?? b.attrs.src ?? '');
        case 'video':
          return String(b.attrs.caption ?? b.attrs.src ?? '');
        case 'linkPreview':
          return String(b.attrs.title ? `${b.attrs.title} (${b.attrs.url ?? ''})` : b.attrs.url ?? '');
        case 'list': {
          const lt = b.attrs.listType === 'ordered' ? 'ordered' : b.attrs.listType === 'check' ? 'check' : 'bullet';
          const start = typeof b.attrs.start === 'number' ? b.attrs.start : 1;
          return (b.children ?? [])
            .map((li, idx) => {
              const marker =
                lt === 'ordered'
                  ? `${start + idx}. `
                  : lt === 'check'
                    ? `[${li.attrs.checked ? 'x' : ' '}] `
                    : '- ';
              const children = li.children ?? [];
              const first = children[0] ? extractBlocksPlainText([children[0]], listDepth) : '';
              const rest = children.slice(1).map((c) => extractBlocksPlainText([c], listDepth + 1)).join('\n');
              return `${indent}${marker}${first}${rest ? `\n${rest}` : ''}`;
            })
            .join('\n');
        }
        case 'quote':
          return extractBlocksPlainText(b.children ?? [], listDepth)
            .split('\n')
            .map((l) => `> ${l}`)
            .join('\n');
        case 'callout': {
          const title = String(b.attrs.title ?? '').trim();
          const body = extractBlocksPlainText(b.children ?? [], listDepth);
          return title ? `${title}\n${body}` : body;
        }
        case 'accordion':
        case 'toggleHeading': {
          const title = String(b.attrs.title ?? '').trim();
          const body = extractBlocksPlainText(b.children ?? [], listDepth);
          return title ? `${title}\n${body}` : body;
        }
        case 'table':
          return (b.children ?? [])
            .map((row) =>
              (row.children ?? [])
                .map((cell) => extractBlocksPlainText(cell.children ?? [], 0).replace(/\n+/g, ' '))
                .join('\t')
            )
            .join('\n');
        case 'columns':
          return (b.children ?? [])
            .map((col) => extractBlocksPlainText(col.children ?? [], listDepth))
            .join('\n\n');
        default:
          return b.content ? inlinePlainText(b.content) : extractBlocksPlainText(b.children ?? [], listDepth);
      }
    })
    .filter((s) => s.length > 0)
    .join('\n\n');
}

export function writeBlocksToClipboard(dataTransfer: DataTransfer, blocks: BlockNode[]): void {
  const payload: AuthorlyClipboardPayload = { version: 2, blocks };
  const doc: AuthorlyDocument = { schemaVersion: 2, blocks };
  const html = serializeDocumentToHtml(doc, { mode: 'roundtrip' });
  const text = extractBlocksPlainText(blocks);

  dataTransfer.setData(AUTHORLY_CLIPBOARD_MIME, JSON.stringify(payload));
  dataTransfer.setData('text/html', html);
  dataTransfer.setData('text/plain', text);
}

/**
 * Cleans Microsoft Word / Google Docs paste noise safely via DOM traversal
 * (NEVER destroys `<pre><code>` indentation with global whitespace regexes!).
 */
export function cleanPastedHtml(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof DOMParser === 'undefined') {
    return sanitizeHtml(rawHtml);
  }
  const withoutComments = rawHtml.replace(/<!--(?:Start|End)Fragment-->/g, '');
  const safe = sanitizeHtml(withoutComments);
  const dom = new DOMParser().parseFromString(safe, 'text/html');

  // Unwrap Google Docs `<b id="docs-internal-guid-..." style="font-weight:normal">`
  for (const b of Array.from(dom.body.querySelectorAll('b[id^="docs-internal-guid-"]'))) {
    b.replaceWith(...Array.from(b.childNodes));
  }

  // Strip Word/Docs empty wrapper spans & fonts without touching <pre>/<code> whitespace
  for (const el of Array.from(dom.body.querySelectorAll('span, font'))) {
    if (el.closest('pre, code')) continue;
    const style = el.getAttribute('style') ?? '';
    if (
      (!style && el.attributes.length === 0) ||
      (!el.getAttribute('data-authorly-comment-id') &&
        !el.hasAttribute('data-authorly-hashtag') &&
        !el.hasAttribute('data-authorly-mention-id') &&
        !el.hasAttribute('data-authorly-emoji-shortcode') &&
        !el.hasAttribute('data-authorly-inline-math') &&
        !/color|background|font-family|font-size/i.test(style))
    ) {
      el.replaceWith(...Array.from(el.childNodes));
    }
  }

  return dom.body.innerHTML;
}

/**
 * Detects plain text that looks like Markdown (headings, lists, checklists, quotes,
 * fenced code, GFM tables, dividers, math, or inline formatted lines).
 */
export function looksLikeMarkdown(text: string): boolean {
  if (!text || !text.trim()) return false;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.some((l) => /^(#{1,6}\s|```|~~~|>\s|[-*+]\s|\d+\.\s|[-*+]\s\[[ xX]\]\s|\[[ xX]\]\s|---\s*$|\$\$\s*$)/.test(l))) {
    return true;
  }
  if (lines.length >= 2 && /^\|.+\|\s*$/.test(lines[0]) && /^\|[\s:-]+\|\s*$/.test(lines[1])) {
    return true;
  }
  return /(\*\*[^*\n]+\*\*|~~[^~\n]+~~|==[^=\n]+==|`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^)\s]+\))/.test(text);
}

/**
 * Reads clipboard data in lossless priority order:
 * 1. `application/x-authorly+json` (exact BlockNode v2 clone with fresh IDs!)
 * 2. Sanitized structured `text/html`
 * 3. Markdown auto-parse via `parseMarkdownToDocument`
 * 4. Plain text split cleanly into paragraphs (fresh IDs!)
 */
export function readBlocksFromClipboard(dataTransfer: DataTransfer): BlockNode[] {
  const custom = dataTransfer.getData(AUTHORLY_CLIPBOARD_MIME);
  if (custom) {
    try {
      const parsed = JSON.parse(custom) as AuthorlyClipboardPayload;
      if (parsed && parsed.version === 2 && Array.isArray(parsed.blocks)) {
        const errors = validateDocument({ schemaVersion: 2, blocks: parsed.blocks });
        if (errors.length === 0) {
          return parsed.blocks.map((b) => cloneBlockWithNewIds(b));
        }
      }
    } catch {
      // fall through to HTML / Markdown / plain text
    }
  }

  const html = dataTransfer.getData('text/html');
  if (html && html.trim()) {
    const cleaned = cleanPastedHtml(html);
    if (cleaned.trim()) {
      const blocks = parseHtmlToDocument(cleaned).blocks;
      if (blocks.length > 0) return blocks;
    }
  }

  const text = dataTransfer.getData('text/plain');
  if (text && text.length > 0) {
    if (looksLikeMarkdown(text)) {
      const parsed = parseMarkdownToDocument(text).blocks;
      if (parsed.length > 0) return parsed;
    }
    const normalized = text.replace(/\r\n?/g, '\n');
    const chunks = normalized.includes('\n\n') ? normalized.split(/\n{2,}/) : normalized.split('\n');
    return chunks.map((chunk, i) => ({
      id: `pst_${Date.now().toString(36)}_${i}_${Math.random().toString(36).slice(2, 6)}`,
      type: 'paragraph',
      attrs: {},
      content: chunk.length > 0 ? [{ type: 'text', text: chunk }] : [],
    }));
  }

  return [];
}
