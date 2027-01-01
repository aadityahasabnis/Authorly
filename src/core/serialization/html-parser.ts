import { createNodeId } from '../model/ids';
import {
  clampHeadingLevel,
  createEmptyDocument,
  normalizeDocument,
  normalizeInlineNodes,
} from '../model/schema';
import type {
  AuthorlyDocument,
  BlockNode,
  CalloutType,
  DateTokenFormat,
  DividerStyle,
  ImageAlign,
  InlineNode,
  ListType,
  Mark,
  TextAlign,
  VideoAspectRatio,
} from '../model/types';
import { normalizeCodeLanguage } from '../../syntax/languages';
import { sanitizeHtml } from './sanitize-browser';
import { resolveVideoEmbed, sanitizeUrl } from './sanitize-shared';

const VALID_CALLOUTS = new Set<string>(['info', 'note', 'tip', 'success', 'warning', 'error']);
const VALID_DIVIDERS = new Set<string>(['solid', 'dashed', 'dotted', 'double', 'stars']);
const VALID_ALIGNS = new Set<string>(['left', 'center', 'right', 'justify']);
const VALID_IMAGE_ALIGNS = new Set<string>(['left', 'center', 'right', 'full', 'float-left', 'float-right']);
const VALID_RATIOS = new Set<string>(['16:9', '4:3', '1:1', '9:16']);
const VALID_DATE_FMTS = new Set<string>(['short', 'medium', 'long', 'relative', 'iso']);

function getAttr(el: Element, ...names: string[]): string | undefined {
  for (const name of names) {
    const val = el.getAttribute(name);
    if (val !== null) return val;
  }
  return undefined;
}

function parseStyleProp(el: Element, prop: string): string | undefined {
  const style = el.getAttribute('style') ?? '';
  const regex = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`, 'i');
  const m = style.match(regex);
  return m ? m[1].trim() : undefined;
}

function parseAlign(el: Element): TextAlign | undefined {
  const raw = (getAttr(el, 'data-authorly-align', 'data-align') ?? parseStyleProp(el, 'text-align') ?? '').toLowerCase();
  return VALID_ALIGNS.has(raw) ? (raw as TextAlign) : undefined;
}

function parseInlineChildren(parent: Node, inheritedMarks: Mark[] = []): InlineNode[] {
  const out: InlineNode[] = [];

  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === 3) {
      const text = child.textContent ?? '';
      if (text.length > 0) {
        out.push(
          inheritedMarks.length > 0
            ? { type: 'text', text, marks: [...inheritedMarks] }
            : { type: 'text', text }
        );
      }
      continue;
    }

    if (child.nodeType !== 1) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    const cls = el.className && typeof el.className === 'string' ? el.className : '';

    if (tag === 'br') {
      out.push({ type: 'hardBreak' });
      continue;
    }

    // Inline tokens
    if (tag === 'time' || cls.includes('authorly-date-chip') || cls.includes('cb-date-inline')) {
      const isTime =
        el.hasAttribute('data-authorly-time') ||
        el.hasAttribute('data-time') ||
        cls.includes('authorly-time-chip') ||
        cls.includes('cb-time-inline');
      if (isTime) {
        const hour = Math.min(12, Math.max(1, Number(getAttr(el, 'data-authorly-hour', 'data-hour')) || 12));
        const minute = Math.min(59, Math.max(0, Number(getAttr(el, 'data-authorly-minute', 'data-minute')) || 0));
        const rawPeriod = (getAttr(el, 'data-authorly-period', 'data-period') ?? 'AM').toUpperCase();
        const period = rawPeriod === 'PM' ? 'PM' : 'AM';
        const timezone = getAttr(el, 'data-authorly-timezone', 'data-timezone') ?? 'UTC';
        const format = getAttr(el, 'data-authorly-format', 'data-format') === '24h' ? '24h' : '12h';
        out.push({ type: 'time', attrs: { hour, minute, period, timezone, format } });
        continue;
      }
      const iso = getAttr(el, 'data-authorly-date', 'data-date', 'datetime') ?? new Date().toISOString().slice(0, 10);
      const rawFmt = getAttr(el, 'data-authorly-format', 'data-format') ?? 'medium';
      const format = VALID_DATE_FMTS.has(rawFmt) ? (rawFmt as DateTokenFormat) : 'medium';
      const locale = getAttr(el, 'data-authorly-locale', 'data-locale');
      out.push({ type: 'date', attrs: { iso, format, ...(locale ? { locale } : {}) } });
      continue;
    }

    if (el.hasAttribute('data-authorly-hashtag') || cls.includes('authorly-hashtag') || cls.includes('cb-hashtag')) {
      const rawTag = (getAttr(el, 'data-authorly-hashtag', 'data-hashtag') ?? el.textContent ?? '').replace(/^#/, '').trim();
      if (rawTag) {
        out.push({ type: 'hashtag', attrs: { tag: rawTag } });
        continue;
      }
    }

    if (el.hasAttribute('data-authorly-mention-id') || cls.includes('authorly-mention')) {
      const id = getAttr(el, 'data-authorly-mention-id') ?? createNodeId('mnt');
      const label = (getAttr(el, 'data-authorly-mention-label') ?? el.textContent ?? '').replace(/^@/, '').trim();
      const href = tag === 'a' ? sanitizeUrl(el.getAttribute('href') ?? '', 'link') : undefined;
      out.push({ type: 'mention', attrs: { id, label, ...(href ? { href } : {}) } });
      continue;
    }

    if (el.hasAttribute('data-authorly-emoji-shortcode') || cls.includes('authorly-emoji')) {
      const shortcode = getAttr(el, 'data-authorly-emoji-shortcode') ?? '';
      const char = (el.textContent ?? '').trim();
      if (char) {
        out.push({ type: 'emoji', attrs: { shortcode, char } });
        continue;
      }
    }

    if (el.hasAttribute('data-authorly-inline-math') || cls.includes('authorly-inline-math')) {
      const latex = getAttr(el, 'data-authorly-inline-math') ?? (el.textContent ?? '').replace(/^\$|\$$/g, '');
      out.push({ type: 'inlineMath', attrs: { latex } });
      continue;
    }

    if (el.hasAttribute('data-authorly-footnote-id') || cls.includes('authorly-footnote-ref')) {
      const id = getAttr(el, 'data-authorly-footnote-id') ?? '';
      const label = (el.textContent ?? id).trim();
      if (id) {
        out.push({ type: 'footnoteRef', attrs: { id, label } });
        continue;
      }
    }

    // Inline marks
    const nextMarks = [...inheritedMarks];
    if (tag === 'strong' || tag === 'b') nextMarks.push({ type: 'bold' });
    else if (tag === 'em' || tag === 'i') nextMarks.push({ type: 'italic' });
    else if (tag === 'u') nextMarks.push({ type: 'underline' });
    else if (tag === 's' || tag === 'del' || tag === 'strike') nextMarks.push({ type: 'strikethrough' });
    else if (tag === 'code') nextMarks.push({ type: 'code' });
    else if (tag === 'sup') nextMarks.push({ type: 'sup' });
    else if (tag === 'sub') nextMarks.push({ type: 'sub' });
    else if (tag === 'a') {
      const href = sanitizeUrl(el.getAttribute('href') ?? '', 'link');
      if (href) {
        const target = el.getAttribute('target') === '_blank' ? '_blank' : undefined;
        const title = el.getAttribute('title') ?? undefined;
        nextMarks.push({ type: 'link', attrs: { href, ...(target ? { target } : {}), ...(title ? { title } : {}) } });
      }
    } else if (tag === 'mark') {
      const color = parseStyleProp(el, 'background-color') ?? '#fef08a';
      nextMarks.push({ type: 'highlight', attrs: { color } });
    } else if (tag === 'span') {
      const bg = parseStyleProp(el, 'background-color');
      const color = parseStyleProp(el, 'color');
      const fontFamily = parseStyleProp(el, 'font-family');
      const fontSize = parseStyleProp(el, 'font-size');
      if (bg) nextMarks.push({ type: 'highlight', attrs: { color: bg } });
      if (color) nextMarks.push({ type: 'textColor', attrs: { color } });
      if (fontFamily) nextMarks.push({ type: 'fontFamily', attrs: { family: fontFamily } });
      if (fontSize) nextMarks.push({ type: 'fontSize', attrs: { size: fontSize } });
      const commentId = getAttr(el, 'data-authorly-comment-id');
      if (commentId) {
        nextMarks.push({
          type: 'comment',
          attrs: { threadId: commentId, resolved: el.getAttribute('data-authorly-resolved') === 'true' },
        });
      }
    }

    out.push(...parseInlineChildren(el, nextMarks));
  }

  return normalizeInlineNodes(out);
}

function parseContainerChildren(container: Element): BlockNode[] {
  const blocks: BlockNode[] = [];
  let pendingInline: InlineNode[] = [];

  const flushInline = () => {
    const norm = normalizeInlineNodes(pendingInline);
    if (norm.length > 0 && !(norm.length === 1 && norm[0].type === 'text' && norm[0].text.trim() === '')) {
      blocks.push({ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: norm });
    }
    pendingInline = [];
  };

  for (const child of Array.from(container.childNodes)) {
    if (child.nodeType === 3) {
      const text = child.textContent ?? '';
      if (text.trim().length > 0) {
        pendingInline.push({ type: 'text', text });
      }
      continue;
    }
    if (child.nodeType !== 1) continue;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    const isBlockTag =
      el.hasAttribute('data-authorly-block') ||
      el.hasAttribute('data-block-type') ||
      /^(p|h[1-6]|ul|ol|blockquote|pre|aside|details|figure|table|hr|div|section)$/.test(tag);
    if (isBlockTag) {
      flushInline();
      const parsed = parseElementToBlock(el);
      if (parsed) blocks.push(parsed);
    } else {
      pendingInline.push(...parseInlineChildren(el));
    }
  }
  flushInline();

  return blocks.length > 0 ? blocks : [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }];
}

function parseListElement(el: Element): BlockNode {
  const tag = el.tagName.toLowerCase();
  const explicitType = getAttr(el, 'data-authorly-list-type', 'data-list-type', 'data-type');
  const cls = el.className && typeof el.className === 'string' ? el.className : '';
  const hasCheckboxChild = Array.from(el.children).some(
    (li) => li.tagName.toLowerCase() === 'li' && li.querySelector(':scope > input[type="checkbox"], :scope > div > input[type="checkbox"]') !== null
  );

  let listType: ListType = tag === 'ol' ? 'ordered' : 'bullet';
  if (explicitType === 'check' || explicitType === 'checklist' || cls.includes('checkList') || cls.includes('list-check') || hasCheckboxChild) {
    listType = 'check';
  } else if (explicitType === 'ordered' || explicitType === 'numberedList') {
    listType = 'ordered';
  } else if (explicitType === 'bullet' || explicitType === 'bulletList') {
    listType = 'bullet';
  }

  const startAttr = el.getAttribute('start');
  const start = startAttr && /^\d+$/.test(startAttr) ? Number(startAttr) : undefined;
  const listAlign = parseAlign(el);

  const items: BlockNode[] = [];
  for (const child of Array.from(el.children)) {
    if (child.tagName.toLowerCase() !== 'li') continue;
    const checkbox = child.querySelector(':scope > input[type="checkbox"], :scope > div > input[type="checkbox"]') as HTMLInputElement | null;
    const checked =
      child.getAttribute('data-authorly-checked') === 'true' ||
      Boolean(checkbox?.hasAttribute('checked') || checkbox?.checked) ||
      child.classList.contains('authorly-checked') ||
      child.classList.contains('cb-checked');

    // Collect nested blocks cleanly WITHOUT flattening deep sublists!
    const itemChildren: BlockNode[] = [];
    const bodyEl = child.querySelector(':scope > .authorly-checklist-body, :scope > .cb-checklist-content');

    if (bodyEl) {
      itemChildren.push(...parseContainerChildren(bodyEl));
      for (const sibling of Array.from(child.children)) {
        const stag = sibling.tagName.toLowerCase();
        if (stag === 'ul' || stag === 'ol') {
          itemChildren.push(parseListElement(sibling));
        }
      }
    } else {
      let inlineBuf: InlineNode[] = [];
      const flushBuf = () => {
        const norm = normalizeInlineNodes(inlineBuf);
        if (norm.length > 0 && !(norm.length === 1 && norm[0].type === 'text' && norm[0].text.trim() === '')) {
          itemChildren.push({ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: norm });
        }
        inlineBuf = [];
      };
      for (const node of Array.from(child.childNodes)) {
        if (node.nodeType === 1) {
          const nel = node as Element;
          const ntag = nel.tagName.toLowerCase();
          if (ntag === 'input') continue;
          if (ntag === 'ul' || ntag === 'ol') {
            flushBuf();
            itemChildren.push(parseListElement(nel));
            continue;
          }
          if (/^(p|blockquote|pre|aside|details|figure|table)$/.test(ntag)) {
            flushBuf();
            const b = parseElementToBlock(nel);
            if (b) itemChildren.push(b);
            continue;
          }
          inlineBuf.push(...parseInlineChildren(nel));
        } else if (node.nodeType === 3) {
          const text = node.textContent ?? '';
          if (text.length > 0) inlineBuf.push({ type: 'text', text });
        }
      }
      flushBuf();
    }

    const itemAlign = parseAlign(child);
    items.push({
      id: getAttr(child, 'data-authorly-id', 'data-item-id') ?? createNodeId('li'),
      type: 'listItem',
      attrs: {
        ...(listType === 'check' ? { checked } : {}),
        ...(itemAlign ? { align: itemAlign } : {}),
      },
      children:
        itemChildren.length > 0
          ? itemChildren
          : [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }],
    });
  }

  return {
    id: getAttr(el, 'data-authorly-id', 'data-block-id') ?? createNodeId('lst'),
    type: 'list',
    attrs: {
      listType,
      ...(listType === 'ordered' && start !== undefined && start !== 1 ? { start } : {}),
      ...(listAlign ? { align: listAlign } : {}),
    },
    children: items,
  };
}

function parseTableElement(el: Element): BlockNode {
  const tableEl = el.tagName.toLowerCase() === 'table' ? el : el.querySelector('table');
  if (!tableEl) {
    return { id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] };
  }
  const captionEl = tableEl.querySelector(':scope > caption');
  const hasHeaderRow = tableEl.querySelector(':scope > thead') !== null;
  const rows: BlockNode[] = [];

  const sections = [
    ...Array.from(tableEl.querySelectorAll(':scope > thead > tr')),
    ...Array.from(tableEl.querySelectorAll(':scope > tbody > tr')),
    ...Array.from(tableEl.querySelectorAll(':scope > tfoot > tr')),
    ...Array.from(tableEl.querySelectorAll(':scope > tr')),
  ];

  for (const tr of sections) {
    const inThead = tr.parentElement?.tagName.toLowerCase() === 'thead';
    const cells: BlockNode[] = [];
    for (const cellEl of Array.from(tr.children)) {
      const ctag = cellEl.tagName.toLowerCase();
      if (ctag !== 'td' && ctag !== 'th') continue;
      const colSpan = Number(cellEl.getAttribute('colspan'));
      const rowSpan = Number(cellEl.getAttribute('rowspan'));
      const align = parseAlign(cellEl);
      const bgColor = parseStyleProp(cellEl, 'background-color');
      const valign = parseStyleProp(cellEl, 'vertical-align');
      cells.push({
        id: getAttr(cellEl, 'data-authorly-id') ?? createNodeId('tc'),
        type: 'tableCell',
        attrs: {
          ...(ctag === 'th' ? { header: true } : {}),
          ...(Number.isInteger(colSpan) && colSpan > 1 ? { colSpan } : {}),
          ...(Number.isInteger(rowSpan) && rowSpan > 1 ? { rowSpan } : {}),
          ...(align ? { align } : {}),
          ...(bgColor ? { bgColor } : {}),
          ...(valign === 'top' || valign === 'middle' || valign === 'bottom' ? { valign } : {}),
        },
        children: parseContainerChildren(cellEl),
      });
    }
    rows.push({
      id: getAttr(tr, 'data-authorly-id') ?? createNodeId('tr'),
      type: 'tableRow',
      attrs: inThead ? { header: true } : {},
      children: cells,
    });
  }

  return {
    id: getAttr(el, 'data-authorly-id', 'data-block-id') ?? createNodeId('tbl'),
    type: 'table',
    attrs: {
      hasHeaderRow,
      striped: tableEl.classList.contains('authorly-table-striped'),
      ...(captionEl?.textContent?.trim() ? { caption: captionEl.textContent.trim() } : {}),
    },
    children: rows,
  };
}

function parseElementToBlock(el: Element): BlockNode | null {
  const tag = el.tagName.toLowerCase();
  const explicitBlock = getAttr(el, 'data-authorly-block', 'data-block-type');
  const id = getAttr(el, 'data-authorly-id', 'data-block-id');
  const cls = el.className && typeof el.className === 'string' ? el.className : '';

  // Footnotes section handled separately in parseHtmlToDocument
  if (explicitBlock === 'footnotes' || cls.includes('authorly-footnotes')) {
    return null;
  }

  // Math block
  if (explicitBlock === 'math' || cls.includes('authorly-math-block')) {
    const latex = getAttr(el, 'data-authorly-math', 'data-math') ?? (el.textContent ?? '').trim();
    const label = getAttr(el, 'data-authorly-label');
    return {
      id: id ?? createNodeId('mth'),
      type: 'math',
      attrs: { latex, ...(label ? { label } : {}) },
    };
  }

  // Mermaid block
  if (explicitBlock === 'mermaid' || cls.includes('authorly-mermaid-figure')) {
    const code = getAttr(el, 'data-authorly-mermaid', 'data-mermaid') ?? (el.querySelector('code')?.textContent ?? el.textContent ?? '').trim();
    const caption = el.querySelector(':scope > figcaption')?.textContent?.trim();
    const theme = getAttr(el, 'data-authorly-theme') ?? 'auto';
    return {
      id: id ?? createNodeId('mmd'),
      type: 'mermaid',
      attrs: { code, theme, ...(caption ? { caption } : {}) },
    };
  }

  // Excalidraw block
  if (explicitBlock === 'excalidraw' || cls.includes('cb-excalidraw') || cls.includes('authorly-excalidraw-figure')) {
    const elements = getAttr(el, 'data-excalidraw-elements');
    const appState = getAttr(el, 'data-excalidraw-appstate');
    const sceneUrl = getAttr(el, 'data-authorly-excalidraw-scene-url');
    const img = el.querySelector('img');
    const src = img ? sanitizeUrl(img.getAttribute('src') ?? '', 'image') : '';
    const caption = el.querySelector(':scope > figcaption')?.textContent?.trim();
    const rawAlign = (getAttr(el, 'data-authorly-align', 'data-align') ?? '').toLowerCase();
    const align = rawAlign === 'left' || rawAlign === 'center' || rawAlign === 'right' || rawAlign === 'full' ? rawAlign : undefined;
    return {
      id: id ?? createNodeId('exc'),
      type: 'excalidraw',
      attrs: {
        ...(elements ? { elements } : {}),
        ...(appState ? { appState } : {}),
        ...(sceneUrl ? { sceneUrl } : {}),
        ...(src.startsWith('data:') ? { imageDataUrl: src } : src ? { imageUrl: src } : {}),
        ...(caption ? { caption } : {}),
        ...(align ? { align } : {}),
      },
    };
  }

  // Columns layout
  if (explicitBlock === 'columns' || cls.includes('authorly-columns')) {
    const cols = Array.from(el.children)
      .filter((c) => c.getAttribute('data-authorly-block') === 'column' || c.classList.contains('authorly-column'))
      .map((col) => {
        const rawW = parseStyleProp(col, 'flex');
        const wm = rawW?.match(/(\d+(?:\.\d+)?)%/);
        return {
          id: getAttr(col, 'data-authorly-id') ?? createNodeId('col'),
          type: 'column',
          attrs: wm ? { width: Number(wm[1]) } : {},
          children: parseContainerChildren(col),
        };
      });
    const count = Math.min(4, Math.max(2, cols.length || Number(getAttr(el, 'data-authorly-columns')) || 2)) as 2 | 3 | 4;
    return {
      id: id ?? createNodeId('cls'),
      type: 'columns',
      attrs: {
        count,
        gap: getAttr(el, 'data-authorly-gap') ?? 'md',
        stackOnMobile: getAttr(el, 'data-authorly-stack') !== 'false',
      },
      children: cols,
    };
  }

  // Link preview
  if (explicitBlock === 'linkPreview' || cls.includes('authorly-link-preview') || cls.includes('cb-link-preview')) {
    const anchor = el.querySelector('a');
    const url = sanitizeUrl(getAttr(el, 'data-authorly-url', 'data-url') ?? anchor?.getAttribute('href') ?? '', 'link');
    const layout = getAttr(el, 'data-authorly-layout') === 'compact' ? 'compact' : 'card';
    const title = getAttr(el, 'data-authorly-title', 'data-title') ?? el.querySelector('.authorly-lp-title, .cb-link-preview-title')?.textContent?.trim();
    const description = getAttr(el, 'data-authorly-description', 'data-description') ?? el.querySelector('.authorly-lp-desc, .cb-link-preview-description')?.textContent?.trim();
    const imgEl = el.querySelector('.authorly-lp-media img, .cb-link-preview-image img');
    const image = sanitizeUrl(getAttr(el, 'data-authorly-image', 'data-image') ?? imgEl?.getAttribute('src') ?? '', 'image');
    const siteName = getAttr(el, 'data-authorly-site-name', 'data-site-name');
    const favicon = sanitizeUrl(getAttr(el, 'data-authorly-favicon', 'data-favicon') ?? '', 'image');
    const author = getAttr(el, 'data-authorly-author', 'data-author');
    const publishedTime = getAttr(el, 'data-authorly-published-time', 'data-published-time');
    return {
      id: id ?? createNodeId('lp'),
      type: 'linkPreview',
      attrs: {
        url,
        layout,
        ...(title ? { title } : {}),
        ...(description ? { description } : {}),
        ...(image ? { image } : {}),
        ...(siteName ? { siteName } : {}),
        ...(favicon ? { favicon } : {}),
        ...(author ? { author } : {}),
        ...(publishedTime ? { publishedTime } : {}),
        status: url ? 'loaded' : 'idle',
      },
    };
  }

  // Code card / pre
  if (explicitBlock === 'code' || tag === 'pre' || cls.includes('authorly-code-card') || cls.includes('cb-code-wrapper')) {
    const preEl = tag === 'pre' ? el : el.querySelector('pre');
    const codeEl = preEl?.querySelector('code') ?? el.querySelector('code');
    const codeClassLang = (codeEl?.className ?? '').match(/language-([a-z0-9_+#-]+)/i)?.[1];
    const rawLang =
      getAttr(el, 'data-authorly-language', 'data-language') ??
      (preEl ? getAttr(preEl, 'data-authorly-language', 'data-language') : undefined) ??
      codeClassLang ??
      'plaintext';
    const language = normalizeCodeLanguage(rawLang);
    const filename = getAttr(el, 'data-authorly-filename', 'data-filename');
    const lineNumbers = getAttr(el, 'data-authorly-line-numbers') === 'true';
    const wrapLines = getAttr(el, 'data-authorly-wrap-lines') === 'true';
    const highlightLines = getAttr(el, 'data-authorly-highlight-lines');
    const diff = getAttr(el, 'data-authorly-diff') === 'true';

    // Preserve exact line breaks and indentation (if highlighted spans exist, reconstruct via text nodes cleanly)
    const rawCode = codeEl
      ? Array.from(codeEl.querySelectorAll(':scope > .authorly-code-line')).length > 0
        ? Array.from(codeEl.querySelectorAll(':scope > .authorly-code-line'))
            .map((line) => (line.querySelector('.authorly-code-line-text')?.textContent ?? '').replace(/\u200B/g, ''))
            .join('\n')
        : (codeEl.textContent ?? '')
      : (preEl?.textContent ?? el.textContent ?? '');

    return {
      id: id ?? createNodeId('cod'),
      type: 'code',
      attrs: {
        language,
        code: rawCode,
        ...(filename ? { filename } : {}),
        ...(lineNumbers ? { lineNumbers } : {}),
        ...(wrapLines ? { wrapLines } : {}),
        ...(highlightLines ? { highlightLines } : {}),
        ...(diff ? { diff } : {}),
      },
    };
  }

  // Callout
  if (explicitBlock === 'callout' || tag === 'aside' || cls.includes('cb-callout') || cls.includes('authorly-callout')) {
    const rawType = (getAttr(el, 'data-authorly-callout-type', 'data-callout-type') ?? 'info').toLowerCase();
    const calloutType: CalloutType = VALID_CALLOUTS.has(rawType) ? (rawType as CalloutType) : 'info';
    const titleEl = el.querySelector('.authorly-callout-title, .cb-callout-title, [data-authorly-callout-title]');
    const bodyEl = el.querySelector('.authorly-callout-body, .cb-callout-body, [data-callout-body]');
    const title = getAttr(el, 'data-authorly-title') ?? titleEl?.textContent?.trim();
    const icon = getAttr(el, 'data-authorly-icon');
    const align = parseAlign(el);
    const children = bodyEl ? parseContainerChildren(bodyEl) : parseContainerChildren(el);
    return {
      id: id ?? createNodeId('clt'),
      type: 'callout',
      attrs: {
        calloutType,
        ...(title ? { title } : {}),
        ...(icon ? { icon } : {}),
        ...(align ? { align } : {}),
      },
      children,
    };
  }

  // Toggle Heading or Accordion
  if (tag === 'details' || explicitBlock === 'accordion' || explicitBlock === 'toggleHeading') {
    const isToggleHeading = explicitBlock === 'toggleHeading' || cls.includes('authorly-toggle-heading');
    const summaryEl = el.querySelector(':scope > summary');
    const title =
      summaryEl?.querySelector('.authorly-toggle-heading-text, .authorly-accordion-title, .cb-accordion-title-text')?.textContent?.trim() ??
      summaryEl?.textContent?.trim() ??
      (isToggleHeading ? 'Heading' : 'Accordion');
    const bodyEl = el.querySelector(':scope > .authorly-toggle-heading-body, :scope > .authorly-accordion-body, :scope > .cb-accordion-content, :scope > div');
    const open = el.hasAttribute('open');
    const align = parseAlign(el);
    if (isToggleHeading) {
      const level = clampHeadingLevel(getAttr(el, 'data-authorly-level'), 2);
      return {
        id: id ?? createNodeId('tgh'),
        type: 'toggleHeading',
        attrs: { level, title, open, ...(align ? { align } : {}) },
        children: bodyEl ? parseContainerChildren(bodyEl) : [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }],
      };
    }
    const group = getAttr(el, 'data-authorly-group');
    return {
      id: id ?? createNodeId('acc'),
      type: 'accordion',
      attrs: { title, open, ...(group ? { group } : {}), ...(align ? { align } : {}) },
      children: bodyEl ? parseContainerChildren(bodyEl) : [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }],
    };
  }

  // Divider
  if (tag === 'hr' || explicitBlock === 'divider' || cls.includes('authorly-divider')) {
    const rawStyle = (getAttr(el, 'data-authorly-divider-style', 'data-divider-style', 'data-style') ?? 'solid').toLowerCase();
    const style: DividerStyle = VALID_DIVIDERS.has(rawStyle) ? (rawStyle as DividerStyle) : 'solid';
    const label = getAttr(el, 'data-authorly-divider-label') ?? (tag !== 'hr' ? el.textContent?.trim() : undefined);
    return {
      id: id ?? createNodeId('hr'),
      type: 'divider',
      attrs: { style, ...(label ? { label } : {}) },
    };
  }

  // Video
  if (explicitBlock === 'video' || cls.includes('cb-video') || cls.includes('authorly-video-figure')) {
    const iframe = el.querySelector('iframe');
    const videoEl = el.querySelector('video');
    const rawUrl = getAttr(el, 'data-authorly-url', 'data-url') ?? iframe?.getAttribute('src') ?? videoEl?.getAttribute('src') ?? '';
    const ratioRaw = getAttr(el, 'data-authorly-aspect-ratio') ?? '16:9';
    const aspectRatio: VideoAspectRatio = VALID_RATIOS.has(ratioRaw) ? (ratioRaw as VideoAspectRatio) : '16:9';
    const caption = el.querySelector(':scope > figcaption')?.textContent?.trim();
    const poster = videoEl?.getAttribute('poster') ? sanitizeUrl(videoEl.getAttribute('poster') ?? '', 'image') : undefined;
    const rawAlign = (getAttr(el, 'data-authorly-align', 'data-align') ?? '').toLowerCase();
    const align = rawAlign === 'left' || rawAlign === 'center' || rawAlign === 'right' || rawAlign === 'full' ? rawAlign : undefined;
    return {
      id: id ?? createNodeId('vid'),
      type: 'video',
      attrs: {
        src: rawUrl,
        aspectRatio,
        controls: videoEl ? videoEl.hasAttribute('controls') : true,
        ...(videoEl?.hasAttribute('loop') ? { loop: true } : {}),
        ...(videoEl?.hasAttribute('muted') ? { muted: true } : {}),
        ...(poster ? { poster } : {}),
        ...(caption ? { caption } : {}),
        ...(align ? { align } : {}),
      },
    };
  }

  // Image (figure or standalone img)
  if (explicitBlock === 'image' || tag === 'img' || (tag === 'figure' && el.querySelector('img'))) {
    const img = tag === 'img' ? el : el.querySelector('img');
    const src = img ? sanitizeUrl(img.getAttribute('src') ?? '', 'image') : '';
    const alt = img?.getAttribute('alt') ?? '';
    const rawAlign = (getAttr(el, 'data-authorly-align', 'data-align') ?? 'center').toLowerCase();
    const align: ImageAlign = VALID_IMAGE_ALIGNS.has(rawAlign) ? (rawAlign as ImageAlign) : 'center';
    const w = Number(img?.getAttribute('width') ?? getAttr(el, 'data-width'));
    const h = Number(img?.getAttribute('height') ?? getAttr(el, 'data-height'));
    const caption = el.querySelector(':scope > figcaption')?.textContent?.trim();
    const srcset = img?.getAttribute('srcset') ?? undefined;
    const sizes = img?.getAttribute('sizes') ?? undefined;
    const publicId = getAttr(el, 'data-authorly-public-id', 'data-public-id');
    const parentLink = img?.parentElement?.tagName.toLowerCase() === 'a' ? img.parentElement.getAttribute('href') : undefined;
    const href = parentLink ? sanitizeUrl(parentLink, 'link') : undefined;
    return {
      id: id ?? createNodeId('img'),
      type: 'image',
      attrs: {
        src,
        ...(alt ? { alt } : {}),
        align,
        ...(Number.isFinite(w) && w > 0 ? { width: Math.round(w) } : {}),
        ...(Number.isFinite(h) && h > 0 ? { height: Math.round(h) } : {}),
        ...(caption ? { caption } : {}),
        ...(srcset ? { srcset } : {}),
        ...(sizes ? { sizes } : {}),
        ...(publicId ? { publicId } : {}),
        ...(href ? { href } : {}),
      },
    };
  }

  // Standalone iframe (if valid video embed)
  if (tag === 'iframe') {
    const resolved = resolveVideoEmbed(el.getAttribute('src') ?? '');
    if (!resolved) return null;
    return {
      id: id ?? createNodeId('vid'),
      type: 'video',
      attrs: { src: resolved.src, aspectRatio: '16:9', controls: true },
    };
  }

  // Table
  if (tag === 'table' || explicitBlock === 'table' || cls.includes('authorly-table-scroll') || cls.includes('cb-table-wrapper')) {
    return parseTableElement(el);
  }

  // List
  if (tag === 'ul' || tag === 'ol') {
    return parseListElement(el);
  }

  // Heading
  if (/^h[1-6]$/.test(tag)) {
    const level = clampHeadingLevel(tag[1], 2);
    const align = parseAlign(el);
    const slug = el.getAttribute('id') ?? undefined;
    return {
      id: id ?? createNodeId(`h${level}`),
      type: 'heading',
      attrs: {
        level,
        ...(align ? { align } : {}),
        ...(slug ? { slug } : {}),
      },
      content: parseInlineChildren(el),
    };
  }

  // Blockquote
  if (tag === 'blockquote') {
    const citeEl = el.querySelector(':scope > cite');
    const citeLink = citeEl?.querySelector('a');
    const citation = getAttr(el, 'data-authorly-citation') ?? citeEl?.textContent?.trim();
    const citationUrl = sanitizeUrl(getAttr(el, 'data-authorly-citation-url') ?? citeLink?.getAttribute('href') ?? '', 'link');
    const rawVar = getAttr(el, 'data-authorly-variant');
    const variant = rawVar === 'pull' || rawVar === 'serif' ? rawVar : 'default';
    const align = parseAlign(el);
    const cloneChildren: BlockNode[] = [];
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1 && (child as Element).tagName.toLowerCase() === 'cite') continue;
      if (child.nodeType === 1) {
        const parsed = parseElementToBlock(child as Element);
        if (parsed) cloneChildren.push(parsed);
      } else if (child.nodeType === 3 && (child.textContent ?? '').trim().length > 0) {
        cloneChildren.push({
          id: createNodeId('p'),
          type: 'paragraph',
          attrs: {},
          content: [{ type: 'text', text: child.textContent ?? '' }],
        });
      }
    }
    return {
      id: id ?? createNodeId('qt'),
      type: 'quote',
      attrs: {
        variant,
        ...(align ? { align } : {}),
        ...(citation ? { citation } : {}),
        ...(citationUrl ? { citationUrl } : {}),
      },
      children:
        cloneChildren.length > 0
          ? cloneChildren
          : [{ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: [] }],
    };
  }

  // Paragraph
  if (tag === 'p') {
    const align = parseAlign(el);
    const rawVar = getAttr(el, 'data-authorly-variant');
    const variant = rawVar === 'lead' || rawVar === 'dropcap' ? rawVar : undefined;
    const tint = getAttr(el, 'data-authorly-tint') ?? parseStyleProp(el, 'background-color');
    return {
      id: id ?? createNodeId('p'),
      type: 'paragraph',
      attrs: {
        ...(align ? { align } : {}),
        ...(variant ? { variant } : {}),
        ...(tint ? { tint } : {}),
      },
      content: parseInlineChildren(el),
    };
  }

  // Generic wrapper div/section -> recurse cleanly
  const inline = parseInlineChildren(el);
  if (el.querySelector('p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, pre, table, figure, aside, details, hr')) {
    return null; // caller flattens
  }
  return {
    id: id ?? createNodeId('p'),
    type: 'paragraph',
    attrs: {},
    content: inline,
  };
}

/**
 * Parses HTML (browser `DOMParser`) into a validated, normalized `AuthorlyDocument`.
 * Always sanitizes input first via DOMPurify (or caller-provided `ssrSanitizer` in Node).
 */
export function parseHtmlToDocument(
  rawHtml: string,
  options?: { ssrSanitizer?: (html: string) => string }
): AuthorlyDocument {
  if (!rawHtml || !rawHtml.trim()) {
    return createEmptyDocument();
  }
  if (typeof DOMParser === 'undefined') {
    throw new Error(
      'parseHtmlToDocument requires DOMParser in the browser. For Node/SSR, use parseHtmlToDocumentServer from "authorly-editor/server".'
    );
  }

  const safeHtml = sanitizeHtml(rawHtml, { ssrFallback: options?.ssrSanitizer });
  const dom = new DOMParser().parseFromString(safeHtml, 'text/html');
  const blocks: BlockNode[] = [];
  const footnotes: Record<string, BlockNode[]> = {};

  const processChildren = (container: Element) => {
    let inlineBuf: InlineNode[] = [];
    const flushBuf = () => {
      const norm = normalizeInlineNodes(inlineBuf);
      if (norm.length > 0 && !(norm.length === 1 && norm[0].type === 'text' && norm[0].text.trim() === '')) {
        blocks.push({ id: createNodeId('p'), type: 'paragraph', attrs: {}, content: norm });
      }
      inlineBuf = [];
    };

    for (const child of Array.from(container.childNodes)) {
      if (child.nodeType === 3) {
        const text = child.textContent ?? '';
        if (text.trim().length > 0) inlineBuf.push({ type: 'text', text });
        continue;
      }
      if (child.nodeType !== 1) continue;
      const el = child as Element;
      const tag = el.tagName.toLowerCase();

      if (el.getAttribute('data-authorly-block') === 'footnotes' || el.classList.contains('authorly-footnotes')) {
        flushBuf();
        for (const li of Array.from(el.querySelectorAll('ol > li'))) {
          const key = li.getAttribute('data-authorly-footnote-item') ?? li.getAttribute('id')?.replace(/^fn-/, '');
          if (!key) continue;
          const clone = li.cloneNode(true) as Element;
          clone.querySelectorAll('.authorly-footnote-backref').forEach((n) => n.remove());
          footnotes[key] = parseContainerChildren(clone);
        }
        continue;
      }

      if (
        /^(p|h[1-6]|ul|ol|blockquote|pre|aside|details|figure|table|hr|img|iframe)$/.test(tag) ||
        el.hasAttribute('data-authorly-block') ||
        el.hasAttribute('data-block-type')
      ) {
        flushBuf();
        const block = parseElementToBlock(el);
        if (block) blocks.push(block);
        continue;
      }

      if (tag === 'div' || tag === 'section') {
        if (el.querySelector('p, h1, h2, h3, h4, h5, h6, ul, ol, blockquote, pre, table, figure, aside, details, hr')) {
          flushBuf();
          processChildren(el);
          continue;
        }
        flushBuf();
        const block = parseElementToBlock(el);
        if (block) blocks.push(block);
        continue;
      }

      inlineBuf.push(...parseInlineChildren(el));
    }
    flushBuf();
  };

  processChildren(dom.body);

  return normalizeDocument({
    schemaVersion: 2,
    blocks,
    ...(Object.keys(footnotes).length > 0 ? { footnotes } : {}),
  });
}
