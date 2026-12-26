/**
 * Paragraph Block (Canonical: `src/blocks/text/paragraph.ts`)
 */

import type { BlockDefinition, ParagraphData } from '../../core/types';
import { generateId, safeSetInnerHTML } from '../../utils/helpers';

export const paragraphBlock: BlockDefinition<ParagraphData> = {
  name: 'paragraph',
  tag: 'p',
  editable: true,
  allowedChildren: ['text', 'inline'],
  className: 'cb-paragraph',
  icon: 'paragraph',
  label: 'Paragraph',
  shortcut: 'Ctrl+0',

  create(data?: Partial<ParagraphData>): HTMLElement {
    const p = document.createElement('p');
    p.className = 'cb-paragraph';
    p.setAttribute('contenteditable', 'true');
    p.setAttribute('data-block-id', data?.id || generateId());
    p.setAttribute('data-block-type', 'paragraph');

    if (data?.content) {
      safeSetInnerHTML(p, data.content);
    } else {
      p.setAttribute('data-placeholder', 'Type something...');
    }

    if (data?.align) {
      p.style.textAlign = data.align;
      p.setAttribute('data-align', data.align);
    }

    if (data?.className) {
      data.className
        .split(/\s+/)
        .filter(Boolean)
        .forEach((cls) => p.classList.add(cls));
    }

    return p;
  },

  getData(element: HTMLElement): ParagraphData {
    const rawAlign = element.getAttribute('data-align') || element.style.textAlign || undefined;
    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'paragraph',
      content: element.innerHTML,
      align: rawAlign as ParagraphData['align'],
      className: element.className,
    };
  },

  update(element: HTMLElement, data: Partial<ParagraphData>): void {
    if (data.content !== undefined) {
      safeSetInnerHTML(element, data.content);
      if (data.content) {
        element.removeAttribute('data-placeholder');
      } else {
        element.setAttribute('data-placeholder', 'Type something...');
      }
    }

    if ('align' in data) {
      if (data.align) {
        element.style.textAlign = data.align;
        element.setAttribute('data-align', data.align);
      } else {
        element.style.textAlign = '';
        element.removeAttribute('data-align');
      }
    }

    if (data.className !== undefined) {
      const unique = new Set(['cb-paragraph', ...data.className.split(/\s+/).filter(Boolean)]);
      element.className = Array.from(unique).join(' ');
    }
  },
};
