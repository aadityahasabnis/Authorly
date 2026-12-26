/**
 * HTML Parser & Block Detection
 * Pure DOM-based block type detection and data extraction.
 */

import type { BlockData, BlockType, CalloutType } from '../core/types';
import { parseListItems } from '../blocks/lists/list';
import { generateId } from '../utils/helpers';

const KNOWN_BLOCK_TYPES: BlockType[] = [
  'paragraph',
  'heading',
  'bulletList',
  'numberedList',
  'checkList',
  'quote',
  'code',
  'image',
  'video',
  'divider',
  'callout',
  'accordion',
  'table',
  'linkPreview',
  'excalidraw',
  'date',
];

const VALID_CALLOUT_TYPES = new Set<CalloutType>(['info', 'warning', 'error', 'success', 'note']);

/**
 * Detect Authorly block type from an HTML element.
 */
export function detectBlockType(element: HTMLElement): BlockType {
  const explicitType = element.getAttribute('data-block-type');
  if (explicitType && KNOWN_BLOCK_TYPES.includes(explicitType as BlockType)) {
    return explicitType as BlockType;
  }

  const tag = element.tagName.toLowerCase();
  const classList = element.classList;

  switch (tag) {
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6':
      return 'heading';
    case 'ul':
      if (
        classList.contains('cb-checkList') ||
        classList.contains('cb-checklist') ||
        element.querySelector(':scope > li > div > input[type="checkbox"], :scope > li > input[type="checkbox"]')
      ) {
        return 'checkList';
      }
      return 'bulletList';
    case 'ol':
      return 'numberedList';
    case 'blockquote':
      return 'quote';
    case 'pre':
      return 'code';
    case 'figure':
      if (element.querySelector('img')) return 'image';
      if (element.querySelector('video, iframe')) return 'video';
      return 'paragraph';
    case 'video':
    case 'iframe':
      return 'video';
    case 'hr':
      return 'divider';
    case 'table':
      return 'table';
    case 'aside':
      return 'callout';
    case 'details':
      return 'accordion';
    case 'time':
      return 'date';
    case 'div':
      if (classList.contains('cb-code-wrapper') || classList.contains('cb-code')) return 'code';
      if (classList.contains('cb-callout') || element.hasAttribute('data-callout-type')) return 'callout';
      if (classList.contains('cb-divider')) return 'divider';
      if (classList.contains('cb-table-wrapper') || classList.contains('cb-table')) return 'table';
      if (classList.contains('cb-excalidraw') || element.hasAttribute('data-excalidraw-elements')) {
        return 'excalidraw';
      }
      if (classList.contains('cb-link-preview') || element.hasAttribute('data-url')) {
        return 'linkPreview';
      }
      return 'paragraph';
    default:
      return 'paragraph';
  }
}

function parseNumericAttr(el: Element, attr: string): number | undefined {
  const raw = el.getAttribute(attr);
  if (!raw) return undefined;
  const num = parseInt(raw, 10);
  return Number.isFinite(num) && num > 0 ? num : undefined;
}

function parseAlign(el: HTMLElement): 'left' | 'center' | 'right' | 'justify' | undefined {
  const raw = (el.getAttribute('data-align') || el.style.textAlign || '').toLowerCase().trim();
  if (raw === 'left' || raw === 'center' || raw === 'right' || raw === 'justify') {
    return raw;
  }
  return undefined;
}

/**
 * Extract structured block data from an HTML element.
 * Never preserves `data-block-id` from pasted/external content.
 */
export function extractBlockData(element: HTMLElement, type: BlockType): Partial<BlockData> {
  const data: Record<string, unknown> = { type };

  switch (type) {
    case 'heading': {
      const explicitLevel = parseNumericAttr(element, 'data-heading-level');
      const tagLevel = parseInt(element.tagName.charAt(1), 10);
      const rawLevel = explicitLevel ?? (Number.isFinite(tagLevel) ? tagLevel : 2);
      data.level = Math.max(1, Math.min(6, rawLevel));
      data.content = element.innerHTML;
      const align = parseAlign(element);
      if (align) data.align = align;
      break;
    }
    case 'paragraph': {
      data.content = element.innerHTML;
      const align = parseAlign(element);
      if (align) data.align = align;
      break;
    }
    case 'bulletList':
    case 'numberedList':
    case 'checkList': {
      const items = parseListItems(element, type);
      if (items.length === 0) {
        items.push({ id: generateId(), content: '' });
      }
      data.items = items;
      break;
    }
    case 'quote': {
      const quoteClone = element.cloneNode(true) as HTMLElement;
      const citeEl = quoteClone.querySelector('cite');
      if (citeEl) {
        data.citation = citeEl.textContent?.trim() || undefined;
        citeEl.remove();
      }
      const quoteContentEl = quoteClone.querySelector('.cb-quote-content');
      if (quoteContentEl) {
        data.content = quoteContentEl.innerHTML;
      } else {
        const children = Array.from(quoteClone.children);
        if (children.length === 1 && children[0].tagName.toLowerCase() === 'p') {
          data.content = children[0].innerHTML;
        } else {
          data.content = quoteClone.innerHTML;
        }
      }
      break;
    }
    case 'code': {
      const code = element.querySelector('code') || element;
      data.content = code.textContent || '';
      const langClass = Array.from(code.classList).find((c) => c.startsWith('language-'));
      data.language =
        element.getAttribute('data-language') ||
        code.getAttribute('data-language') ||
        (langClass ? langClass.slice('language-'.length) : '') ||
        'plaintext';
      break;
    }
    case 'image': {
      const img = element.querySelector('img');
      data.src = img?.getAttribute('src') || '';
      data.alt = img?.getAttribute('alt') || '';
      data.caption = element.querySelector('figcaption')?.textContent || '';
      if (img) {
        const styleWidth = img.style?.width ? parseFloat(img.style.width) : NaN;
        const styleHeight = img.style?.height ? parseFloat(img.style.height) : NaN;
        const width =
          parseNumericAttr(img, 'data-width') ??
          parseNumericAttr(img, 'width') ??
          (Number.isFinite(styleWidth) && styleWidth > 0 ? Math.round(styleWidth) : undefined);
        const height =
          parseNumericAttr(img, 'data-height') ??
          parseNumericAttr(img, 'height') ??
          (Number.isFinite(styleHeight) && styleHeight > 0 ? Math.round(styleHeight) : undefined);
        if (width) data.width = width;
        if (height) data.height = height;
        const publicId = img.getAttribute('data-public-id');
        if (publicId) data.publicId = publicId;
      }
      const align = parseAlign(element);
      if (align && align !== 'justify') data.align = align;
      break;
    }
    case 'divider': {
      const style = element.getAttribute('data-divider-style') || element.getAttribute('data-style');
      data.style = style === 'dashed' || style === 'dotted' ? style : 'solid';
      break;
    }
    case 'callout': {
      const rawType = (element.getAttribute('data-callout-type') || 'info').toLowerCase();
      data.calloutType = VALID_CALLOUT_TYPES.has(rawType as CalloutType) ? rawType : 'info';

      const titleEl = element.querySelector('[data-callout-title], .cb-callout-title');
      if (titleEl?.textContent?.trim()) {
        data.title = titleEl.textContent.trim();
      }

      const calloutBody = element.querySelector('[data-callout-body], .cb-callout-body');
      if (calloutBody) {
        data.content = calloutBody.innerHTML;
      } else {
        const calloutClone = element.cloneNode(true) as HTMLElement;
        calloutClone
          .querySelectorAll(
            '.cb-callout-icon-container, .cb-callout-icon, [data-callout-icon], .cb-callout-type-selector, [data-callout-title], .cb-callout-title, [aria-hidden="true"]'
          )
          .forEach((n) => n.remove());
        // Strip leading icon wrapper (div or span containing only an SVG or empty shell)
        const firstEl = calloutClone.firstElementChild;
        if (
          firstEl &&
          (firstEl.tagName.toLowerCase() === 'span' || firstEl.tagName.toLowerCase() === 'div') &&
          (firstEl.querySelector('svg') || (firstEl.textContent?.trim() === '' && firstEl.children.length <= 1))
        ) {
          firstEl.remove();
        }
        data.content = calloutClone.innerHTML.trim();
      }
      break;
    }
    case 'accordion': {
      data.title = element.querySelector('summary')?.textContent || '';
      const accordionBody =
        element.querySelector('.cb-accordion-content') ||
        Array.from(element.children).find((child) => child.tagName.toLowerCase() !== 'summary');
      data.content = accordionBody?.innerHTML || '';
      data.open = (element as HTMLDetailsElement).open;
      break;
    }
    case 'table': {
      const rows: Array<{
        cells: Array<{ content: string; align?: 'left' | 'center' | 'right'; colSpan?: number; rowSpan?: number }>;
      }> = [];
      let hasHeader = false;
      const hasThead = Boolean(element.querySelector('thead'));

      element.querySelectorAll('tr').forEach((tr, rowIndex) => {
        const cells: Array<{
          content: string;
          align?: 'left' | 'center' | 'right';
          colSpan?: number;
          rowSpan?: number;
        }> = [];
        const inThead = tr.parentElement?.tagName.toLowerCase() === 'thead';
        tr.querySelectorAll('th, td').forEach((cell) => {
          if (cell.tagName === 'TH' && (inThead || (!hasThead && rowIndex === 0))) {
            hasHeader = true;
          }
          const cellChildren = Array.from(cell.childNodes);
          const firstChild = cellChildren[0];
          const pWrapped =
            cellChildren.length === 1 &&
            firstChild instanceof HTMLElement &&
            firstChild.tagName.toLowerCase() === 'p';
          const content = pWrapped
            ? (firstChild as HTMLElement).innerHTML.trim()
            : cell.innerHTML.trim();

          const cellObj: {
            content: string;
            align?: 'left' | 'center' | 'right';
            colSpan?: number;
            rowSpan?: number;
          } = { content };

          if (cell instanceof HTMLElement) {
            const align = parseAlign(cell);
            if (align && align !== 'justify') cellObj.align = align;
            const colSpan = parseNumericAttr(cell, 'colspan');
            const rowSpan = parseNumericAttr(cell, 'rowspan');
            if (colSpan && colSpan > 1) cellObj.colSpan = colSpan;
            if (rowSpan && rowSpan > 1) cellObj.rowSpan = rowSpan;
          }
          cells.push(cellObj);
        });
        if (cells.length > 0) rows.push({ cells });
      });

      if (rows.length === 0) {
        rows.push({ cells: [{ content: '' }, { content: '' }] });
        rows.push({ cells: [{ content: '' }, { content: '' }] });
      }
      data.rows = rows;
      data.hasHeader = hasHeader;
      break;
    }
    case 'linkPreview': {
      data.url = element.getAttribute('data-url') || element.querySelector('a')?.getAttribute('href') || '';
      const title = element.querySelector('.cb-link-preview-title, h4, h3, strong')?.textContent?.trim();
      const description = element.querySelector('.cb-link-preview-description, p')?.textContent?.trim();
      const image = element.querySelector('img')?.getAttribute('src') || undefined;
      if (title || description || image) {
        data.preview = {
          url: String(data.url),
          title: title || undefined,
          description: description || undefined,
          image,
        };
      }
      break;
    }
    case 'video': {
      const iframe =
        element.tagName.toLowerCase() === 'iframe' ? element : element.querySelector('iframe');
      const video =
        element.tagName.toLowerCase() === 'video' ? element : element.querySelector('video');
      const mediaEl = iframe || video;
      data.src = mediaEl?.getAttribute('src') || '';
      if (mediaEl) {
        const width = parseNumericAttr(mediaEl, 'width');
        const height = parseNumericAttr(mediaEl, 'height');
        if (width) data.width = width;
        if (height) data.height = height;
      }
      const poster = video?.getAttribute('poster');
      if (poster) data.poster = poster;
      const caption = element.querySelector('figcaption')?.textContent;
      if (caption) data.caption = caption;
      break;
    }
    case 'excalidraw': {
      const img = element.querySelector('img');
      const imgSrc = img?.getAttribute('src');
      if (imgSrc) data.imageDataUrl = imgSrc;

      const elementsAttr = element.getAttribute('data-excalidraw-elements');
      if (elementsAttr) {
        try {
          data.elements = JSON.parse(elementsAttr);
        } catch {
          // Ignore malformed serialized elements
        }
      }
      const appStateAttr = element.getAttribute('data-excalidraw-appstate');
      if (appStateAttr) {
        try {
          data.appState = JSON.parse(appStateAttr);
        } catch {
          // Ignore malformed serialized appState
        }
      }
      break;
    }
    case 'date': {
      data.date = element.getAttribute('data-date') || element.getAttribute('datetime') || '';
      const format = element.getAttribute('data-format');
      if (
        format === 'short' ||
        format === 'medium' ||
        format === 'long' ||
        format === 'full' ||
        format === 'iso' ||
        format === 'relative'
      ) {
        data.format = format;
      }
      break;
    }
  }

  return data as Partial<BlockData>;
}
