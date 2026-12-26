/**
 * Divider Block (Horizontal Rule) (Canonical: `src/blocks/rich/divider.ts`)
 */

import type { BlockDefinition, DividerData } from '../../core/types';
import { generateId } from '../../utils/helpers';

function normalizeStyle(raw?: string | null): 'solid' | 'dashed' | 'dotted' {
  return raw === 'dashed' || raw === 'dotted' ? raw : 'solid';
}

export const dividerBlock: BlockDefinition<DividerData> = {
  name: 'divider',
  tag: 'hr',
  editable: false,
  allowedChildren: [],
  className: 'cb-divider',
  icon: 'minus',
  label: 'Divider',
  shortcut: 'Ctrl+Shift+-',

  create(data?: Partial<DividerData>): HTMLElement {
    const style = normalizeStyle(data?.style);
    const wrapper = document.createElement('div');
    wrapper.className = 'cb-divider-wrapper';
    wrapper.setAttribute('data-block-id', data?.id || generateId());
    wrapper.setAttribute('data-block-type', 'divider');
    wrapper.setAttribute('data-divider-style', style);
    wrapper.setAttribute('contenteditable', 'false');

    const hr = document.createElement('hr');
    hr.className = 'cb-divider';
    hr.setAttribute('data-style', style);
    hr.setAttribute('data-divider-style', style);

    wrapper.appendChild(hr);
    return wrapper;
  },

  getData(element: HTMLElement): DividerData {
    const hr = element.querySelector('hr');
    const style = normalizeStyle(
      hr?.getAttribute('data-divider-style') ||
        hr?.getAttribute('data-style') ||
        element.getAttribute('data-divider-style'),
    );
    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'divider',
      style,
    };
  },

  update(element: HTMLElement, data: Partial<DividerData>): void {
    if (data.style) {
      setDividerStyle(element, data.style);
    }
  },
};

export function setDividerStyle(wrapper: HTMLElement, style: 'solid' | 'dashed' | 'dotted'): void {
  const safeStyle = normalizeStyle(style);
  const hr = wrapper.querySelector('hr');
  if (hr) {
    hr.setAttribute('data-style', safeStyle);
    hr.setAttribute('data-divider-style', safeStyle);
  }
  wrapper.setAttribute('data-divider-style', safeStyle);
}
