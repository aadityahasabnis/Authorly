import createDOMPurify, { type DOMPurify } from 'dompurify';
import {
  ALLOWED_GLOBAL_ATTRS,
  ALLOWED_TAG_ATTRS,
  ALLOWED_TAGS,
  isAllowedAttrForTag,
  SAFE_IFRAME_REFERRER,
  SAFE_IFRAME_SANDBOX,
  sanitizeAttrValue,
  sanitizeUrl,
  STRIP_WITH_CONTENT_TAGS,
} from './sanitize-shared';

const purifierCache = new WeakMap<Window, DOMPurify>();

function getPurifier(win: Window): DOMPurify {
  const cached = purifierCache.get(win);
  if (cached) return cached;

  const instance = createDOMPurify(win as unknown as Parameters<typeof createDOMPurify>[0]);

  instance.addHook('afterSanitizeElements', (node) => {
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName.toLowerCase();

    // Enforce checkbox-only <input> inside <li>
    if (tag === 'input') {
      const inputType = (el.getAttribute('type') ?? '').toLowerCase();
      if (inputType !== 'checkbox' || el.parentElement?.tagName.toLowerCase() !== 'li') {
        el.remove();
        return;
      }
      el.setAttribute('type', 'checkbox');
    }

    // Enforce iframe allowlist + mandatory sandbox & referrer policy
    if (tag === 'iframe') {
      const rawSrc = el.getAttribute('src') ?? '';
      const safeSrc = sanitizeUrl(rawSrc, 'iframe');
      if (!safeSrc) {
        el.remove();
        return;
      }
      el.setAttribute('src', safeSrc);
      el.setAttribute('sandbox', SAFE_IFRAME_SANDBOX);
      el.setAttribute('referrerpolicy', SAFE_IFRAME_REFERRER);
      el.innerHTML = '';
    }

    // Enforce rel="noopener noreferrer" for external target="_blank" links
    if (tag === 'a' && el.getAttribute('target') === '_blank') {
      const relParts = new Set((el.getAttribute('rel') ?? '').split(/\s+/).filter(Boolean));
      relParts.add('noopener');
      relParts.add('noreferrer');
      el.setAttribute('rel', Array.from(relParts).join(' '));
    }
  });

  instance.addHook('uponSanitizeAttribute', (node, data) => {
    const tag = node.tagName.toLowerCase();
    const attrName = data.attrName.toLowerCase();
    if (!isAllowedAttrForTag(tag, attrName)) {
      data.keepAttr = false;
      return;
    }
    const sanitized = sanitizeAttrValue(tag, attrName, data.attrValue);
    if (sanitized === null) {
      data.keepAttr = false;
      return;
    }
    data.attrValue = sanitized;
  });

  purifierCache.set(win, instance);
  return instance;
}

const ALL_ALLOWED_ATTRS = (() => {
  const set = new Set<string>(ALLOWED_GLOBAL_ATTRS);
  for (const attrSet of Object.values(ALLOWED_TAG_ATTRS)) {
    for (const a of attrSet) set.add(a);
  }
  return Array.from(set);
})();

/**
 * Browser-safe HTML sanitizer backed by DOMPurify + canonical shared allowlists.
 * Accepts an optional `customSanitizer` hook for SSR callers (`sanitizeHtmlServer` from `authorly-editor/server`).
 */
export function sanitizeHtml(
  html: string,
  options?: { window?: Window; ssrFallback?: (raw: string) => string }
): string {
  if (!html) return '';
  const win = options?.window ?? (typeof window !== 'undefined' ? window : undefined);
  if (!win || !win.document) {
    if (options?.ssrFallback) return options.ssrFallback(html);
    // Fail-closed fallback if called in Node without importing `authorly-editor/server`
    return html
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  const purifier = getPurifier(win);
  return purifier.sanitize(html, {
    ALLOWED_TAGS: Array.from(ALLOWED_TAGS),
    ALLOWED_ATTR: ALL_ALLOWED_ATTRS,
    FORBID_TAGS: Array.from(STRIP_WITH_CONTENT_TAGS),
    ALLOW_DATA_ATTR: true, // Strictly filtered in `uponSanitizeAttribute` via `isAllowedAttrForTag`
    ALLOW_ARIA_ATTR: true,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    RETURN_TRUSTED_TYPE: false,
  });
}

export function stripHtmlToText(html: string): string {
  if (!html) return '';
  if (typeof DOMParser !== 'undefined') {
    const safe = sanitizeHtml(html);
    const doc = new DOMParser().parseFromString(safe, 'text/html');
    return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
  }
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}
