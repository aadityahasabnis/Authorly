import { assignHeadingIds } from '../model/ids';
import { getBlockPlainText } from '../model/metrics';
import type {
  AuthorlyDocument,
  BlockNode,
  CalloutType,
  DateTokenNode,
  InlineNode,
  Mark,
  TimeTokenNode,
} from '../model/types';
import { escapeAttr, escapeHtml, highlightCodeToHtml } from '../../syntax/prism-engine';
import { getCodeLanguageLabel, getCodeLanguageSpec } from '../../syntax/languages';
import {
  resolveVideoEmbed,
  SAFE_IFRAME_REFERRER,
  SAFE_IFRAME_SANDBOX,
  sanitizeUrl,
} from './sanitize-shared';

export interface SerializeHtmlOptions {
  /**
   * - `publish`: clean, reader-ready semantic HTML (minimal data-* markers, syntax-highlighted code,
   *              disabled checkboxes, omits empty placeholder media blocks).
   * - `roundtrip`: preserves exact lossless `data-authorly-*` metadata & block IDs for lossless reload.
   */
  mode?: 'publish' | 'roundtrip';
  enableHeadingIds?: boolean;
  enableSyntaxHighlighting?: boolean;
  enableCodeCopy?: boolean;
}

/**
 * Single source of truth for Callout SVG markup (Lucide-aligned, clean 18×18 stroke icons).
 */
export const CALLOUT_ICON_SVGS: Record<CalloutType, string> = {
  info: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  note: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>',
  tip: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"/></svg>',
  success: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/></svg>',
  warning: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  error: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>',
};

export const CHEVRON_SVG =
  '<svg class="authorly-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

export function formatDateToken(node: DateTokenNode): string {
  const match = node.attrs.iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return node.attrs.iso;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(year, month, day);
  if (Number.isNaN(date.getTime())) return node.attrs.iso;

  const locale = node.attrs.locale || undefined;
  switch (node.attrs.format) {
    case 'iso':
      return node.attrs.iso;
    case 'short':
      return new Intl.DateTimeFormat(locale, { month: 'numeric', day: 'numeric', year: '2-digit' }).format(date);
    case 'long':
      return new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', year: 'numeric' }).format(date);
    case 'relative': {
      const today = new Date();
      const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
      const targetUtc = Date.UTC(year, month, day);
      const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000);
      if (diffDays === 0) return 'Today';
      if (diffDays === 1) return 'Tomorrow';
      if (diffDays === -1) return 'Yesterday';
      if (diffDays > 1 && diffDays <= 30) return `In ${diffDays} days`;
      if (diffDays < -1 && diffDays >= -30) return `${Math.abs(diffDays)} days ago`;
      return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
    }
    case 'medium':
    default:
      return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
  }
}

export function formatTimeToken(node: TimeTokenNode): string {
  const { hour, minute, period, timezone, format } = node.attrs;
  const mm = String(minute).padStart(2, '0');
  if (format === '24h') {
    const h24 = period === 'PM' ? (hour === 12 ? 12 : hour + 12) : hour === 12 ? 0 : hour;
    return `${String(h24).padStart(2, '0')}:${mm} ${timezone}`;
  }
  return `${hour}:${mm} ${period} ${timezone}`;
}

function wrapWithMark(html: string, mark: Mark): string {
  switch (mark.type) {
    case 'bold':
      return `<strong>${html}</strong>`;
    case 'italic':
      return `<em>${html}</em>`;
    case 'underline':
      return `<u>${html}</u>`;
    case 'strikethrough':
      return `<s>${html}</s>`;
    case 'code':
      return `<code class="authorly-inline-code">${html}</code>`;
    case 'sup':
      return `<sup>${html}</sup>`;
    case 'sub':
      return `<sub>${html}</sub>`;
    case 'link': {
      const safeHref = sanitizeUrl(mark.attrs.href, 'link');
      if (!safeHref) return html;
      const target = mark.attrs.target === '_blank' ? ' target="_blank" rel="noopener noreferrer"' : '';
      const title = mark.attrs.title ? ` title="${escapeAttr(mark.attrs.title)}"` : '';
      return `<a href="${escapeAttr(safeHref)}"${target}${title}>${html}</a>`;
    }
    case 'highlight':
      return `<mark style="background-color: ${escapeAttr(mark.attrs.color)}">${html}</mark>`;
    case 'textColor':
      return `<span style="color: ${escapeAttr(mark.attrs.color)}">${html}</span>`;
    case 'fontFamily':
      return `<span style="font-family: ${escapeAttr(mark.attrs.family)}">${html}</span>`;
    case 'fontSize':
      return `<span style="font-size: ${escapeAttr(mark.attrs.size)}">${html}</span>`;
    case 'comment':
      return `<span class="authorly-comment-mark" data-authorly-comment-id="${escapeAttr(mark.attrs.threadId)}"${mark.attrs.resolved ? ' data-authorly-resolved="true"' : ''}>${html}</span>`;
    case 'suggestion':
      return `<span class="authorly-suggestion-mark authorly-suggestion-${escapeAttr(mark.attrs.kind)}" data-authorly-suggestion-id="${escapeAttr(mark.attrs.id)}">${html}</span>`;
  }
}

export function serializeInlineToHtml(nodes?: InlineNode[]): string {
  if (!nodes || nodes.length === 0) return '';
  return nodes
    .map((node) => {
      switch (node.type) {
        case 'text': {
          let html = escapeHtml(node.text);
          if (node.marks && node.marks.length > 0) {
            for (const mark of node.marks) {
              html = wrapWithMark(html, mark);
            }
          }
          return html;
        }
        case 'hardBreak':
          return '<br>';
        case 'inlineMath':
          return `<span class="authorly-inline-math" data-authorly-inline-math="${escapeAttr(node.attrs.latex)}">$${escapeHtml(node.attrs.latex)}$</span>`;
        case 'footnoteRef': {
          const label = node.attrs.label ?? node.attrs.id;
          return `<sup class="authorly-footnote-ref" data-authorly-footnote-id="${escapeAttr(node.attrs.id)}"><a href="#fn-${escapeAttr(node.attrs.id)}" id="fnref-${escapeAttr(node.attrs.id)}">${escapeHtml(label)}</a></sup>`;
        }
        case 'date':
          return `<time class="authorly-date-chip" datetime="${escapeAttr(node.attrs.iso)}" data-authorly-date="${escapeAttr(node.attrs.iso)}" data-authorly-format="${escapeAttr(node.attrs.format)}"${node.attrs.locale ? ` data-authorly-locale="${escapeAttr(node.attrs.locale)}"` : ''}>${escapeHtml(formatDateToken(node))}</time>`;
        case 'time':
          return `<time class="authorly-time-chip" data-authorly-time="true" data-authorly-hour="${node.attrs.hour}" data-authorly-minute="${node.attrs.minute}" data-authorly-period="${escapeAttr(node.attrs.period)}" data-authorly-timezone="${escapeAttr(node.attrs.timezone)}"${node.attrs.format ? ` data-authorly-format="${escapeAttr(node.attrs.format)}"` : ''}>${escapeHtml(formatTimeToken(node))}</time>`;
        case 'hashtag':
          return `<span class="authorly-hashtag" data-authorly-hashtag="${escapeAttr(node.attrs.tag)}">#${escapeHtml(node.attrs.tag)}</span>`;
        case 'mention': {
          const safeHref = node.attrs.href ? sanitizeUrl(node.attrs.href, 'link') : '';
          const inner = `@${escapeHtml(node.attrs.label)}`;
          if (safeHref) {
            return `<a class="authorly-mention" href="${escapeAttr(safeHref)}" data-authorly-mention-id="${escapeAttr(node.attrs.id)}" data-authorly-mention-label="${escapeAttr(node.attrs.label)}">${inner}</a>`;
          }
          return `<span class="authorly-mention" data-authorly-mention-id="${escapeAttr(node.attrs.id)}" data-authorly-mention-label="${escapeAttr(node.attrs.label)}">${inner}</span>`;
        }
        case 'emoji':
          return `<span class="authorly-emoji" data-authorly-emoji-shortcode="${escapeAttr(node.attrs.shortcode)}" role="img" aria-label="${escapeAttr(node.attrs.shortcode)}">${escapeHtml(node.attrs.char)}</span>`;
      }
    })
    .join('');
}

function collectHeadingIdMap(doc: AuthorlyDocument): Map<string, string> {
  const entries: Array<{ blockId: string; level: number; text: string; id?: string }> = [];
  const visit = (blocks: BlockNode[]) => {
    for (const block of blocks) {
      if (block.type === 'heading' || block.type === 'toggleHeading') {
        const level = Math.min(6, Math.max(1, Number(block.attrs.level) || 2));
        const text =
          block.type === 'toggleHeading'
            ? String(block.attrs.title ?? '')
            : getBlockPlainText(block);
        entries.push({
          blockId: block.id,
          level,
          text,
          id: typeof block.attrs.slug === 'string' ? block.attrs.slug : undefined,
        });
      }
      if (block.children) visit(block.children);
    }
  };
  visit(doc.blocks);
  const assigned = assignHeadingIds(entries);
  const map = new Map<string, string>();
  for (const item of assigned) {
    map.set(item.blockId, item.id);
  }
  return map;
}

function styleAttr(styles: Array<[string, string | undefined]>): string {
  const parts = styles
    .filter((entry): entry is [string, string] => Boolean(entry[1]))
    .map(([k, v]) => `${k}: ${v}`);
  return parts.length > 0 ? ` style="${escapeAttr(parts.join('; '))}"` : '';
}

function blockIdAttr(id: string, mode: 'publish' | 'roundtrip'): string {
  return mode === 'roundtrip' ? ` data-authorly-id="${escapeAttr(id)}"` : '';
}

function serializeBlock(
  block: BlockNode,
  opts: Required<SerializeHtmlOptions>,
  headingIds: Map<string, string>
): string {
  const mode = opts.mode;
  const idAttr = blockIdAttr(block.id, mode);
  const rtType = (t: string) => (mode === 'roundtrip' ? ` data-authorly-block="${escapeAttr(t)}"` : '');
  const renderChildren = () =>
    (block.children ?? []).map((child) => serializeBlock(child, opts, headingIds)).join('\n');

  switch (block.type) {
    case 'paragraph': {
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : undefined;
      const variant = typeof block.attrs.variant === 'string' && block.attrs.variant !== 'default' ? block.attrs.variant : undefined;
      const tint = typeof block.attrs.tint === 'string' ? block.attrs.tint : undefined;
      const classes = ['authorly-p'];
      if (variant) classes.push(`authorly-p-${variant}`);
      const attrs =
        `${idAttr}${rtType('paragraph')}` +
        ` class="${classes.join(' ')}"` +
        (align ? ` data-authorly-align="${escapeAttr(align)}"` : '') +
        (variant ? ` data-authorly-variant="${escapeAttr(variant)}"` : '') +
        (tint ? ` data-authorly-tint="${escapeAttr(tint)}"` : '') +
        styleAttr([['text-align', align], ['background-color', tint]]);
      return `<p${attrs}>${serializeInlineToHtml(block.content)}</p>`;
    }

    case 'heading': {
      const level = Math.min(6, Math.max(1, Number(block.attrs.level) || 2));
      const tag = `h${level}`;
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : undefined;
      const slug = opts.enableHeadingIds ? headingIds.get(block.id) : undefined;
      const attrs =
        `${idAttr}${rtType('heading')}` +
        (slug ? ` id="${escapeAttr(slug)}"` : '') +
        ` class="authorly-h authorly-h${level}"` +
        (align ? ` data-authorly-align="${escapeAttr(align)}"` : '') +
        styleAttr([['text-align', align]]);
      return `<${tag}${attrs}>${serializeInlineToHtml(block.content)}</${tag}>`;
    }

    case 'toggleHeading': {
      const level = Math.min(6, Math.max(1, Number(block.attrs.level) || 2));
      const title = String(block.attrs.title ?? '');
      const open = block.attrs.open ? ' open' : '';
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : undefined;
      const slug = opts.enableHeadingIds ? headingIds.get(block.id) : undefined;
      return (
        `<details${idAttr} data-authorly-block="toggleHeading" data-authorly-level="${level}"` +
        (slug ? ` id="${escapeAttr(slug)}"` : '') +
        (align ? ` data-authorly-align="${escapeAttr(align)}"` : '') +
        ` class="authorly-toggle-heading authorly-toggle-h${level}"${styleAttr([['text-align', align]])}${open}>` +
        `<summary class="authorly-toggle-heading-summary"><span class="authorly-toggle-heading-text">${escapeHtml(title)}</span>${CHEVRON_SVG}</summary>` +
        `<div class="authorly-toggle-heading-body">${renderChildren()}</div>` +
        `</details>`
      );
    }

    case 'quote': {
      const variant = typeof block.attrs.variant === 'string' && block.attrs.variant !== 'default' ? block.attrs.variant : undefined;
      const citation = typeof block.attrs.citation === 'string' && block.attrs.citation.trim() ? block.attrs.citation.trim() : undefined;
      const citationUrl = typeof block.attrs.citationUrl === 'string' ? sanitizeUrl(block.attrs.citationUrl, 'link') : '';
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : undefined;
      const classes = ['authorly-quote'];
      if (variant) classes.push(`authorly-quote-${variant}`);
      const citeHtml = citation
        ? `<cite class="authorly-quote-citation">${
            citationUrl ? `<a href="${escapeAttr(citationUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(citation)}</a>` : escapeHtml(citation)
          }</cite>`
        : '';
      return (
        `<blockquote${idAttr}${rtType('quote')} class="${classes.join(' ')}"` +
        (align ? ` data-authorly-align="${escapeAttr(align)}"` : '') +
        (variant ? ` data-authorly-variant="${escapeAttr(variant)}"` : '') +
        (citation ? ` data-authorly-citation="${escapeAttr(citation)}"` : '') +
        (citationUrl ? ` data-authorly-citation-url="${escapeAttr(citationUrl)}"` : '') +
        styleAttr([['text-align', align]]) +
        `>${renderChildren()}${citeHtml}</blockquote>`
      );
    }

    case 'list': {
      const listType = block.attrs.listType === 'ordered' ? 'ordered' : block.attrs.listType === 'check' ? 'check' : 'bullet';
      const tag = listType === 'ordered' ? 'ol' : 'ul';
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : undefined;
      const start = listType === 'ordered' && typeof block.attrs.start === 'number' && block.attrs.start !== 1 ? ` start="${block.attrs.start}"` : '';
      const itemsHtml = (block.children ?? [])
        .map((item) => {
          const checked = Boolean(item.attrs.checked);
          const itemId = blockIdAttr(item.id, mode);
          const itemAlign = typeof item.attrs.align === 'string' ? item.attrs.align : undefined;
          const itemAlignAttrs =
            (itemAlign ? ` data-authorly-align="${escapeAttr(itemAlign)}"` : '') +
            styleAttr([['text-align', itemAlign]]);
          const inner = (item.children ?? []).map((child) => serializeBlock(child, opts, headingIds)).join('');
          if (listType === 'check') {
            const disabled = mode === 'publish' ? ' disabled' : '';
            const checkedAttr = checked ? ' checked' : '';
            return `<li${itemId} class="authorly-checklist-item${checked ? ' authorly-checked' : ''}" data-authorly-checked="${checked ? 'true' : 'false'}"${itemAlignAttrs}><input type="checkbox"${checkedAttr}${disabled} aria-label="Task item"><div class="authorly-checklist-body">${inner}</div></li>`;
          }
          return `<li${itemId} class="authorly-list-item"${itemAlignAttrs}>${inner}</li>`;
        })
        .join('\n');
      return `<${tag}${idAttr} data-authorly-block="list" data-authorly-list-type="${listType}"${align ? ` data-authorly-align="${escapeAttr(align)}"` : ''} class="authorly-list authorly-list-${listType}"${styleAttr([['text-align', align]])}${start}>\n${itemsHtml}\n</${tag}>`;
    }

    case 'code': {
      const spec = getCodeLanguageSpec(typeof block.attrs.language === 'string' ? block.attrs.language : 'plaintext');
      const code = typeof block.attrs.code === 'string' ? block.attrs.code : '';
      const filename = typeof block.attrs.filename === 'string' && block.attrs.filename.trim() ? block.attrs.filename.trim() : undefined;
      const lineNumbers = Boolean(block.attrs.lineNumbers);
      const wrapLines = Boolean(block.attrs.wrapLines);
      const highlightLines = typeof block.attrs.highlightLines === 'string' ? block.attrs.highlightLines.trim() : undefined;
      const diff = Boolean(block.attrs.diff);

      const codeBody = opts.enableSyntaxHighlighting
        ? highlightCodeToHtml(code, spec.id, { highlightLines, diff, lineNumbers })
        : escapeHtml(code);

      const headerLabel = filename ? `${filename}` : getCodeLanguageLabel(spec.id);
      const copyBtn = opts.enableCodeCopy
        ? `<button type="button" class="authorly-code-copy" data-authorly-copy="code" aria-label="Copy code">Copy</button>`
        : '';

      if (mode === 'roundtrip') {
        return (
          `<pre${idAttr} data-authorly-block="code" data-authorly-language="${escapeAttr(spec.id)}"` +
          (filename ? ` data-authorly-filename="${escapeAttr(filename)}"` : '') +
          (lineNumbers ? ' data-authorly-line-numbers="true"' : '') +
          (wrapLines ? ' data-authorly-wrap-lines="true"' : '') +
          (highlightLines ? ` data-authorly-highlight-lines="${escapeAttr(highlightLines)}"` : '') +
          (diff ? ' data-authorly-diff="true"' : '') +
          ` class="authorly-code-pre"><code class="language-${escapeAttr(spec.id)}">${escapeHtml(code)}</code></pre>`
        );
      }

      const wrapClass = wrapLines ? ' authorly-code-wrap' : '';
      return (
        `<figure${idAttr} data-authorly-block="code" data-authorly-language="${escapeAttr(spec.id)}"` +
        (filename ? ` data-authorly-filename="${escapeAttr(filename)}"` : '') +
        (lineNumbers ? ' data-authorly-line-numbers="true"' : '') +
        (wrapLines ? ' data-authorly-wrap-lines="true"' : '') +
        (highlightLines ? ` data-authorly-highlight-lines="${escapeAttr(highlightLines)}"` : '') +
        (diff ? ' data-authorly-diff="true"' : '') +
        ` class="authorly-code-card${wrapClass}">` +
        `<div class="authorly-code-header">` +
        `<span class="authorly-code-label">${escapeHtml(headerLabel)}</span>` +
        (filename ? `<span class="authorly-code-lang-pill">${escapeHtml(getCodeLanguageLabel(spec.id))}</span>` : '') +
        copyBtn +
        `</div>` +
        `<pre class="authorly-code-pre" tabindex="0" data-authorly-language="${escapeAttr(spec.id)}"><code class="language-${escapeAttr(spec.id)}">${codeBody}</code></pre>` +
        `</figure>`
      );
    }

    case 'callout': {
      const validTypes: CalloutType[] = ['info', 'note', 'tip', 'success', 'warning', 'error'];
      const calloutType = validTypes.includes(block.attrs.calloutType as CalloutType)
        ? (block.attrs.calloutType as CalloutType)
        : 'info';
      const title = typeof block.attrs.title === 'string' && block.attrs.title.trim() ? block.attrs.title.trim() : undefined;
      const customIcon = typeof block.attrs.icon === 'string' && block.attrs.icon.trim() ? block.attrs.icon.trim() : undefined;
      const accent = typeof block.attrs.accentColor === 'string' ? block.attrs.accentColor : undefined;
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : undefined;
      const iconHtml = customIcon ? escapeHtml(customIcon) : CALLOUT_ICON_SVGS[calloutType];
      const titleHtml = title ? `<div class="authorly-callout-title" data-authorly-callout-title="true">${escapeHtml(title)}</div>` : '';
      return (
        `<aside${idAttr} role="note" data-authorly-block="callout" data-authorly-callout-type="${calloutType}"` +
        (title ? ` data-authorly-title="${escapeAttr(title)}"` : '') +
        (customIcon ? ` data-authorly-icon="${escapeAttr(customIcon)}"` : '') +
        (align ? ` data-authorly-align="${escapeAttr(align)}"` : '') +
        ` class="authorly-callout authorly-callout-${calloutType}"` +
        styleAttr([['border-left-color', accent], ['text-align', align]]) +
        `>` +
        `<span class="authorly-callout-icon" aria-hidden="true">${iconHtml}</span>` +
        `<div class="authorly-callout-content">${titleHtml}<div class="authorly-callout-body">${renderChildren()}</div></div>` +
        `</aside>`
      );
    }

    case 'accordion': {
      const title = String(block.attrs.title ?? 'Accordion');
      const open = block.attrs.open ? ' open' : '';
      const variant = typeof block.attrs.variant === 'string' && block.attrs.variant !== 'default' ? ` authorly-accordion-${block.attrs.variant}` : '';
      const group = typeof block.attrs.group === 'string' ? ` data-authorly-group="${escapeAttr(block.attrs.group)}"` : '';
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : undefined;
      return (
        `<details${idAttr} data-authorly-block="accordion" class="authorly-accordion${variant}"${group}${align ? ` data-authorly-align="${escapeAttr(align)}"` : ''}${styleAttr([['text-align', align]])}${open}>` +
        `<summary class="authorly-accordion-summary"><span class="authorly-accordion-title">${escapeHtml(title)}</span>${CHEVRON_SVG}</summary>` +
        `<div class="authorly-accordion-body">${renderChildren()}</div>` +
        `</details>`
      );
    }

    case 'table': {
      const caption = typeof block.attrs.caption === 'string' && block.attrs.caption.trim() ? `<caption>${escapeHtml(block.attrs.caption.trim())}</caption>` : '';
      const hasHeaderRow = block.attrs.hasHeaderRow !== false;
      const striped = block.attrs.striped ? ' authorly-table-striped' : '';
      const rows = block.children ?? [];
      const renderRow = (row: BlockNode, isHeader: boolean) => {
        const cells = (row.children ?? [])
          .map((cell) => {
            const cellTag = isHeader || cell.attrs.header ? 'th' : 'td';
            const colSpan = typeof cell.attrs.colSpan === 'number' && cell.attrs.colSpan > 1 ? ` colspan="${cell.attrs.colSpan}"` : '';
            const rowSpan = typeof cell.attrs.rowSpan === 'number' && cell.attrs.rowSpan > 1 ? ` rowspan="${cell.attrs.rowSpan}"` : '';
            const scope = cellTag === 'th' ? ` scope="${isHeader ? 'col' : 'row'}"` : '';
            const align = typeof cell.attrs.align === 'string' ? cell.attrs.align : undefined;
            const bgColor = typeof cell.attrs.bgColor === 'string' ? cell.attrs.bgColor : undefined;
            const valign = typeof cell.attrs.valign === 'string' ? cell.attrs.valign : undefined;
            const inner = (cell.children ?? []).map((c) => serializeBlock(c, opts, headingIds)).join('');
            return `<${cellTag}${blockIdAttr(cell.id, mode)}${scope}${colSpan}${rowSpan}${styleAttr([['text-align', align], ['background-color', bgColor], ['vertical-align', valign]])}>${inner}</${cellTag}>`;
          })
          .join('');
        return `<tr${blockIdAttr(row.id, mode)}>${cells}</tr>`;
      };

      const headerRows = hasHeaderRow && rows.length > 0 ? [rows[0]] : [];
      const bodyRows = hasHeaderRow && rows.length > 0 ? rows.slice(1) : rows;
      const thead = headerRows.length > 0 ? `<thead>${headerRows.map((r) => renderRow(r, true)).join('')}</thead>` : '';
      const tbody = bodyRows.length > 0 ? `<tbody>${bodyRows.map((r) => renderRow(r, false)).join('')}</tbody>` : '';
      return `<div${idAttr} data-authorly-block="table" class="authorly-table-scroll"><table class="authorly-table${striped}">${caption}${thead}${tbody}</table></div>`;
    }

    case 'columns': {
      const count = Math.min(4, Math.max(2, Number(block.attrs.count) || 2));
      const gap = typeof block.attrs.gap === 'string' ? block.attrs.gap : 'md';
      const stack = block.attrs.stackOnMobile !== false;
      const colsHtml = (block.children ?? [])
        .map((col) => {
          const w = typeof col.attrs.width === 'number' ? ` style="flex: 0 0 ${col.attrs.width}%"` : '';
          const inner = (col.children ?? []).map((c) => serializeBlock(c, opts, headingIds)).join('\n');
          return `<div${blockIdAttr(col.id, mode)} data-authorly-block="column" class="authorly-column"${w}>${inner}</div>`;
        })
        .join('\n');
      return `<div${idAttr} data-authorly-block="columns" data-authorly-columns="${count}" data-authorly-gap="${escapeAttr(gap)}" data-authorly-stack="${stack ? 'true' : 'false'}" class="authorly-columns authorly-columns-${count} authorly-gap-${escapeAttr(gap)}">${colsHtml}</div>`;
    }

    case 'divider': {
      const style = typeof block.attrs.style === 'string' ? block.attrs.style : 'solid';
      const label = typeof block.attrs.label === 'string' && block.attrs.label.trim() ? block.attrs.label.trim() : undefined;
      if (label) {
        return `<div${idAttr} data-authorly-block="divider" data-authorly-divider-style="${escapeAttr(style)}" data-authorly-divider-label="${escapeAttr(label)}" class="authorly-divider authorly-divider-${escapeAttr(style)} authorly-divider-labeled" role="separator"><span>${escapeHtml(label)}</span></div>`;
      }
      return `<hr${idAttr} data-authorly-block="divider" data-authorly-divider-style="${escapeAttr(style)}" class="authorly-divider authorly-divider-${escapeAttr(style)}">`;
    }

    case 'image': {
      const src = typeof block.attrs.src === 'string' ? sanitizeUrl(block.attrs.src, 'image') : '';
      if (!src && mode === 'publish') return '';
      const alt = typeof block.attrs.alt === 'string' ? block.attrs.alt : '';
      const caption = typeof block.attrs.caption === 'string' && block.attrs.caption.trim() ? block.attrs.caption.trim() : undefined;
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : 'center';
      const width = typeof block.attrs.width === 'number' && Number.isFinite(block.attrs.width) && block.attrs.width > 0 ? ` width="${Math.round(block.attrs.width)}"` : '';
      const height = typeof block.attrs.height === 'number' && Number.isFinite(block.attrs.height) && block.attrs.height > 0 ? ` height="${Math.round(block.attrs.height)}"` : '';
      const widthPercent = typeof block.attrs.widthPercent === 'number' && block.attrs.widthPercent < 100 ? `${Math.round(block.attrs.widthPercent)}%` : undefined;
      const srcset = typeof block.attrs.srcset === 'string' && block.attrs.srcset ? ` srcset="${escapeAttr(block.attrs.srcset)}"` : '';
      const sizes = typeof block.attrs.sizes === 'string' && block.attrs.sizes ? ` sizes="${escapeAttr(block.attrs.sizes)}"` : '';
      const href = typeof block.attrs.href === 'string' ? sanitizeUrl(block.attrs.href, 'link') : '';
      const imgTag = `<img src="${escapeAttr(src)}" alt="${escapeAttr(alt)}" loading="lazy" decoding="async"${width}${height}${srcset}${sizes}${styleAttr([['width', widthPercent]])}>`;
      const mediaHtml = href ? `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer">${imgTag}</a>` : imgTag;
      const captionHtml = caption ? `<figcaption>${escapeHtml(caption)}</figcaption>` : '';
      const publicId = typeof block.attrs.publicId === 'string' && mode === 'roundtrip' ? ` data-authorly-public-id="${escapeAttr(block.attrs.publicId)}"` : '';
      return `<figure${idAttr} data-authorly-block="image" data-authorly-align="${escapeAttr(align)}"${publicId} class="authorly-figure authorly-image-figure authorly-align-${escapeAttr(align)}">${mediaHtml}${captionHtml}</figure>`;
    }

    case 'video': {
      const rawSrc = typeof block.attrs.src === 'string' ? block.attrs.src : '';
      const resolved = resolveVideoEmbed(rawSrc);
      // NEVER render a giant 290px blank rectangle for an empty video in published HTML!
      if (!resolved && mode === 'publish') return '';
      if (!resolved) {
        return `<figure${idAttr} data-authorly-block="video" data-authorly-url="" class="authorly-figure authorly-video-figure"></figure>`;
      }
      const ratio = typeof block.attrs.aspectRatio === 'string' ? block.attrs.aspectRatio : '16:9';
      const cssRatio = ratio.replace(':', ' / ');
      const poster = typeof block.attrs.poster === 'string' ? sanitizeUrl(block.attrs.poster, 'image') : '';
      const caption = typeof block.attrs.caption === 'string' && block.attrs.caption.trim() ? `<figcaption>${escapeHtml(block.attrs.caption.trim())}</figcaption>` : '';
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : 'center';
      const media =
        resolved.kind === 'iframe'
          ? `<iframe src="${escapeAttr(resolved.src)}" title="Embedded video" sandbox="${SAFE_IFRAME_SANDBOX}" referrerpolicy="${SAFE_IFRAME_REFERRER}" loading="lazy" allowfullscreen></iframe>`
          : `<video src="${escapeAttr(resolved.src)}" preload="metadata"${block.attrs.controls !== false ? ' controls' : ''}${block.attrs.loop ? ' loop' : ''}${block.attrs.muted ? ' muted' : ''}${block.attrs.autoplay ? ' autoplay playsinline' : ''}${poster ? ` poster="${escapeAttr(poster)}"` : ''}></video>`;
      return `<figure${idAttr} data-authorly-block="video" data-authorly-url="${escapeAttr(rawSrc)}" data-authorly-aspect-ratio="${escapeAttr(ratio)}" data-authorly-align="${escapeAttr(align)}" class="authorly-figure authorly-video-figure authorly-align-${escapeAttr(align)}"><div class="authorly-video-frame" style="aspect-ratio: ${escapeAttr(cssRatio)}">${media}</div>${caption}</figure>`;
    }

    case 'linkPreview': {
      const url = typeof block.attrs.url === 'string' ? sanitizeUrl(block.attrs.url, 'link') : '';
      if (!url && mode === 'publish') return '';
      const layout = block.attrs.layout === 'compact' ? 'compact' : 'card';
      const title = typeof block.attrs.title === 'string' && block.attrs.title.trim() ? block.attrs.title.trim() : url;
      const desc = typeof block.attrs.description === 'string' && block.attrs.description.trim() ? block.attrs.description.trim() : '';
      const image = typeof block.attrs.image === 'string' ? sanitizeUrl(block.attrs.image, 'image') : '';
      const siteName = typeof block.attrs.siteName === 'string' && block.attrs.siteName.trim() ? block.attrs.siteName.trim() : '';
      const favicon = typeof block.attrs.favicon === 'string' ? sanitizeUrl(block.attrs.favicon, 'image') : '';
      const author = typeof block.attrs.author === 'string' ? block.attrs.author.trim() : '';
      const published = typeof block.attrs.publishedTime === 'string' ? block.attrs.publishedTime.trim() : '';

      // Uses <div> (never <h3>) so TOC outline is never polluted!
      const thumbHtml = image ? `<div class="authorly-lp-media"><img src="${escapeAttr(image)}" alt="" loading="lazy" decoding="async"></div>` : '';
      const favHtml = favicon ? `<img class="authorly-lp-favicon" src="${escapeAttr(favicon)}" alt="" loading="lazy">` : '';
      return (
        `<div${idAttr} data-authorly-block="linkPreview" data-authorly-url="${escapeAttr(url)}" data-authorly-layout="${layout}"` +
        (title ? ` data-authorly-title="${escapeAttr(title)}"` : '') +
        (desc ? ` data-authorly-description="${escapeAttr(desc)}"` : '') +
        (image ? ` data-authorly-image="${escapeAttr(image)}"` : '') +
        (siteName ? ` data-authorly-site-name="${escapeAttr(siteName)}"` : '') +
        (favicon ? ` data-authorly-favicon="${escapeAttr(favicon)}"` : '') +
        (author ? ` data-authorly-author="${escapeAttr(author)}"` : '') +
        (published ? ` data-authorly-published-time="${escapeAttr(published)}"` : '') +
        ` class="authorly-link-preview authorly-link-preview-${layout}">` +
        `<a class="authorly-lp-anchor" href="${escapeAttr(url)}" target="_blank" rel="noopener noreferrer">` +
        `<div class="authorly-lp-body">` +
        `<div class="authorly-lp-title">${escapeHtml(title)}</div>` +
        (desc ? `<p class="authorly-lp-desc">${escapeHtml(desc)}</p>` : '') +
        `<div class="authorly-lp-meta">${favHtml}<span>${escapeHtml(siteName || url)}</span></div>` +
        `</div>${thumbHtml}</a></div>`
      );
    }

    case 'excalidraw': {
      const imgUrl =
        (typeof block.attrs.imageUrl === 'string' ? sanitizeUrl(block.attrs.imageUrl, 'image') : '') ||
        (typeof block.attrs.imageDataUrl === 'string' ? sanitizeUrl(block.attrs.imageDataUrl, 'image') : '');
      const caption = typeof block.attrs.caption === 'string' && block.attrs.caption.trim() ? `<figcaption>${escapeHtml(block.attrs.caption.trim())}</figcaption>` : '';
      if (!imgUrl && mode === 'publish') return '';
      const elsAttr = mode === 'roundtrip' && typeof block.attrs.elements === 'string' ? ` data-excalidraw-elements="${escapeAttr(block.attrs.elements)}"` : '';
      const appAttr = mode === 'roundtrip' && typeof block.attrs.appState === 'string' ? ` data-excalidraw-appstate="${escapeAttr(block.attrs.appState)}"` : '';
      const sceneAttr = typeof block.attrs.sceneUrl === 'string' && block.attrs.sceneUrl ? ` data-authorly-excalidraw-scene-url="${escapeAttr(sanitizeUrl(block.attrs.sceneUrl, 'link'))}"` : '';
      const align = typeof block.attrs.align === 'string' ? block.attrs.align : 'center';
      return `<figure${idAttr} data-authorly-block="excalidraw" data-authorly-align="${escapeAttr(align)}"${elsAttr}${appAttr}${sceneAttr} class="authorly-figure authorly-excalidraw-figure authorly-align-${escapeAttr(align)}">${imgUrl ? `<img src="${escapeAttr(imgUrl)}" alt="Excalidraw diagram" loading="lazy" decoding="async">` : ''}${caption}</figure>`;
    }

    case 'math': {
      const latex = typeof block.attrs.latex === 'string' ? block.attrs.latex : '';
      const label = typeof block.attrs.label === 'string' && block.attrs.label.trim() ? ` data-authorly-label="${escapeAttr(block.attrs.label.trim())}"` : '';
      return `<div${idAttr} data-authorly-block="math" data-authorly-math="${escapeAttr(latex)}"${label} class="authorly-math-block" role="math" aria-label="${escapeAttr(latex)}"><pre><code>${escapeHtml(latex)}</code></pre></div>`;
    }

    case 'mermaid': {
      const code = typeof block.attrs.code === 'string' ? block.attrs.code : '';
      const caption = typeof block.attrs.caption === 'string' && block.attrs.caption.trim() ? `<figcaption>${escapeHtml(block.attrs.caption.trim())}</figcaption>` : '';
      const theme = typeof block.attrs.theme === 'string' ? block.attrs.theme : 'auto';
      return `<figure${idAttr} data-authorly-block="mermaid" data-authorly-mermaid="${escapeAttr(code)}" data-authorly-theme="${escapeAttr(theme)}" class="authorly-figure authorly-mermaid-figure"><pre class="authorly-mermaid-source"><code>${escapeHtml(code)}</code></pre>${caption}</figure>`;
    }

    default: {
      const inner = block.content ? serializeInlineToHtml(block.content) : renderChildren();
      return `<div${idAttr} data-authorly-block="${escapeAttr(block.type)}">${inner}</div>`;
    }
  }
}

export function serializeDocumentToHtml(
  doc: AuthorlyDocument,
  options: SerializeHtmlOptions = {}
): string {
  const opts: Required<SerializeHtmlOptions> = {
    mode: options.mode ?? 'publish',
    enableHeadingIds: options.enableHeadingIds ?? true,
    enableSyntaxHighlighting: options.enableSyntaxHighlighting ?? options.mode !== 'roundtrip',
    enableCodeCopy: options.enableCodeCopy ?? options.mode !== 'roundtrip',
  };

  const headingIds = collectHeadingIdMap(doc);
  const body = doc.blocks
    .map((block) => serializeBlock(block, opts, headingIds))
    .filter(Boolean)
    .join('\n');

  if (!doc.footnotes || Object.keys(doc.footnotes).length === 0) {
    return body;
  }

  const footnoteItems = Object.entries(doc.footnotes)
    .map(([key, blocks]) => {
      const content = blocks.map((b) => serializeBlock(b, opts, headingIds)).join('');
      return `<li id="fn-${escapeAttr(key)}" data-authorly-footnote-item="${escapeAttr(key)}">${content} <a class="authorly-footnote-backref" href="#fnref-${escapeAttr(key)}" aria-label="Back to reference">↩</a></li>`;
    })
    .join('\n');

  return `${body}\n<section class="authorly-footnotes" data-authorly-block="footnotes" aria-label="Footnotes"><ol>${footnoteItems}</ol></section>`;
}
