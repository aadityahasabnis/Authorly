/**
 * Inline Date & Time Tokens
 * Single source of truth for local-safe date parsing, formatting, and semantic
 * `<time>` token generation (replacing duplicated `formatDate()` copies across blocks & UI).
 */

export type DateTokenFormat = 'short' | 'medium' | 'long' | 'full' | 'iso' | 'relative';

/**
 * Parse a date string safely in local time (avoiding UTC off-by-one shift for `YYYY-MM-DD`).
 * Returns `null` for invalid dates instead of throwing or emitting `"Invalid Date"`.
 */
export function parseLocalDate(input: Date | string | null | undefined): Date | null {
  if (!input) return null;
  if (input instanceof Date) {
    return Number.isNaN(input.getTime()) ? null : new Date(input.getTime());
  }

  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match ISO calendar date YYYY-MM-DD explicitly in local time
  const isoDateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoDateMatch) {
    const year = parseInt(isoDateMatch[1], 10);
    const month = parseInt(isoDateMatch[2], 10);
    const day = parseInt(isoDateMatch[3], 10);
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day
    ) {
      return date;
    }
    return null;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Format a `Date` to local `YYYY-MM-DD` for `datetime` and `data-date` attributes.
 */
export function toIsoDateString(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Format a date consistently across `dateBlock`, `Editor`, and `Toolbar`.
 */
export function formatDateToken(
  input: Date | string,
  format: DateTokenFormat | string = 'medium',
): string {
  const d = parseLocalDate(input);
  if (!d) return '';

  switch (format) {
    case 'short':
      return d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric', year: 'numeric' });
    case 'long':
      return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    case 'full':
      return d.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    case 'iso':
      return toIsoDateString(d);
    case 'relative': {
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
      const diffDays = Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
      if (diffDays === 0) return 'Today';
      if (diffDays === 1) return 'Tomorrow';
      if (diffDays === -1) return 'Yesterday';
      if (diffDays > 1 && diffDays < 7) return `In ${diffDays} days`;
      if (diffDays < -1 && diffDays > -7) return `${Math.abs(diffDays)} days ago`;
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    }
    case 'medium':
    default:
      return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
}

/**
 * Format a time value cleanly with optional timezone.
 */
export function formatTimeToken(
  hour: number | string,
  minute: number | string,
  period: 'AM' | 'PM',
  timezone?: string,
): string {
  const h = Math.max(1, Math.min(12, parseInt(String(hour), 10) || 12));
  const m = String(Math.max(0, Math.min(59, parseInt(String(minute), 10) || 0))).padStart(2, '0');
  const tz = timezone?.trim();
  return tz ? `${h}:${m} ${period} ${tz}` : `${h}:${m} ${period}`;
}

/**
 * Create a semantic inline `<time>` element representing a date token.
 */
export function createInlineDateElement(
  input: Date | string,
  format: DateTokenFormat | string = 'medium',
): HTMLTimeElement | null {
  const d = parseLocalDate(input);
  if (!d) return null;

  const iso = toIsoDateString(d);
  const el = document.createElement('time');
  el.className = 'cb-date-inline';
  el.setAttribute('datetime', iso);
  el.setAttribute('data-date', iso);
  el.setAttribute('data-format', format);
  el.setAttribute('contenteditable', 'false');
  el.textContent = formatDateToken(d, format);
  return el;
}

/**
 * Create a semantic inline `<time>` element representing a time token.
 */
export function createInlineTimeElement(
  hour: number | string,
  minute: number | string,
  period: 'AM' | 'PM',
  timezone?: string,
): HTMLTimeElement {
  const h = Math.max(1, Math.min(12, parseInt(String(hour), 10) || 12));
  const m = String(Math.max(0, Math.min(59, parseInt(String(minute), 10) || 0))).padStart(2, '0');
  const h24 = period === 'PM' ? (h === 12 ? 12 : h + 12) : h === 12 ? 0 : h;
  const isoTime = `${String(h24).padStart(2, '0')}:${m}`;

  const el = document.createElement('time');
  el.className = 'cb-time-inline';
  el.setAttribute('datetime', isoTime);
  el.setAttribute('data-hour', String(h));
  el.setAttribute('data-minute', m);
  el.setAttribute('data-period', period);
  if (timezone?.trim()) {
    el.setAttribute('data-timezone', timezone.trim());
  }
  el.setAttribute('contenteditable', 'false');
  el.textContent = formatTimeToken(h, m, period, timezone);
  return el;
}
