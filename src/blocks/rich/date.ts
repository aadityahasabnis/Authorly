/**
 * Date Block (Canonical: `src/blocks/rich/date.ts`)
 * Reuses `src/inline/tokens.ts` for local-safe parsing, formatting, and semantic `<time>`.
 */

import type { BlockDefinition, DateData } from '../../core/types';
import { generateId } from '../../utils/helpers';
import {
  formatDateToken,
  parseLocalDate,
  toIsoDateString,
} from '../../inline/tokens';

export function formatDate(date: Date | string, format?: string): string {
  return formatDateToken(date, format || 'medium');
}

export function parseDate(dateStr: string | Date): Date {
  return parseLocalDate(dateStr) || getToday();
}

export function getToday(): Date {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

export function getTomorrow(): Date {
  const tomorrow = getToday();
  tomorrow.setDate(tomorrow.getDate() + 1);
  return tomorrow;
}

export function getYesterday(): Date {
  const yesterday = getToday();
  yesterday.setDate(yesterday.getDate() - 1);
  return yesterday;
}

export const dateBlock: BlockDefinition<DateData> = {
  name: 'date',
  tag: 'time',
  editable: false,
  allowedChildren: [],
  className: 'cb-date',
  icon: 'calendar',
  label: 'Date',

  create(data?: Partial<DateData>): HTMLElement {
    const timeEl = document.createElement('time');
    timeEl.className = 'cb-date-inline';
    timeEl.setAttribute('data-block-id', data?.id || generateId());
    timeEl.setAttribute('data-block-type', 'date');
    timeEl.setAttribute('contenteditable', 'false');

    const dateValue = parseLocalDate(data?.date) || getToday();
    const iso = toIsoDateString(dateValue);
    const format = data?.format || 'medium';

    timeEl.setAttribute('datetime', iso);
    timeEl.setAttribute('data-date', iso);
    timeEl.setAttribute('data-format', format);
    timeEl.textContent = formatDateToken(dateValue, format);

    return timeEl;
  },

  getData(element: HTMLElement): DateData {
    const raw = element.getAttribute('data-date') || element.getAttribute('datetime') || toIsoDateString(getToday());
    const format = element.getAttribute('data-format') || 'medium';
    return {
      id: element.getAttribute('data-block-id') || generateId(),
      type: 'date',
      date: raw,
      format,
    };
  },

  update(element: HTMLElement, data: Partial<DateData>): void {
    const dateValue =
      data.date !== undefined
        ? parseLocalDate(data.date) || getToday()
        : parseLocalDate(element.getAttribute('data-date') || element.getAttribute('datetime')) || getToday();
    const format = data.format || element.getAttribute('data-format') || 'medium';
    const iso = toIsoDateString(dateValue);

    element.setAttribute('datetime', iso);
    element.setAttribute('data-date', iso);
    element.setAttribute('data-format', format);
    element.textContent = formatDateToken(dateValue, format);
  },
};

export function setDate(element: HTMLElement, date: Date, format?: string): void {
  const safeDate = parseLocalDate(date);
  if (!safeDate) return;
  const resolvedFormat = format || element.getAttribute('data-format') || 'medium';
  const iso = toIsoDateString(safeDate);
  element.setAttribute('datetime', iso);
  element.setAttribute('data-date', iso);
  element.setAttribute('data-format', resolvedFormat);
  element.textContent = formatDateToken(safeDate, resolvedFormat);
}
