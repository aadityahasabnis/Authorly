/**
 * Quote Block (Canonical: `src/blocks/text/quote.ts`)
 */

import type { BlockDefinition, QuoteData } from '../../core/types';
import { generateId, safeSetInnerHTML } from '../../utils/helpers';

function unwrapSingleParagraph(rawHtml: string): string {
  const trimmed = rawHtml.trim();
  if (!trimmed || typeof document === 'undefined') return rawHtml;
  const tpl = document.createElement('div');
  tpl.innerHTML = trimmed;
  const nonEmptyNodes = Array.from(tpl.childNodes).filter(
    (n) => n.nodeType !== Node.TEXT_NODE || Boolean(n.textContent?.trim()),
  );
  if (nonEmptyNodes.length === 1 && nonEmptyNodes[0] instanceof HTMLElement && nonEmptyNodes[0].tagName === 'P') {
    return nonEmptyNodes[0].innerHTML;
  }
  return rawHtml;
}

export const quoteBlock: BlockDefinition<QuoteData> = {
  name: 'quote',
  tag: 'blockquote',
  editable: true,
  allowedChildren: ['text', 'inline'],
  className: 'cb-quote',
  icon: 'quote',
  label: 'Quote',
  shortcut: 'Ctrl+Shift+.',

  create(data?: Partial<QuoteData>): HTMLElement {
    const blockquote = document.createElement('blockquote');
    blockquote.className = 'cb-quote';
    blockquote.setAttribute('data-block-id', data?.id || generateId());
    blockquote.setAttribute('data-block-type', 'quote');

    const content = document.createElement('p');
    content.className = 'cb-quote-content';
    content.setAttribute('contenteditable', 'true');
    if (data?.content) {
      safeSetInnerHTML(content, unwrapSingleParagraph(data.content));
    } else {
      content.setAttribute('data-placeholder', 'Type a quote...');
    }
    blockquote.appendChild(content);

    if (data?.citation) {
      const cite = document.createElement('cite');
      cite.className = 'cb-quote-citation';
      cite.setAttribute('contenteditable', 'true');
      cite.setAttribute('aria-label', 'Quote citation');
      cite.textContent = data.citation;
      blockquote.appendChild(cite);
    }

    return blockquote;
  },

  getData(element: HTMLElement): QuoteData {
    const content = element.querySelector('.cb-quote-content');
    const citation = element.querySelector('.cb-quote-citation');

    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'quote',
      // Use explicit null/undefined check so empty `.cb-quote-content` returns '' instead of outer wrapper HTML
      content: content ? content.innerHTML : element.innerHTML,
      citation: citation?.textContent || undefined,
    };
  },

  update(element: HTMLElement, data: Partial<QuoteData>): void {
    if (data.content !== undefined) {
      const content = element.querySelector('.cb-quote-content');
      if (content) {
        const trimmed = data.content.trim();
        safeSetInnerHTML(content, unwrapSingleParagraph(data.content));
        if (trimmed) {
          content.removeAttribute('data-placeholder');
        } else {
          content.setAttribute('data-placeholder', 'Type a quote...');
        }
      }
    }

    if (data.citation !== undefined) {
      let citation = element.querySelector('.cb-quote-citation');
      if (data.citation) {
        if (!citation) {
          citation = document.createElement('cite');
          citation.className = 'cb-quote-citation';
          citation.setAttribute('contenteditable', 'true');
          citation.setAttribute('aria-label', 'Quote citation');
          element.appendChild(citation);
        }
        citation.textContent = data.citation;
      } else if (citation) {
        citation.remove();
      }
    }
  },
};

export function addCitation(blockquote: HTMLElement, text: string): void {
  let citation = blockquote.querySelector('.cb-quote-citation');
  if (!citation) {
    citation = document.createElement('cite');
    citation.className = 'cb-quote-citation';
    citation.setAttribute('contenteditable', 'true');
    citation.setAttribute('aria-label', 'Quote citation');
    blockquote.appendChild(citation);
  }
  citation.textContent = text;
}

export function removeCitation(blockquote: HTMLElement): void {
  blockquote.querySelector('.cb-quote-citation')?.remove();
}
