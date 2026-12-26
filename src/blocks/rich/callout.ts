/**
 * Callout Block (Info/Warning/Error/Success/Note boxes) (Canonical: `src/blocks/rich/callout.ts`)
 */

import type { BlockDefinition, CalloutData, CalloutType } from '../../core/types';
import { generateId, safeSetInnerHTML } from '../../utils/helpers';

export const CALLOUT_ICONS: Record<CalloutType, string> = {
  info: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  warning: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  error: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>',
  success: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>',
  note: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/></svg>',
};

const VALID_CALLOUT_TYPES: CalloutType[] = ['info', 'warning', 'error', 'success', 'note'];

function normalizeCalloutType(raw?: string | null): CalloutType {
  if (raw && (VALID_CALLOUT_TYPES as string[]).includes(raw)) {
    return raw as CalloutType;
  }
  return 'info';
}

export const calloutBlock: BlockDefinition<CalloutData> = {
  name: 'callout',
  tag: 'aside',
  editable: true,
  allowedChildren: ['text', 'inline'],
  className: 'cb-callout',
  icon: 'alertCircle',
  label: 'Callout',

  create(data?: Partial<CalloutData>): HTMLElement {
    const calloutType = normalizeCalloutType(data?.calloutType);

    const aside = document.createElement('aside');
    aside.className = `cb-callout cb-callout-${calloutType}`;
    aside.setAttribute('data-block-id', data?.id || generateId());
    aside.setAttribute('data-block-type', 'callout');
    aside.setAttribute('data-callout-type', calloutType);

    const iconContainer = document.createElement('div');
    iconContainer.className = 'cb-callout-icon-container';

    const iconWrapper = document.createElement('div');
    iconWrapper.className = 'cb-callout-icon';
    iconWrapper.setAttribute('data-callout-icon', 'true');
    iconWrapper.setAttribute('role', 'button');
    iconWrapper.setAttribute('tabindex', '0');
    iconWrapper.setAttribute('aria-haspopup', 'menu');
    iconWrapper.setAttribute('aria-expanded', 'false');
    iconWrapper.setAttribute('aria-label', 'Change callout type');
    iconWrapper.setAttribute('title', 'Change callout type');
    iconWrapper.innerHTML = CALLOUT_ICONS[calloutType];

    const typeSelector = document.createElement('div');
    typeSelector.className = 'cb-callout-type-selector';
    typeSelector.setAttribute('role', 'menu');
    typeSelector.setAttribute('aria-label', 'Select callout type');
    const labels: Record<CalloutType, string> = {
      info: 'Info',
      success: 'Success',
      warning: 'Warning',
      error: 'Error',
      note: 'Note',
    };
    const orderedTypes: CalloutType[] = ['info', 'success', 'warning', 'error', 'note'];
    orderedTypes.forEach((t) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('role', 'menuitem');
      btn.setAttribute('data-type', t);
      btn.title = labels[t];
      if (calloutType === t) btn.className = 'active';
      btn.innerHTML = CALLOUT_ICONS[t];
      const span = document.createElement('span');
      span.textContent = labels[t];
      btn.appendChild(span);
      typeSelector.appendChild(btn);
    });

    iconContainer.appendChild(iconWrapper);
    iconContainer.appendChild(typeSelector);
    aside.appendChild(iconContainer);

    const contentWrapper = document.createElement('div');
    contentWrapper.className = 'cb-callout-content';

    if (data?.title) {
      const title = document.createElement('div');
      title.className = 'cb-callout-title';
      title.setAttribute('data-callout-title', 'true');
      title.setAttribute('contenteditable', 'true');
      title.textContent = data.title;
      contentWrapper.appendChild(title);
    }

    const body = document.createElement('div');
    body.className = 'cb-callout-body';
    body.setAttribute('data-callout-body', 'true');
    body.setAttribute('contenteditable', 'true');
    body.setAttribute('data-placeholder', 'Type callout content...');
    if (data?.content) {
      safeSetInnerHTML(body, data.content);
    }
    contentWrapper.appendChild(body);
    aside.appendChild(contentWrapper);

    return aside;
  },

  getData(element: HTMLElement): CalloutData {
    const title = element.querySelector('[data-callout-title], .cb-callout-title');
    const body = element.querySelector('[data-callout-body], .cb-callout-body');

    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'callout',
      calloutType: normalizeCalloutType(element.getAttribute('data-callout-type')),
      title: title?.textContent || undefined,
      content: body?.innerHTML || '',
    };
  },

  update(element: HTMLElement, data: Partial<CalloutData>): void {
    if (data.calloutType) {
      setCalloutType(element, data.calloutType);
    }
    if (data.title !== undefined) {
      let title = element.querySelector('[data-callout-title], .cb-callout-title');
      if (data.title) {
        if (!title) {
          title = document.createElement('div');
          title.className = 'cb-callout-title';
          title.setAttribute('data-callout-title', 'true');
          title.setAttribute('contenteditable', 'true');
          const body = element.querySelector('[data-callout-body], .cb-callout-body');
          const content = body?.parentElement || element.querySelector('.cb-callout-content');
          if (content && body) {
            content.insertBefore(title, body);
          }
        }
        title.textContent = data.title;
      } else if (title) {
        title.remove();
      }
    }
    if (data.content !== undefined) {
      const body = element.querySelector('[data-callout-body], .cb-callout-body');
      if (body) {
        safeSetInnerHTML(body, data.content);
      }
    }
  },
};

export function setCalloutType(element: HTMLElement, type: CalloutType): void {
  const validType = normalizeCalloutType(type);
  element.classList.add('cb-callout');
  VALID_CALLOUT_TYPES.forEach((t) => element.classList.remove(`cb-callout-${t}`));
  element.classList.add(`cb-callout-${validType}`);
  element.setAttribute('data-callout-type', validType);

  const icon = element.querySelector('[data-callout-icon], .cb-callout-icon');
  if (icon) {
    icon.innerHTML = CALLOUT_ICONS[validType];
  }

  const selector = element.querySelector('.cb-callout-type-selector');
  if (selector) {
    selector.querySelectorAll('button').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-type') === validType);
    });
  }
}

export function addCalloutTitle(element: HTMLElement, text: string): void {
  let title = element.querySelector('[data-callout-title], .cb-callout-title');
  if (!title) {
    title = document.createElement('div');
    title.className = 'cb-callout-title';
    title.setAttribute('data-callout-title', 'true');
    title.setAttribute('contenteditable', 'true');
    const body = element.querySelector('[data-callout-body], .cb-callout-body');
    const content = body?.parentElement || element.querySelector('.cb-callout-content');
    if (content && body) {
      content.insertBefore(title, body);
    }
  }
  title.textContent = text;
}
