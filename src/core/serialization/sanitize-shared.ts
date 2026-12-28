/**
 * Canonical HTML sanitization allowlists shared by BOTH browser DOMPurify and Node parse5 SSR sanitizer.
 * Guarantees zero policy divergence between client and server.
 */

export const MAX_HTML_DEPTH = 40;
export const MAX_EXCALIDRAW_ELEMENTS_BYTES = 1_000_000;
export const MAX_EXCALIDRAW_APPSTATE_BYTES = 500_000;
export const MAX_EXCALIDRAW_PREVIEW_BYTES = 1_500_000;

export const ALLOWED_TAGS = new Set<string>([
  'p',
  'br',
  'hr',
  'div',
  'span',
  'section',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'del',
  'strike',
  'mark',
  'code',
  'pre',
  'sup',
  'sub',
  'small',
  'abbr',
  'a',
  'ul',
  'ol',
  'li',
  'input',
  'blockquote',
  'cite',
  'aside',
  'details',
  'summary',
  'figure',
  'figcaption',
  'img',
  'video',
  'source',
  'iframe',
  'table',
  'caption',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'colgroup',
  'col',
  'time',
]);

export const STRIP_WITH_CONTENT_TAGS = new Set<string>([
  'script',
  'style',
  'noscript',
  'template',
  'object',
  'embed',
  'applet',
  'form',
  'textarea',
  'select',
  'option',
  'button',
  'svg',
  'math',
  'title',
  'meta',
  'link',
  'base',
  'head',
]);

export const VOID_TAGS = new Set<string>(['br', 'hr', 'img', 'input', 'source', 'col']);

export const ALLOWED_GLOBAL_ATTRS = new Set<string>([
  'class',
  'id',
  'title',
  'dir',
  'lang',
  'style',
  'role',
  'aria-label',
  'aria-labelledby',
  'aria-describedby',
  'aria-hidden',
  'aria-expanded',
  'aria-current',
]);

export const ALLOWED_TAG_ATTRS: Record<string, Set<string>> = {
  a: new Set(['href', 'target', 'rel', 'title']),
  img: new Set(['src', 'srcset', 'sizes', 'alt', 'width', 'height', 'loading', 'decoding']),
  video: new Set(['src', 'poster', 'controls', 'loop', 'muted', 'autoplay', 'playsinline', 'preload', 'width', 'height']),
  source: new Set(['src', 'type']),
  iframe: new Set(['src', 'width', 'height', 'title', 'allow', 'allowfullscreen', 'loading', 'sandbox', 'referrerpolicy']),
  input: new Set(['type', 'checked', 'disabled', 'aria-label']),
  ol: new Set(['start', 'type']),
  td: new Set(['colspan', 'rowspan', 'scope', 'headers']),
  th: new Set(['colspan', 'rowspan', 'scope', 'headers']),
  col: new Set(['span', 'width']),
  details: new Set(['open']),
  time: new Set(['datetime']),
  blockquote: new Set(['cite']),
  code: new Set(['class']),
  pre: new Set(['class']),
  aside: new Set(['role']),
};

export const ALLOWED_DATA_ATTR_PREFIX = 'data-authorly-';
export const LEGACY_ALLOWED_DATA_ATTRS = new Set<string>([
  'data-block-id',
  'data-block-type',
  'data-heading-level',
  'data-list-type',
  'data-language',
  'data-filename',
  'data-line-numbers',
  'data-wrap-lines',
  'data-highlight-lines',
  'data-diff',
  'data-callout-type',
  'data-callout-title',
  'data-callout-icon',
  'data-callout-body',
  'data-divider-style',
  'data-divider-label',
  'data-align',
  'data-variant',
  'data-tint',
  'data-width',
  'data-height',
  'data-width-percent',
  'data-public-id',
  'data-provider',
  'data-aspect-ratio',
  'data-facade',
  'data-url',
  'data-layout',
  'data-title',
  'data-description',
  'data-image',
  'data-site-name',
  'data-favicon',
  'data-author',
  'data-published-time',
  'data-date',
  'data-format',
  'data-locale',
  'data-hour',
  'data-minute',
  'data-period',
  'data-timezone',
  'data-hashtag',
  'data-mention-id',
  'data-mention-label',
  'data-mention-avatar',
  'data-emoji-shortcode',
  'data-inline-math',
  'data-footnote-id',
  'data-footnote-label',
  'data-columns',
  'data-gap',
  'data-stack',
  'data-col-width',
  'data-open',
  'data-checked',
  'data-citation',
  'data-citation-url',
  'data-header-row',
  'data-header-col',
  'data-striped',
  'data-valign',
  'data-bg',
  'data-excalidraw-elements',
  'data-excalidraw-appstate',
  'data-excalidraw-scene-url',
  'data-excalidraw-caption',
  'data-math',
  'data-mermaid',
  'data-theme',
  'data-caption',
  'data-group',
]);

export const TRUSTED_IFRAME_HOSTS = new Set<string>([
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'player.vimeo.com',
  'www.dailymotion.com',
  'geo.dailymotion.com',
  'www.loom.com',
  'fast.wistia.net',
  'player.twitch.tv',
  'codepen.io',
]);

export const SAFE_IFRAME_SANDBOX = 'allow-scripts allow-same-origin allow-presentation allow-popups';
export const SAFE_IFRAME_REFERRER = 'strict-origin-when-cross-origin';

const ALLOWED_CSS_PROPS = new Set<string>([
  'color',
  'background-color',
  'font-family',
  'font-size',
  'text-align',
  'width',
  'max-width',
  'aspect-ratio',
  'vertical-align',
]);

const CONTROL_CHAR_RE = new RegExp(
  '[' + String.fromCharCode(0) + '-' + String.fromCharCode(0x1f) + String.fromCharCode(0x7f) + ']',
  'g'
);

export function sanitizeUrl(raw: string, kind: 'link' | 'image' | 'media' | 'iframe' = 'link'): string {
  const cleaned = raw.replace(CONTROL_CHAR_RE, '').trim();
  if (!cleaned) return '';

  // Allow fragment / relative paths for links & images (never protocol-relative `//evil.com` for iframes)
  if (kind !== 'iframe') {
    if (cleaned.startsWith('#') || (cleaned.startsWith('/') && !cleaned.startsWith('//'))) {
      return cleaned;
    }
    if (/^\.{1,2}\//.test(cleaned)) {
      return cleaned;
    }
  }

  // Allow safe raster data URLs strictly for image kind (no SVG!)
  if (kind === 'image' && /^data:image\/(?:png|jpeg|jpg|gif|webp|avif);base64,[a-z0-9+/=]+$/i.test(cleaned)) {
    return cleaned;
  }

  try {
    const parsed = new URL(cleaned, 'https://authorly.invalid');
    const protocol = parsed.protocol.toLowerCase();

    if (kind === 'iframe') {
      if (protocol !== 'https:') return '';
      if (!TRUSTED_IFRAME_HOSTS.has(parsed.hostname.toLowerCase())) return '';
      return cleaned;
    }

    if (kind === 'link') {
      if (protocol === 'https:' || protocol === 'http:' || protocol === 'mailto:' || protocol === 'tel:') {
        return cleaned;
      }
      return '';
    }

    if (protocol === 'https:' || protocol === 'http:') {
      return cleaned;
    }
    return '';
  } catch {
    return '';
  }
}

export function sanitizeSrcset(srcset: string): string {
  const entries = srcset.split(',');
  const safe: string[] = [];
  for (const entry of entries) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^(\S+)(?:\s+(\d+(?:\.\d+)?[wx]))?$/i);
    if (!match) continue;
    const url = sanitizeUrl(match[1], 'image');
    if (!url) continue;
    safe.push(match[2] ? `${url} ${match[2]}` : url);
  }
  return safe.join(', ');
}

export function sanitizeCssText(css: string): string {
  if (!css || /url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:/i.test(css)) {
    return '';
  }
  const safe: string[] = [];
  for (const decl of css.split(';')) {
    const idx = decl.indexOf(':');
    if (idx === -1) continue;
    const prop = decl.slice(0, idx).trim().toLowerCase();
    const val = decl.slice(idx + 1).trim();
    if (!ALLOWED_CSS_PROPS.has(prop) || !val) continue;

    if (prop === 'font-size') {
      const m = val.match(/^(\d+(?:\.\d+)?)(px|em|rem|%)$/i);
      if (!m) continue;
      const num = Number(m[1]);
      const unit = m[2].toLowerCase();
      if (unit === 'px' && (num < 8 || num > 96)) continue;
      if ((unit === 'em' || unit === 'rem') && (num < 0.5 || num > 6)) continue;
      if (unit === '%' && (num < 50 || num > 400)) continue;
    }
    if (prop === 'width' || prop === 'max-width') {
      const m = val.match(/^(\d+(?:\.\d+)?)(px|%)$/i);
      if (!m) continue;
      const num = Number(m[1]);
      const unit = m[2].toLowerCase();
      if (unit === 'px' && (num < 1 || num > 4096)) continue;
      if (unit === '%' && (num < 1 || num > 100)) continue;
    }
    if (prop === 'text-align' && !/^(left|center|right|justify)$/i.test(val)) {
      continue;
    }
    if (prop === 'vertical-align' && !/^(top|middle|bottom|baseline)$/i.test(val)) {
      continue;
    }
    if ((prop === 'color' || prop === 'background-color') && !isSafeCssColor(val)) {
      continue;
    }
    if (prop === 'font-family' && !/^[a-z0-9\s,'"-]+$/i.test(val)) {
      continue;
    }
    if (prop === 'aspect-ratio' && !/^\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?$/.test(val)) {
      continue;
    }
    safe.push(`${prop}: ${val}`);
  }
  return safe.join('; ');
}

export function isSafeCssColor(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (/^#[0-9a-f]{3,8}$/i.test(v)) return true;
  if (/^(rgb|rgba|hsl|hsla)\(\s*[\d.,%\s/]+\)$/i.test(v)) return true;
  if (/^var\(--[a-z0-9-]+\)$/i.test(v)) return true;
  if (/^[a-z]{3,24}$/i.test(v)) return true;
  return false;
}

export function isAllowedDataAttr(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith(ALLOWED_DATA_ATTR_PREFIX)) return true;
  return LEGACY_ALLOWED_DATA_ATTRS.has(lower);
}

export function utf8ByteLength(str: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str).byteLength;
  }
  return Buffer.byteLength(str, 'utf8');
}

export function sanitizeJsonDataAttr(raw: string, maxBytes: number): string {
  if (!raw || utf8ByteLength(raw) > maxBytes) return '';
  try {
    const parsed: unknown = JSON.parse(raw);
    const cleaned = stripPrototypeKeys(parsed);
    return JSON.stringify(cleaned);
  } catch {
    return '';
  }
}

function stripPrototypeKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(stripPrototypeKeys);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = stripPrototypeKeys(v);
    }
    return out;
  }
  return value;
}

export function isAllowedAttrForTag(tag: string, attr: string): boolean {
  const lowerAttr = attr.toLowerCase();
  if (lowerAttr.startsWith('on')) return false;
  if (ALLOWED_GLOBAL_ATTRS.has(lowerAttr)) return true;
  if (isAllowedDataAttr(lowerAttr)) return true;
  const tagSet = ALLOWED_TAG_ATTRS[tag.toLowerCase()];
  return tagSet ? tagSet.has(lowerAttr) : false;
}

export function sanitizeAttrValue(tag: string, attr: string, rawVal: string): string | null {
  const lowerTag = tag.toLowerCase();
  const lowerAttr = attr.toLowerCase();

  if (lowerAttr === 'style') {
    const cleaned = sanitizeCssText(rawVal);
    return cleaned || null;
  }
  if (lowerAttr === 'href') {
    const cleaned = sanitizeUrl(rawVal, 'link');
    return cleaned || null;
  }
  if (lowerAttr === 'src') {
    const kind = lowerTag === 'iframe' ? 'iframe' : lowerTag === 'img' ? 'image' : 'media';
    const cleaned = sanitizeUrl(rawVal, kind);
    return cleaned || null;
  }
  if (lowerAttr === 'poster') {
    const cleaned = sanitizeUrl(rawVal, 'image');
    return cleaned || null;
  }
  if (lowerAttr === 'srcset') {
    const cleaned = sanitizeSrcset(rawVal);
    return cleaned || null;
  }
  if (lowerAttr === 'data-url' || lowerAttr === 'data-citation-url') {
    const cleaned = sanitizeUrl(rawVal, 'link');
    return cleaned || null;
  }
  if (lowerAttr === 'data-image' || lowerAttr === 'data-favicon' || lowerAttr === 'data-mention-avatar') {
    const cleaned = sanitizeUrl(rawVal, 'image');
    return cleaned || null;
  }
  if (lowerAttr === 'data-excalidraw-elements') {
    const cleaned = sanitizeJsonDataAttr(rawVal, MAX_EXCALIDRAW_ELEMENTS_BYTES);
    return cleaned || null;
  }
  if (lowerAttr === 'data-excalidraw-appstate') {
    const cleaned = sanitizeJsonDataAttr(rawVal, MAX_EXCALIDRAW_APPSTATE_BYTES);
    return cleaned || null;
  }
  if (lowerAttr === 'data-width' || lowerAttr === 'data-height' || lowerAttr === 'width' || lowerAttr === 'height') {
    if (/^\d{1,5}$/.test(rawVal.trim())) return rawVal.trim();
    return null;
  }
  if (lowerAttr === 'data-width-percent') {
    const n = Number(rawVal);
    if (Number.isFinite(n) && n >= 10 && n <= 100) return String(Math.round(n));
    return null;
  }
  if (lowerAttr === 'sandbox' && lowerTag === 'iframe') {
    return SAFE_IFRAME_SANDBOX;
  }
  if (lowerAttr === 'referrerpolicy' && lowerTag === 'iframe') {
    return SAFE_IFRAME_REFERRER;
  }
  return rawVal;
}

/**
 * Normalizes a video URL (YouTube, Shorts, Live, Vimeo incl. ?h=, Dailymotion, Loom, Wistia, Twitch, MP4)
 * into a safe embed URL or direct video source.
 */
export function resolveVideoEmbed(rawUrl: string): { kind: 'iframe' | 'video'; src: string } | null {
  const safe = sanitizeUrl(rawUrl, 'media');
  if (!safe) return null;

  try {
    const parsed = new URL(safe, 'https://authorly.invalid');
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    // YouTube
    if (host === 'youtu.be') {
      const id = parsed.pathname.slice(1).split('/')[0];
      if (id && /^[a-zA-Z0-9_-]{6,20}$/.test(id)) {
        return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${id}` };
      }
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{6,20}$/.test(v)) {
        return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${v}` };
      }
      const pathMatch = parsed.pathname.match(/^\/(?:embed|shorts|live)\/([a-zA-Z0-9_-]{6,20})/);
      if (pathMatch) {
        return { kind: 'iframe', src: `https://www.youtube-nocookie.com/embed/${pathMatch[1]}` };
      }
    }

    // Vimeo (supports unlisted ?h= hash)
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      const m = parsed.pathname.match(/\/(?:video\/)?(\d{5,15})/);
      if (m) {
        const h = parsed.searchParams.get('h');
        const suffix = h && /^[a-zA-Z0-9]+$/.test(h) ? `?h=${encodeURIComponent(h)}` : '';
        return { kind: 'iframe', src: `https://player.vimeo.com/video/${m[1]}${suffix}` };
      }
    }

    // Dailymotion
    if (host === 'dailymotion.com' || host === 'dai.ly') {
      const m =
        host === 'dai.ly'
          ? parsed.pathname.match(/^\/([a-zA-Z0-9]+)/)
          : parsed.pathname.match(/\/(?:video|embed\/video)\/([a-zA-Z0-9]+)/);
      if (m) {
        return { kind: 'iframe', src: `https://www.dailymotion.com/embed/video/${m[1]}` };
      }
    }

    // Loom
    if (host === 'loom.com') {
      const m = parsed.pathname.match(/\/(?:share|embed)\/([a-zA-Z0-9]+)/);
      if (m) {
        return { kind: 'iframe', src: `https://www.loom.com/embed/${m[1]}` };
      }
    }

    // Direct video file
    if (/\.(mp4|webm|ogg|mov)(?:$|\?)/i.test(safe)) {
      return { kind: 'video', src: safe };
    }

    // Already an allowlisted iframe URL
    if (sanitizeUrl(safe, 'iframe')) {
      return { kind: 'iframe', src: safe };
    }

    return null;
  } catch {
    return null;
  }
}
