/**
 * Compatibility barrel for legacy `src/paste/sanitize` imports.
 * Canonical sanitization lives in `src/serialization/sanitize.ts` (`DEC-007`).
 */

export {
  sanitizeHtml,
  sanitizePaste,
  convertPlainTextToHtml,
  normalizeHtml,
  sanitizeUrl,
  isSafeUrl,
  getSafeEmbedUrl,
  sanitizeSrcset,
  sanitizeCssText,
  escapeHtmlText,
  TRUSTED_IFRAME_SANDBOX,
  TRUSTED_IFRAME_REFERRER_POLICY,
  type SanitizeOptions,
  type UrlContext,
} from '../serialization/sanitize';
