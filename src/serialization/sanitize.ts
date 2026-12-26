/**
 * Centralized HTML Sanitization & Security Policy (`DEC-007`, `SEC-007`, `SEC-008`)
 *
 * Uses DOMPurify in browser/DOM environments and a fail-closed, allowlist-based
 * HTML tokenizer/re-serializer in Node/SSR environments where no DOM exists.
 *
 * All untrusted HTML, pasted content, URLs, and embeds MUST pass through this module
 * before entering editor state, block creation, export, or rendered output.
 */

import createDOMPurify from 'dompurify';

export type UrlContext = 'link' | 'image' | 'media' | 'iframe';

export interface SanitizeOptions {
  /** Allow iframes from trusted video embed origins (YouTube, Vimeo, Dailymotion) */
  allowIframes?: boolean;
  /** Allow tables */
  allowTables?: boolean;
  /** Allow images */
  allowImages?: boolean;
  /** Allow video/audio elements */
  allowVideos?: boolean;
  /** Additional allowed HTML tags (forbidden dangerous tags are always excluded) */
  additionalTags?: string[];
  /** Strip all inline styles */
  stripStyles?: boolean;
  /** Strip all CSS classes */
  stripClasses?: boolean;
  /** Class prefix to keep (e.g. 'cb-'). Pass '' to keep all non-empty safe class names. */
  keepClassPrefix?: string;
  /** Maximum element nesting depth */
  maxDepth?: number;
  /** Optional DOM window for explicit JSDOM/SSR DOMPurify execution */
  domWindow?: Parameters<typeof createDOMPurify>[0];
}

const DEFAULT_OPTIONS: Required<Omit<SanitizeOptions, 'domWindow'>> = {
  allowIframes: true,
  allowTables: true,
  allowImages: true,
  allowVideos: true,
  additionalTags: [],
  stripStyles: false,
  stripClasses: false,
  keepClassPrefix: 'cb-',
  maxDepth: 20,
};

export const TRUSTED_IFRAME_SANDBOX =
  'allow-scripts allow-same-origin allow-presentation allow-popups';
export const TRUSTED_IFRAME_REFERRER_POLICY = 'strict-origin-when-cross-origin';

const TRUSTED_IFRAME_ALLOW_TOKENS = new Set([
  'accelerometer',
  'autoplay',
  'clipboard-write',
  'encrypted-media',
  'gyroscope',
  'picture-in-picture',
  'web-share',
]);

/** Allowed HTML content and Authorly block tags */
const ALLOWED_TAGS = new Set([
  // Block elements
  'p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li', 'input',
  'blockquote', 'cite', 'aside', 'pre', 'code',
  'hr', 'br',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
  'figure', 'figcaption',
  'details', 'summary',
  // Inline elements
  'strong', 'b', 'em', 'i', 'u', 's', 'del', 'strike',
  'a', 'span', 'mark', 'sub', 'sup', 'time', 'small', 'kbd',
  'img', 'video', 'audio', 'source', 'iframe',
]);

/** Legacy tag normalization */
const TAG_CONVERSIONS: Record<string, string> = {
  b: 'strong',
  i: 'em',
  strike: 's',
  del: 's',
};

/** HTML void elements */
const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'source', 'col']);

/** Tags whose subtrees must always be stripped completely (never unwrapped) */
const STRIP_WITH_CONTENT_TAGS = new Set([
  'script', 'style', 'svg', 'math', 'noscript', 'template', 'textarea', 'title', 'xmp',
  'noembed', 'noframes', 'plaintext', 'listing',
  'object', 'embed', 'applet', 'frame', 'frameset', 'base', 'meta', 'link', 'head',
  'form', 'option', 'select', 'button', 'canvas', 'portal', 'slot', 'menuitem', 'marquee',
]);

const GLOBAL_ALLOWED_ATTRS = new Set(['class', 'id']);

const TAG_ALLOWED_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel', 'title']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'loading', 'srcset', 'sizes', 'style']),
  video: new Set(['src', 'poster', 'controls', 'width', 'height']),
  audio: new Set(['src', 'controls']),
  source: new Set(['src', 'type']),
  iframe: new Set([
    'src', 'width', 'height', 'frameborder', 'allowfullscreen',
    'title', 'allow', 'sandbox', 'referrerpolicy', 'loading',
  ]),
  input: new Set(['type', 'checked', 'disabled', 'tabindex', 'aria-label']),
  td: new Set(['colspan', 'rowspan', 'style']),
  th: new Set(['colspan', 'rowspan', 'scope', 'style']),
  ol: new Set(['start', 'type']),
  details: new Set(['open']),
  time: new Set(['datetime']),
  pre: new Set(['data-language']),
  code: new Set(['data-language']),
  p: new Set(['style']),
  h1: new Set(['style']),
  h2: new Set(['style']),
  h3: new Set(['style']),
  h4: new Set(['style']),
  h5: new Set(['style']),
  h6: new Set(['style']),
  div: new Set(['style']),
  span: new Set(['style']),
  li: new Set(['style']),
  blockquote: new Set(['style', 'cite']),
  aside: new Set(['style']),
  figure: new Set(['style']),
};

const ALLOWED_DATA_ATTRS = new Set([
  'data-language',
  'data-block-type',
  'data-callout-type',
  'data-callout-icon',
  'data-callout-title',
  'data-callout-body',
  'data-align',
  'data-date',
  'data-time',
  'data-hour',
  'data-minute',
  'data-period',
  'data-timezone',
  'data-format',
  'data-url',
  'data-checked',
  'data-heading-level',
  'data-style',
  'data-divider-style',
  'data-list-type',
  'data-public-id',
  'data-width',
  'data-height',
  'data-excalidraw-elements',
  'data-excalidraw-appstate',
]);

const ALLOWED_CSS_PROPERTIES = new Set([
  'color',
  'background-color',
  'font-weight',
  'font-style',
  'font-size',
  'font-family',
  'text-decoration',
  'text-align',
  'vertical-align',
  'width',
  'height',
  'max-width',
]);

const IMAGE_ALLOWED_CSS_PROPERTIES = new Set(['width', 'height', 'max-width']);
const SAFE_DIMENSION_VALUE_REGEX = /^(?:\d+(?:\.\d+)?(?:px|%|em|rem|vw|vh)|auto|inherit)$/i;

const DOM_CLOBBERING_IDS = new Set([
  'document', 'window', 'location', 'top', 'self', 'parent', 'frames',
  'cookie', 'domain', 'body', 'head', 'forms', 'images', 'links', 'scripts',
]);

const SAFE_DATA_IMAGE_REGEX =
  /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i;

const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/;
const VIMEO_ID_REGEX = /^\d{1,15}$/;
const DAILYMOTION_ID_REGEX = /^[a-zA-Z0-9]{4,20}$/;

function buildSafeEmbedParams(
  searchParams: URLSearchParams,
  allowedParams: Record<string, RegExp>,
  remapTimeKey?: string,
): string {
  const out = new URLSearchParams();
  for (const [key, pattern] of Object.entries(allowedParams)) {
    const val = searchParams.get(key);
    if (val !== null && pattern.test(val)) {
      out.set(key, val);
    }
  }
  if (remapTimeKey) {
    const t = searchParams.get('t');
    if (t !== null && !out.has(remapTimeKey)) {
      const match = t.match(/^(\d{1,7})s?$/i);
      if (match) {
        out.set(remapTimeKey, match[1]);
      }
    }
  }
  const serialized = out.toString();
  return serialized ? `?${serialized}` : '';
}

const YOUTUBE_ALLOWED_PARAMS: Record<string, RegExp> = {
  start: /^\d{1,7}$/,
  end: /^\d{1,7}$/,
  autoplay: /^[01]$/,
  controls: /^[01]$/,
  loop: /^[01]$/,
  mute: /^[01]$/,
  rel: /^[01]$/,
  modestbranding: /^[01]$/,
  cc_load_policy: /^[01]$/,
};

const VIMEO_ALLOWED_PARAMS: Record<string, RegExp> = {
  h: /^[a-zA-Z0-9]{6,20}$/,
  autoplay: /^[01]$/,
  loop: /^[01]$/,
  muted: /^[01]$/,
  title: /^[01]$/,
  byline: /^[01]$/,
  portrait: /^[01]$/,
  controls: /^[01]$/,
};

const DAILYMOTION_ALLOWED_PARAMS: Record<string, RegExp> = {
  start: /^\d{1,7}$/,
  autoplay: /^(?:0|1|true|false)$/i,
  mute: /^(?:0|1|true|false)$/i,
  controls: /^(?:0|1|true|false)$/i,
  'queue-enable': /^(?:0|1|true|false)$/i,
};

interface CachedPurifier {
  purify: ReturnType<typeof createDOMPurify>;
  activeOpts: Required<Omit<SanitizeOptions, 'domWindow'>>;
}

const purifierCache = new WeakMap<object, CachedPurifier>();

/**
 * Pure string HTML entity escaper (SSR-safe, escapes quotes as well as < > &).
 */
export function escapeHtmlText(text: string): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Decode common HTML character references before URL/CSS validation in SSR.
 */
function decodeBasicEntities(value: string): string {
  return value.replace(
    /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp|colon|tab|newline);?/gi,
    (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower.startsWith('#x')) {
        const code = parseInt(lower.slice(2), 16);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      if (lower.startsWith('#')) {
        const code = parseInt(lower.slice(1), 10);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : match;
      }
      switch (lower) {
        case 'amp': return '&';
        case 'lt': return '<';
        case 'gt': return '>';
        case 'quot': return '"';
        case 'apos': return "'";
        case 'nbsp': return ' ';
        case 'colon': return ':';
        case 'tab': return '\t';
        case 'newline': return '\n';
        default: return match;
      }
    },
  );
}

/**
 * Validate and normalize an iframe embed URL against approved video platforms
 * (YouTube, Vimeo, Dailymotion) per `SEC-008` / `DEC-008`.
 */
export function getSafeEmbedUrl(rawUrl: string): string | null {
  if (typeof rawUrl !== 'string') return null;
  // Strip ASCII control characters before parsing
  // eslint-disable-next-line no-control-regex
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]+/g, '').trim();
  if (!cleaned || /[<>"]/.test(cleaned)) return null;

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }
  if (parsed.username || parsed.password) {
    return null;
  }

  const host = parsed.hostname.toLowerCase();

  // YouTube (youtube.com, youtube-nocookie.com, youtu.be)
  if (
    host === 'youtube.com' ||
    host === 'www.youtube.com' ||
    host === 'm.youtube.com' ||
    host === 'youtube-nocookie.com' ||
    host === 'www.youtube-nocookie.com'
  ) {
    const useNoCookie = host.includes('youtube-nocookie.com');
    const canonicalHost = useNoCookie ? 'www.youtube-nocookie.com' : 'www.youtube.com';

    let videoId: string | null = null;
    if (parsed.pathname === '/watch') {
      videoId = parsed.searchParams.get('v');
    } else if (parsed.pathname.startsWith('/embed/')) {
      videoId = parsed.pathname.slice('/embed/'.length).split('/')[0] || null;
    } else if (parsed.pathname.startsWith('/shorts/')) {
      videoId = parsed.pathname.slice('/shorts/'.length).split('/')[0] || null;
    } else if (parsed.pathname.startsWith('/live/')) {
      videoId = parsed.pathname.slice('/live/'.length).split('/')[0] || null;
    }

    if (videoId && YOUTUBE_ID_REGEX.test(videoId)) {
      const query = buildSafeEmbedParams(parsed.searchParams, YOUTUBE_ALLOWED_PARAMS, 'start');
      return `https://${canonicalHost}/embed/${videoId}${query}`;
    }
    return null;
  }

  if (host === 'youtu.be') {
    const videoId = parsed.pathname.replace(/^\/+/, '').split('/')[0] || '';
    if (YOUTUBE_ID_REGEX.test(videoId)) {
      const query = buildSafeEmbedParams(parsed.searchParams, YOUTUBE_ALLOWED_PARAMS, 'start');
      return `https://www.youtube.com/embed/${videoId}${query}`;
    }
    return null;
  }

  // Vimeo (vimeo.com, player.vimeo.com) — preserves unlisted path hash as `?h=`
  if (host === 'vimeo.com' || host === 'www.vimeo.com' || host === 'player.vimeo.com') {
    const path = parsed.pathname.replace(/^\/+/, '');
    const match = path.match(/^(?:video\/)?(\d{1,15})(?:\/([a-zA-Z0-9]+))?(?:\/|$)/);
    if (match && VIMEO_ID_REGEX.test(match[1])) {
      const mergedParams = new URLSearchParams(parsed.searchParams);
      if (match[2] && !mergedParams.has('h')) {
        mergedParams.set('h', match[2]);
      }
      const query = buildSafeEmbedParams(mergedParams, VIMEO_ALLOWED_PARAMS);
      return `https://player.vimeo.com/video/${match[1]}${query}`;
    }
    return null;
  }

  // Dailymotion (dailymotion.com, geo.dailymotion.com)
  if (host === 'dailymotion.com' || host === 'www.dailymotion.com' || host === 'geo.dailymotion.com') {
    const path = parsed.pathname.replace(/^\/+/, '');
    const match = path.match(/^(?:embed\/)?video\/([a-zA-Z0-9]{4,20})(?:[_/?#]|$)/);
    if (match && DAILYMOTION_ID_REGEX.test(match[1])) {
      const query = buildSafeEmbedParams(parsed.searchParams, DAILYMOTION_ALLOWED_PARAMS);
      return `https://www.dailymotion.com/embed/video/${match[1]}${query}`;
    }
    return null;
  }

  return null;
}

/**
 * Validate and sanitize a URL for the given element context.
 * Returns the cleaned safe URL string or `null` if rejected.
 */
export function sanitizeUrl(rawUrl: string, context: UrlContext = 'link'): string | null {
  if (typeof rawUrl !== 'string') return null;

  // eslint-disable-next-line no-control-regex
  const cleaned = rawUrl.replace(/[\u0000-\u001F\u007F]+/g, '').trim();
  if (!cleaned || /[<>"]/.test(cleaned)) return null;

  if (context === 'iframe') {
    return getSafeEmbedUrl(cleaned);
  }

  // Collapse whitespace/control characters when checking scheme prefixes so obfuscations
  // like "java script:" or "java\tscript:" cannot bypass protocol checks.
  // eslint-disable-next-line no-control-regex
  const schemeProbe = cleaned.replace(/[\u0000-\u0020]+/g, '');

  // Safe raster base64 data URLs allowed ONLY for images
  if (/^data:/i.test(schemeProbe)) {
    if (context === 'image' && SAFE_DATA_IMAGE_REGEX.test(cleaned)) {
      return cleaned;
    }
    return null;
  }

  // Detect any scheme before path/query/fragment delimiters
  const prefixBeforeDelimiter = schemeProbe.split(/[/?#]/, 1)[0];
  const explicitSchemeMatch = prefixBeforeDelimiter.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);

  if (explicitSchemeMatch) {
    const scheme = explicitSchemeMatch[1].toLowerCase();

    if (scheme === 'http' || scheme === 'https') {
      try {
        const parsed = new URL(cleaned);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          return cleaned;
        }
      } catch {
        return null;
      }
      return null;
    }

    if (context === 'link' && (scheme === 'mailto' || scheme === 'tel')) {
      const target = cleaned.slice(cleaned.indexOf(':') + 1).trim();
      if (!target || /[<>"'`]/.test(target)) return null;
      return `${scheme}:${target}`;
    }

    // Reject javascript:, vbscript:, file:, blob:, data:, etc.
    return null;
  }

  // Reject bare backslash tricks (e.g. \javascript:)
  if (cleaned.startsWith('\\')) return null;

  // Reject protocol-relative URLs unless they parse cleanly as https URLs
  if (cleaned.startsWith('//')) {
    try {
      const parsed = new URL(`https:${cleaned}`);
      return parsed.hostname ? cleaned : null;
    } catch {
      return null;
    }
  }

  // Allow safe relative URLs (#anchor, /path, ./path, ../path, filename)
  if (/[:]/i.test(prefixBeforeDelimiter)) {
    return null;
  }
  return cleaned;
}

/**
 * Boolean check for URL safety in a given context.
 */
export function isSafeUrl(url: string, context: UrlContext = 'link'): boolean {
  return sanitizeUrl(url, context) !== null;
}

/**
 * Validate every candidate URL in an `img[srcset]` attribute following HTML5 srcset rules.
 * Preserves URLs containing commas without spaces (e.g. Cloudinary `/upload/w_480,q_auto,f_auto/`
 * and `data:image/png;base64,...`) while splitting strictly at candidate delimiters.
 */
export function sanitizeSrcset(srcset: string): string | null {
  if (typeof srcset !== 'string' || !srcset.trim()) return null;

  const s = srcset;
  const len = s.length;
  const kept: string[] = [];
  let i = 0;

  while (i < len) {
    // Skip leading whitespace and candidate-separator commas
    while (i < len && (/\s/.test(s[i]) || s[i] === ',')) {
      i++;
    }
    if (i >= len) break;

    // Scan URL token up to whitespace
    const urlStart = i;
    while (i < len && !/\s/.test(s[i])) {
      i++;
    }
    let rawCandidateUrl = s.slice(urlStart, i);

    let hasTrailingComma = false;
    if (rawCandidateUrl.endsWith(',')) {
      // Trailing comma ends this candidate without a descriptor (e.g., "img1.png, img2.png")
      hasTrailingComma = true;
      rawCandidateUrl = rawCandidateUrl.slice(0, -1);
    }

    const safeCandidate = sanitizeUrl(rawCandidateUrl, 'image');
    if (!safeCandidate) {
      return null;
    }

    if (hasTrailingComma) {
      kept.push(safeCandidate);
      continue;
    }

    // Skip whitespace between URL and optional descriptor
    while (i < len && /\s/.test(s[i])) {
      i++;
    }

    if (i >= len) {
      kept.push(safeCandidate);
      break;
    }

    if (s[i] === ',') {
      i++;
      kept.push(safeCandidate);
      continue;
    }

    // Scan optional width/pixel-density descriptor (up to whitespace or ',')
    const descStart = i;
    while (i < len && !/\s/.test(s[i]) && s[i] !== ',') {
      i++;
    }
    const descriptor = s.slice(descStart, i);
    if (!/^(?:[1-9]\d*w|\d+(?:\.\d+)?x)$/i.test(descriptor)) {
      return null;
    }

    // After descriptor, expect whitespace/comma/EOF (any extra token before comma is invalid)
    while (i < len && /\s/.test(s[i])) {
      i++;
    }
    if (i < len) {
      if (s[i] === ',') {
        i++;
      } else {
        return null;
      }
    }

    kept.push(`${safeCandidate} ${descriptor}`);
  }

  return kept.length > 0 ? kept.join(', ') : null;
}

/**
 * Sanitize inline CSS style declarations against an explicit property allowlist.
 */
export function sanitizeCssText(
  cssText: string,
  allowedProperties: Set<string> = ALLOWED_CSS_PROPERTIES,
): string {
  if (typeof cssText !== 'string' || !cssText.trim()) return '';

  // Strip comments before inspecting declarations
  const stripped = cssText.replace(/\/\*[\s\S]*?\*\//g, '');
  const safeDeclarations: string[] = [];

  for (const decl of stripped.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;

    const property = decl.slice(0, colonIdx).trim().toLowerCase();
    const rawValue = decl.slice(colonIdx + 1).trim();
    if (!property || !rawValue) continue;
    if (!/^[a-z-]+$/.test(property) || !allowedProperties.has(property)) {
      continue;
    }

    // Reject CSS escapes, unclosed comments, url(), expression(), scripts, bindings, braces, quotes with < >
    // eslint-disable-next-line no-control-regex
    const normalizedForCheck = rawValue.replace(/[\u0000-\u0020]+/g, '').toLowerCase();
    if (
      rawValue.includes('\\') ||
      rawValue.includes('/*') ||
      /[{}<>:]/.test(rawValue) ||
      normalizedForCheck.includes('url(') ||
      normalizedForCheck.includes('expression(') ||
      normalizedForCheck.includes('javascript:') ||
      normalizedForCheck.includes('vbscript:') ||
      normalizedForCheck.includes('-moz-binding') ||
      normalizedForCheck.includes('behavior') ||
      normalizedForCheck.includes('@import')
    ) {
      continue;
    }

    if (property === 'font-family' && !/^[a-zA-Z0-9\s,'"-]+$/.test(rawValue)) {
      continue;
    }

    if (
      (property === 'width' || property === 'height' || property === 'max-width') &&
      !SAFE_DIMENSION_VALUE_REGEX.test(rawValue)
    ) {
      continue;
    }

    safeDeclarations.push(`${property}: ${rawValue}`);
  }

  return safeDeclarations.join('; ');
}

function sanitizeIdValue(idValue: string): string | null {
  const trimmed = idValue.trim();
  if (!trimmed || !/^[a-zA-Z0-9_-]{1,80}$/.test(trimmed)) return null;
  if (DOM_CLOBBERING_IDS.has(trimmed.toLowerCase())) return null;
  return trimmed;
}

function sanitizeClassValue(
  classValue: string,
  tagName: string,
  opts: Required<Omit<SanitizeOptions, 'domWindow'>>,
): string | null {
  if (opts.stripClasses) return null;
  const classes = classValue.split(/\s+/).filter(c => /^[a-zA-Z0-9_-]+$/.test(c));
  if (classes.length === 0) return null;

  if (!opts.keepClassPrefix) {
    return classes.join(' ');
  }

  const kept = classes.filter(
    c =>
      c.startsWith(opts.keepClassPrefix) ||
      c.startsWith('cb-') ||
      c.startsWith('cbr-') ||
      ((tagName === 'code' || tagName === 'pre') && c.startsWith('language-')),
  );

  return kept.length > 0 ? kept.join(' ') : null;
}

function sanitizeIframeAllow(allowValue: string): string | null {
  const tokens = allowValue
    .split(';')
    .map(t => t.trim().toLowerCase())
    .filter(t => TRUSTED_IFRAME_ALLOW_TOKENS.has(t));
  return tokens.length > 0 ? tokens.join('; ') : null;
}

function isSafeJsonDataAttr(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || (!trimmed.startsWith('[') && !trimmed.startsWith('{'))) {
    return false;
  }
  try {
    JSON.parse(trimmed);
    return true;
  } catch {
    return false;
  }
}

function getAllCandidateAllowedAttrs(): string[] {
  const all = new Set<string>([...GLOBAL_ALLOWED_ATTRS, ...ALLOWED_DATA_ATTRS]);
  for (const attrSet of Object.values(TAG_ALLOWED_ATTRS)) {
    for (const attr of attrSet) {
      all.add(attr);
    }
  }
  return Array.from(all);
}

const ALL_CANDIDATE_ALLOWED_ATTRS = getAllCandidateAllowedAttrs();

/**
 * Evaluate a single attribute against per-tag & security policy.
 * Returns normalized attribute string value, or `null` if attribute should be removed.
 */
function filterSingleAttribute(
  tagName: string,
  attrName: string,
  attrValue: string,
  opts: Required<Omit<SanitizeOptions, 'domWindow'>>,
): string | null {
  const name = attrName.toLowerCase();
  if (name.startsWith('on')) return null;

  if (name === 'id') {
    return sanitizeIdValue(attrValue);
  }
  if (name === 'class') {
    return sanitizeClassValue(attrValue, tagName, opts);
  }

  if (name.startsWith('data-')) {
    if (!ALLOWED_DATA_ATTRS.has(name)) return null;
    if (name === 'data-url') {
      return sanitizeUrl(attrValue, 'link');
    }
    if (name === 'data-excalidraw-elements' || name === 'data-excalidraw-appstate') {
      return tagName === 'div' && isSafeJsonDataAttr(attrValue) ? attrValue : null;
    }
    if (name === 'data-language' && !/^[a-zA-Z0-9_+#-]{1,40}$/.test(attrValue.trim())) {
      return null;
    }
    if ((name === 'data-callout-type' || name === 'data-align') && !/^[a-zA-Z0-9_-]{1,40}$/.test(attrValue.trim())) {
      return null;
    }
    return attrValue;
  }

  const tagAllowed = TAG_ALLOWED_ATTRS[tagName];
  if (!tagAllowed || !tagAllowed.has(name)) {
    return null;
  }

  if (name === 'style') {
    if (opts.stripStyles) return null;
    const allowedProps = tagName === 'img' ? IMAGE_ALLOWED_CSS_PROPERTIES : ALLOWED_CSS_PROPERTIES;
    const cleanCss = sanitizeCssText(attrValue, allowedProps);
    return cleanCss || null;
  }

  if (tagName === 'a' && name === 'href') {
    return sanitizeUrl(attrValue, 'link');
  }
  if (tagName === 'a' && name === 'target') {
    const t = attrValue.trim().toLowerCase();
    return t === '_blank' || t === '_self' ? t : null;
  }

  if (tagName === 'img') {
    if (name === 'src') return sanitizeUrl(attrValue, 'image');
    if (name === 'srcset') return sanitizeSrcset(attrValue);
    if (name === 'sizes' && (/[<>;]|url\(|javascript:|vbscript:/i.test(attrValue) || attrValue.length > 300)) {
      return null;
    }
    if ((name === 'width' || name === 'height') && !/^\d{1,5}(?:px|%)?$/i.test(attrValue.trim())) {
      return null;
    }
    if (name === 'loading') {
      const l = attrValue.trim().toLowerCase();
      return l === 'lazy' || l === 'eager' ? l : null;
    }
  }

  if (tagName === 'video' || tagName === 'audio' || tagName === 'source') {
    if (name === 'src') return sanitizeUrl(attrValue, 'media');
    if (name === 'poster') return sanitizeUrl(attrValue, 'image');
    if ((name === 'width' || name === 'height') && !/^\d{1,5}(?:px|%)?$/i.test(attrValue.trim())) {
      return null;
    }
  }

  if (tagName === 'iframe') {
    if (name === 'src') return getSafeEmbedUrl(attrValue);
    if (name === 'allow') return sanitizeIframeAllow(attrValue);
    if (name === 'sandbox') return TRUSTED_IFRAME_SANDBOX;
    if (name === 'referrerpolicy') return TRUSTED_IFRAME_REFERRER_POLICY;
    if ((name === 'width' || name === 'height') && !/^\d{1,5}(?:px|%)?$/i.test(attrValue.trim())) {
      return null;
    }
  }

  if (tagName === 'input') {
    if (name === 'type') {
      return attrValue.trim().toLowerCase() === 'checkbox' ? 'checkbox' : null;
    }
    if (name === 'tabindex') {
      return /^-?\d{1,3}$/.test(attrValue.trim()) ? attrValue.trim() : null;
    }
  }

  if ((name === 'colspan' || name === 'rowspan') && !/^\d{1,3}$/.test(attrValue.trim())) {
    return null;
  }

  return attrValue;
}

/**
 * Resolve effective tag allowlist taking options into account.
 */
function buildEffectiveTagAllowlist(opts: Required<Omit<SanitizeOptions, 'domWindow'>>): Set<string> {
  const tags = new Set<string>(ALLOWED_TAGS);
  for (const extra of opts.additionalTags) {
    const cleanExtra = extra.trim().toLowerCase();
    if (cleanExtra && /^[a-z][a-z0-9-]*$/.test(cleanExtra) && !STRIP_WITH_CONTENT_TAGS.has(cleanExtra)) {
      tags.add(cleanExtra);
    }
  }
  if (!opts.allowIframes) tags.delete('iframe');
  if (!opts.allowImages) tags.delete('img');
  if (!opts.allowVideos) {
    tags.delete('video');
    tags.delete('audio');
    tags.delete('source');
  }
  if (!opts.allowTables) {
    for (const t of ['table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col']) {
      tags.delete(t);
    }
  }
  return tags;
}

function createCachedPurifier(win: Parameters<typeof createDOMPurify>[0]): CachedPurifier {
  const purify = createDOMPurify(win);
  const entry: CachedPurifier = { purify, activeOpts: DEFAULT_OPTIONS };

  if (purify.isSupported) {
    // Register Authorly hooks ONCE per isolated DOMPurify instance (never calling removeAllHooks)
    purify.addHook('afterSanitizeAttributes', (node) => {
      if (!node || node.nodeType !== 1) return;
      const currentOpts = entry.activeOpts;
      const element = node as Element;
      const rawTag = element.tagName.toLowerCase();

      // Enforce checkbox-only rule for <input>
      if (rawTag === 'input') {
        const typeAttr = (element.getAttribute('type') || '').trim().toLowerCase();
        if (typeAttr !== 'checkbox') {
          element.parentNode?.removeChild(element);
          return;
        }
      }

      // Enforce YouTube/Vimeo/Dailymotion origin allowlist and mandatory sandbox on <iframe>
      if (rawTag === 'iframe') {
        const src = element.getAttribute('src') || '';
        const safeEmbed = getSafeEmbedUrl(src);
        if (!currentOpts.allowIframes || !safeEmbed) {
          element.parentNode?.removeChild(element);
          return;
        }
        element.setAttribute('src', safeEmbed);
        element.setAttribute('sandbox', TRUSTED_IFRAME_SANDBOX);
        element.setAttribute('referrerpolicy', TRUSTED_IFRAME_REFERRER_POLICY);
        element.textContent = '';
      }

      // Filter attributes per tag policy
      const attrs = Array.from(element.attributes);
      for (const attr of attrs) {
        const filtered = filterSingleAttribute(rawTag, attr.name, attr.value, currentOpts);
        if (filtered === null) {
          element.removeAttribute(attr.name);
        } else if (filtered !== attr.value) {
          element.setAttribute(attr.name, filtered);
        }
      }

      // Enforce rel="noopener noreferrer" on target="_blank" anchors
      if (rawTag === 'a' && element.getAttribute('target') === '_blank') {
        const existingRel = (element.getAttribute('rel') || '').split(/\s+/).filter(Boolean);
        const relSet = new Set(existingRel);
        relSet.add('noopener');
        relSet.add('noreferrer');
        element.setAttribute('rel', Array.from(relSet).join(' '));
      }
    });

    purify.addHook('afterSanitizeElements', (node) => {
      if (!node || node.nodeType !== 1) return;
      const currentOpts = entry.activeOpts;
      const element = node as Element;
      const rawTag = element.tagName.toLowerCase();

      let depth = 0;
      let current: Element | null = element;
      while (current.parentElement) {
        depth++;
        if (depth > currentOpts.maxDepth) {
          const textNode = element.ownerDocument.createTextNode(element.textContent || '');
          element.parentNode?.replaceChild(textNode, element);
          return;
        }
        current = current.parentElement;
      }

      const targetTag = TAG_CONVERSIONS[rawTag];
      if (targetTag && element.parentNode) {
        const replacement = element.ownerDocument.createElement(targetTag);
        for (const attr of Array.from(element.attributes)) {
          replacement.setAttribute(attr.name, attr.value);
        }
        while (element.firstChild) {
          replacement.appendChild(element.firstChild);
        }
        element.parentNode.replaceChild(replacement, element);
      }
    });
  }

  return entry;
}

/**
 * Browser / DOM sanitization via DOMPurify with strict Authorly hooks.
 */
function sanitizeWithDomPurify(
  html: string,
  win: Parameters<typeof createDOMPurify>[0],
  opts: Required<Omit<SanitizeOptions, 'domWindow'>>,
): string | null {
  let entry = purifierCache.get(win as object);
  if (!entry) {
    entry = createCachedPurifier(win);
    purifierCache.set(win as object, entry);
  }

  if (!entry.purify.isSupported) {
    return null;
  }

  const effectiveTags = buildEffectiveTagAllowlist(opts);
  const allowedTagList = Array.from(effectiveTags);

  const prevOpts = entry.activeOpts;
  entry.activeOpts = opts;
  try {
    return entry.purify.sanitize(html, {
      ALLOWED_TAGS: allowedTagList,
      ALLOWED_ATTR: ALL_CANDIDATE_ALLOWED_ATTRS,
      FORBID_TAGS: Array.from(STRIP_WITH_CONTENT_TAGS),
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
      ALLOW_UNKNOWN_PROTOCOLS: false,
      RETURN_TRUSTED_TYPE: false,
    });
  } finally {
    entry.activeOpts = prevOpts;
  }
}

// ============================================================================
// SSR Fallback Sanitizer (Fail-closed state-machine tokenizer, zero DOM)
// ============================================================================

function findClosingTagEnd(html: string, fromIndex: number, tagName: string): number {
  const lower = html.toLowerCase();
  let pos = fromIndex;
  let nesting = 1;
  const openToken = `<${tagName}`;
  const closeToken = `</${tagName}`;

  // Track nested tags for foreign/template elements so nested <svg><svg></svg>...</svg>
  // cannot leak inner markup early. (iframe is rawtext in HTML5 and does not nest.)
  const tracksNesting = tagName === 'svg' || tagName === 'math' || tagName === 'template';

  while (pos < html.length) {
    const nextClose = lower.indexOf(closeToken, pos);
    if (nextClose === -1) {
      return html.length;
    }

    if (tracksNesting) {
      const nextOpen = lower.indexOf(openToken, pos);
      if (nextOpen !== -1 && nextOpen < nextClose) {
        const afterOpen = lower[nextOpen + openToken.length];
        if (!afterOpen || /[\s/>]/.test(afterOpen)) {
          const openTagGt = html.indexOf('>', nextOpen + openToken.length);
          const isSelfClosing =
            openTagGt !== -1 && /\/\s*$/.test(html.slice(nextOpen + openToken.length, openTagGt));
          if (!isSelfClosing) {
            nesting++;
          }
          pos = openTagGt !== -1 ? openTagGt + 1 : nextOpen + openToken.length;
          continue;
        }
      }
    }

    const afterCloseIdx = nextClose + closeToken.length;
    const afterCloseChar = lower[afterCloseIdx];
    if (afterCloseChar && /[\s/>]/.test(afterCloseChar)) {
      const gtIdx = html.indexOf('>', afterCloseIdx);
      if (gtIdx === -1) return html.length;
      nesting--;
      pos = gtIdx + 1;
      if (nesting <= 0) {
        return pos;
      }
      continue;
    }

    pos = nextClose + closeToken.length;
  }

  return html.length;
}

interface ParsedOpenTag {
  tagName: string;
  attrs: Array<{ name: string; value: string }>;
  selfClosing: boolean;
  endIndex: number;
}

function parseOpenTagAt(html: string, startLt: number): ParsedOpenTag | null {
  const len = html.length;
  let i = startLt + 1;
  const nameStart = i;
  while (i < len && /[a-zA-Z0-9:-]/.test(html[i])) {
    i++;
  }
  const rawName = html.slice(nameStart, i).toLowerCase();
  if (!rawName || !/^[a-z]/.test(rawName)) {
    return null;
  }

  const attrs: Array<{ name: string; value: string }> = [];
  let selfClosing = false;

  while (i < len) {
    // Skip whitespace and stray slashes between attributes (e.g. <img/src=x>)
    while (i < len && (/\s/.test(html[i]) || html[i] === '/')) {
      if (html[i] === '/' && html[i + 1] === '>') {
        selfClosing = true;
        return { tagName: rawName, attrs, selfClosing, endIndex: i + 2 };
      }
      i++;
    }

    if (i >= len) {
      return { tagName: rawName, attrs, selfClosing, endIndex: len };
    }

    if (html[i] === '>') {
      return { tagName: rawName, attrs, selfClosing, endIndex: i + 1 };
    }

    // Stop if another tag opens abruptly inside malformed syntax
    if (html[i] === '<') {
      return { tagName: rawName, attrs, selfClosing, endIndex: i };
    }

    // Attribute name
    const attrNameStart = i;
    while (i < len && !/[\s=/>"']/.test(html[i]) && html[i] !== '<') {
      i++;
    }
    const attrName = html.slice(attrNameStart, i).toLowerCase();
    if (!attrName) {
      i++;
      continue;
    }

    while (i < len && /\s/.test(html[i])) i++;

    let attrValue = '';
    if (i < len && html[i] === '=') {
      i++;
      while (i < len && /\s/.test(html[i])) i++;
      if (i < len && (html[i] === '"' || html[i] === "'")) {
        const quote = html[i++];
        const valStart = i;
        while (i < len && html[i] !== quote) {
          i++;
        }
        attrValue = html.slice(valStart, i);
        if (i < len && html[i] === quote) i++;
      } else {
        const valStart = i;
        while (i < len && !/[\s>]/.test(html[i]) && html[i] !== '<') {
          i++;
        }
        attrValue = html.slice(valStart, i);
      }
    }

    attrs.push({ name: attrName, value: decodeBasicEntities(attrValue) });
  }

  return { tagName: rawName, attrs, selfClosing, endIndex: len };
}

function escapeSsrTextSegment(segment: string): string {
  // Escape literal < and > and lone & without double-escaping existing character references
  return segment
    .replace(/&(?!([a-zA-Z0-9]+|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeSsrHtml(
  html: string,
  opts: Required<Omit<SanitizeOptions, 'domWindow'>>,
): string {
  const effectiveTags = buildEffectiveTagAllowlist(opts);
  const openStack: string[] = [];
  const out: string[] = [];
  let i = 0;

  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      out.push(escapeSsrTextSegment(html.slice(i)));
      break;
    }

    if (lt > i) {
      out.push(escapeSsrTextSegment(html.slice(i, lt)));
    }

    // Comment <!-- ... --> (including HTML5 abrupt <!-->, <!--->, and bang --!> closings)
    if (html.startsWith('<!--', lt)) {
      if (html.startsWith('<!-->', lt)) {
        i = lt + 5;
      } else if (html.startsWith('<!--->', lt)) {
        i = lt + 6;
      } else {
        const stdEnd = html.indexOf('-->', lt + 4);
        const bangEnd = html.indexOf('--!>', lt + 4);
        if (stdEnd === -1 && bangEnd === -1) {
          i = html.length;
        } else if (stdEnd !== -1 && (bangEnd === -1 || stdEnd < bangEnd)) {
          i = stdEnd + 3;
        } else {
          i = bangEnd + 4;
        }
      }
      continue;
    }

    // Declaration / CDATA / Processing instruction <!...> or <?...>
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const declEnd = html.indexOf('>', lt + 2);
      i = declEnd === -1 ? html.length : declEnd + 1;
      continue;
    }

    // Closing tag </tag>
    if (html[lt + 1] === '/') {
      const gt = html.indexOf('>', lt + 2);
      if (gt === -1) {
        break;
      }
      const closeNameRaw = html.slice(lt + 2, gt).trim().split(/\s+/)[0].toLowerCase();
      const closeName = TAG_CONVERSIONS[closeNameRaw] || closeNameRaw;

      const stackIdx = openStack.lastIndexOf(closeName);
      if (stackIdx !== -1) {
        while (openStack.length > stackIdx) {
          const popped = openStack.pop()!;
          out.push(`</${popped}>`);
        }
      }
      i = gt + 1;
      continue;
    }

    // Opening tag <tag ...>
    if (!html[lt + 1] || !/[a-zA-Z]/.test(html[lt + 1])) {
      // Stray '<' (e.g. <<script> or 1 < 2): escape literal '<' and move 1 char
      out.push('&lt;');
      i = lt + 1;
      continue;
    }

    const parsed = parseOpenTagAt(html, lt);
    if (!parsed) {
      out.push('&lt;');
      i = lt + 1;
      continue;
    }

    const rawTag = parsed.tagName;
    i = parsed.endIndex;

    // Forbidden dangerous subtrees: always strip tag and all inner raw content
    if (STRIP_WITH_CONTENT_TAGS.has(rawTag)) {
      if (!parsed.selfClosing) {
        i = findClosingTagEnd(html, i, rawTag);
      }
      continue;
    }

    const normalizedTag = TAG_CONVERSIONS[rawTag] || rawTag;

    // Disallowed non-dangerous tag: unwrap (preserve inner content recursively, or skip if disallowed table)
    if (!effectiveTags.has(normalizedTag)) {
      continue;
    }

    // Enforce max nesting depth
    if (openStack.length >= opts.maxDepth) {
      continue;
    }

    // Special validation for <input>: checkbox only
    if (normalizedTag === 'input') {
      const hasCheckboxType = parsed.attrs.some(
        a => a.name === 'type' && a.value.trim().toLowerCase() === 'checkbox',
      );
      if (!hasCheckboxType) {
        continue;
      }
    }

    // Special validation for <iframe>: YouTube / Vimeo / Dailymotion only + mandatory sandbox
    if (normalizedTag === 'iframe') {
      const srcAttr = parsed.attrs.find(a => a.name === 'src');
      const safeEmbed = srcAttr ? getSafeEmbedUrl(srcAttr.value) : null;
      if (!parsed.selfClosing) {
        // Always discard untrusted fallback HTML inside <iframe>...</iframe>
        i = findClosingTagEnd(html, i, rawTag);
      }
      if (!opts.allowIframes || !safeEmbed) {
        continue;
      }

      const cleanAttrs = new Map<string, string>();
      cleanAttrs.set('src', safeEmbed);
      const seenIframeAttrs = new Set<string>(['src']);
      for (const attr of parsed.attrs) {
        if (seenIframeAttrs.has(attr.name)) continue;
        seenIframeAttrs.add(attr.name);
        const val = filterSingleAttribute('iframe', attr.name, attr.value, opts);
        if (val !== null) {
          cleanAttrs.set(attr.name, val);
        }
      }
      cleanAttrs.set('sandbox', TRUSTED_IFRAME_SANDBOX);
      cleanAttrs.set('referrerpolicy', TRUSTED_IFRAME_REFERRER_POLICY);

      const serializedAttrs = Array.from(cleanAttrs.entries())
        .map(([k, v]) => `${k}="${escapeHtmlText(v)}"`)
        .join(' ');
      out.push(`<iframe ${serializedAttrs}></iframe>`);
      continue;
    }

    // Filter attributes using HTML5 first-attribute-wins rule for duplicates
    const cleanAttrs = new Map<string, string>();
    const seenAttrs = new Set<string>();
    for (const attr of parsed.attrs) {
      if (seenAttrs.has(attr.name)) continue;
      seenAttrs.add(attr.name);
      const filtered = filterSingleAttribute(normalizedTag, attr.name, attr.value, opts);
      if (filtered !== null) {
        cleanAttrs.set(attr.name, filtered);
      }
    }

    if (normalizedTag === 'a' && cleanAttrs.get('target') === '_blank') {
      const existingRel = (cleanAttrs.get('rel') || '').split(/\s+/).filter(Boolean);
      const relSet = new Set(existingRel);
      relSet.add('noopener');
      relSet.add('noreferrer');
      cleanAttrs.set('rel', Array.from(relSet).join(' '));
    }

    const attrParts: string[] = [];
    for (const [k, v] of cleanAttrs.entries()) {
      attrParts.push(v === '' && (k === 'controls' || k === 'checked' || k === 'disabled' || k === 'open')
        ? k
        : `${k}="${escapeHtmlText(v)}"`);
    }

    const attrSuffix = attrParts.length > 0 ? ` ${attrParts.join(' ')}` : '';
    const isVoid = VOID_TAGS.has(normalizedTag);

    // Per HTML5 rules, self-closing '/>' is ignored on non-void HTML elements
    if (isVoid) {
      out.push(`<${normalizedTag}${attrSuffix}>`);
    } else {
      out.push(`<${normalizedTag}${attrSuffix}>`);
      openStack.push(normalizedTag);
    }
  }

  // Close any unclosed open tags cleanly
  while (openStack.length > 0) {
    out.push(`</${openStack.pop()!}>`);
  }

  return out.join('');
}

/**
 * Sanitize untrusted HTML string using DOMPurify (browser/DOM) or
 * fail-closed allowlist sanitization (Node/SSR).
 */
export function sanitizeHtml(html: string, options: SanitizeOptions = {}): string {
  if (!html || typeof html !== 'string') return '';

  const { domWindow, ...rest } = options;
  const opts: Required<Omit<SanitizeOptions, 'domWindow'>> = {
    ...DEFAULT_OPTIONS,
    ...rest,
  };

  const targetWin =
    domWindow ||
    (typeof window !== 'undefined' && typeof document !== 'undefined' ? window : undefined);

  if (targetWin) {
    const purified = sanitizeWithDomPurify(html, targetWin, opts);
    if (purified !== null) {
      return purified;
    }
  }

  return sanitizeSsrHtml(html, opts);
}

/**
 * Clean Microsoft Word and Google Docs HTML noise before sanitization.
 */
function cleanOfficeContent(html: string): string {
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (bodyMatch) html = bodyMatch[1];

  html = html.replace(/<\/?o:[^>]*>/gi, '');
  html = html.replace(/<\/?w:[^>]*>/gi, '');
  html = html.replace(/<\/?m:[^>]*>/gi, '');
  html = html.replace(/<\/?st1:[^>]*>/gi, '');
  html = html.replace(/\s*xmlns:[a-z]+="[^"]*"/gi, '');
  html = html.replace(/mso-[^;:"']+:[^;:"']+;?/gi, '');
  html = html.replace(/class="?Mso[^">\s]*/gi, '');
  html = html.replace(/<b\s+id="docs-internal-guid-[^"]*"[^>]*>([\s\S]*?)<\/b>/gi, '$1');
  html = html.replace(/id="docs-internal-guid-[^"]*"/gi, '');
  html = html.replace(/<span[^>]*>\s*<\/span>/gi, '');
  html = html.replace(/<!--\[if[^\]]*\]>[\s\S]*?<!\[endif\]-->/gi, '');
  html = html.replace(/[ \t]{2,}/g, ' ');

  return html;
}

function isBlockElementTag(tagName: string): boolean {
  return new Set([
    'P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
    'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE',
    'TABLE', 'HR', 'DIV', 'FIGURE', 'DETAILS', 'ASIDE',
  ]).has(tagName.toUpperCase());
}

/**
 * Normalize already-sanitized pasted HTML so plain inline `<div>`s become `<p>`
 * and wrapper `<div>`s with block children unwrap cleanly for block pasting.
 */
function normalizePastedDivs(sanitizedHtml: string): string {
  if (typeof document === 'undefined' || !sanitizedHtml) {
    return sanitizedHtml;
  }

  const container = document.createElement('div');
  container.innerHTML = sanitizedHtml;

  const normalizeContainer = (parent: Node): void => {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      normalizeContainer(el);

      if (el.tagName === 'DIV') {
        const hasAuthorlyMeta =
          el.className.includes('cb-') || el.hasAttribute('data-block-type');
        if (hasAuthorlyMeta) continue;

        const hasBlockChild = Array.from(el.children).some(c => isBlockElementTag(c.tagName));
        if (hasBlockChild) {
          const frag = document.createDocumentFragment();
          while (el.firstChild) frag.appendChild(el.firstChild);
          parent.replaceChild(frag, el);
        } else {
          const p = document.createElement('p');
          while (el.firstChild) p.appendChild(el.firstChild);
          parent.replaceChild(p, el);
        }
      }
    }
  };

  normalizeContainer(container);
  return container.innerHTML;
}

/**
 * Sanitize pasted content from DataTransfer.
 */
export function sanitizePaste(
  dataTransfer: DataTransfer,
  options: SanitizeOptions = {},
): string {
  let html = dataTransfer.getData('text/html');

  if (html) {
    html = cleanOfficeContent(html);
    const sanitized = sanitizeHtml(html, options);
    return normalizePastedDivs(sanitized);
  }

  const text = dataTransfer.getData('text/plain');
  if (text) {
    return convertPlainTextToHtml(text);
  }

  return '';
}

/**
 * Convert plain text to safe, HTML-escaped `<p>` paragraphs.
 */
export function convertPlainTextToHtml(text: string): string {
  if (!text) return '';

  const paragraphs = text.split(/\n\n+/);

  return paragraphs
    .map(p => {
      const escaped = escapeHtmlText(p.trim());
      const content = escaped
        .replace(/\n/g, '<br>')
        .replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;');

      return content ? `<p>${content}</p>` : '';
    })
    .filter(Boolean)
    .join('');
}

/**
 * Sanitize and normalize HTML structure so top-level inline content is wrapped in `<p>`.
 */
export function normalizeHtml(html: string, options: SanitizeOptions = {}): string {
  const sanitized = sanitizeHtml(html, options);
  if (!sanitized) return '';

  if (typeof document === 'undefined') {
    return sanitized;
  }

  const container = document.createElement('div');
  container.innerHTML = sanitized;

  const fragment = document.createDocumentFragment();
  let currentParagraph: HTMLParagraphElement | null = null;

  container.childNodes.forEach(node => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent?.trim();
      if (text) {
        if (!currentParagraph) {
          currentParagraph = document.createElement('p');
        }
        currentParagraph.appendChild(document.createTextNode(text));
      }
    } else if (node.nodeType === Node.ELEMENT_NODE) {
      const element = node as HTMLElement;
      const isBlock = isBlockElementTag(element.tagName);

      if (isBlock) {
        if (currentParagraph) {
          fragment.appendChild(currentParagraph);
          currentParagraph = null;
        }
        fragment.appendChild(node.cloneNode(true));
      } else {
        if (!currentParagraph) {
          currentParagraph = document.createElement('p');
        }
        currentParagraph.appendChild(node.cloneNode(true));
      }
    }
  });

  if (currentParagraph) {
    fragment.appendChild(currentParagraph);
  }

  const result = document.createElement('div');
  result.appendChild(fragment);
  return result.innerHTML;
}

/**
 * Safely extract plain readable text from untrusted HTML in both browser and SSR
 * environments without executing scripts/event handlers or touching the live DOM.
 */
export function extractTextFromHtml(html: string): string {
  if (!html || typeof html !== 'string') return '';

  const sanitized = sanitizeHtml(html);
  if (!sanitized) return '';

  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(sanitized, 'text/html');
    return doc.body?.textContent || '';
  }

  // SSR fallback: sanitized output only contains allowed tags and entity-escaped text/attributes
  const stripped = sanitized.replace(/<[^>]*>/g, '');
  return decodeBasicEntities(stripped);
}
