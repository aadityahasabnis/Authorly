/**
 * Accordion Block (Collapsible content) (Canonical: `src/blocks/rich/accordion.ts`)
 * Pure DOM creation — event delegation handled cleanly via exported helpers
 * so controls survive undo/redo and clone operations.
 */

import type { BlockDefinition, AccordionData } from '../../core/types';
import { generateId, safeSetInnerHTML } from '../../utils/helpers';

/**
 * Delegated click handler for `.cb-accordion` blocks (prevents chevron double-toggle).
 */
export function handleAccordionDelegatedClick(e: MouseEvent): boolean {
  const target = e.target as HTMLElement | null;
  if (!target) return false;

  const titleText = target.closest('.cb-accordion-title-text');
  if (titleText) {
    e.preventDefault();
    return true;
  }

  const chevron = target.closest('.cb-accordion-chevron');
  if (chevron) {
    e.preventDefault();
    e.stopPropagation();
    const details = chevron.closest('details.cb-accordion') as HTMLDetailsElement | null;
    if (details) {
      details.open = !details.open;
      return true;
    }
  }
  return false;
}

/**
 * Delegated keydown handler for `.cb-accordion-title-text` (zero `execCommand`).
 */
export function handleAccordionDelegatedKeydown(e: KeyboardEvent): boolean {
  const target = e.target as HTMLElement | null;
  if (!target?.closest('.cb-accordion-title-text')) return false;

  if (e.key === ' ') {
    e.preventDefault();
    const selection = window.getSelection();
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      range.deleteContents();
      const spaceNode = document.createTextNode(' ');
      range.insertNode(spaceNode);
      range.setStartAfter(spaceNode);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    }
    return true;
  }

  if (e.key === 'Enter') {
    e.preventDefault();
    return true;
  }

  return false;
}

export const accordionBlock: BlockDefinition<AccordionData> = {
  name: 'accordion',
  tag: 'details',
  editable: true,
  allowedChildren: ['text', 'inline', 'block'],
  className: 'cb-accordion',
  icon: 'chevronDown',
  label: 'Accordion',

  create(data?: Partial<AccordionData>): HTMLElement {
    const details = document.createElement('details');
    details.className = 'cb-accordion';
    details.setAttribute('data-block-id', data?.id || generateId());
    details.setAttribute('data-block-type', 'accordion');

    if (data?.open) {
      details.open = true;
    }

    const summary = document.createElement('summary');
    summary.className = 'cb-accordion-title';

    const titleText = document.createElement('span');
    titleText.className = 'cb-accordion-title-text';
    titleText.setAttribute('contenteditable', 'true');
    titleText.setAttribute('data-placeholder', 'Accordion title...');
    if (data?.title) {
      titleText.textContent = data.title;
    }

    const chevron = document.createElement('span');
    chevron.className = 'cb-accordion-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    chevron.innerHTML =
      '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m6 9 6 6 6-6"/></svg>';

    summary.appendChild(titleText);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const content = document.createElement('div');
    content.className = 'cb-accordion-content';
    content.setAttribute('contenteditable', 'true');
    content.setAttribute('data-placeholder', 'Accordion content...');
    if (data?.content) {
      safeSetInnerHTML(content, data.content);
    }
    details.appendChild(content);

    return details;
  },

  getData(element: HTMLElement): AccordionData {
    const details = element as HTMLDetailsElement;
    const title = element.querySelector('.cb-accordion-title-text');
    const content = element.querySelector('.cb-accordion-content');

    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'accordion',
      title: title?.textContent || '',
      content: content?.innerHTML || '',
      open: details.open,
    };
  },

  update(element: HTMLElement, data: Partial<AccordionData>): void {
    const details = element as HTMLDetailsElement;

    if (data.title !== undefined) {
      const title = element.querySelector('.cb-accordion-title-text');
      if (title) title.textContent = data.title;
    }
    if (data.content !== undefined) {
      const content = element.querySelector('.cb-accordion-content');
      if (content) safeSetInnerHTML(content, data.content);
    }
    if (data.open !== undefined) {
      details.open = data.open;
    }
  },
};

export function toggleAccordion(element: HTMLElement): boolean {
  const details = element as HTMLDetailsElement;
  details.open = !details.open;
  return details.open;
}

export function setAccordionOpen(element: HTMLElement, open: boolean): void {
  const details = element as HTMLDetailsElement;
  details.open = open;
}
