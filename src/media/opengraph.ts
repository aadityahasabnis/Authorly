/**
 * OpenGraph / Link Preview Utilities (Canonical: `src/media/opengraph.ts`)
 *
 * Uses an explicit opt-in backend fetcher (`onFetchLinkPreview` / `fetcher`)
 * with an honest URL-derived fallback card — never fakes scraping.
 */

import { sanitizeUrl } from '../serialization/sanitize';
import type { LinkPreviewMeta } from '../core/types';

export type LinkPreviewData = LinkPreviewMeta;

const MAX_CACHE_ENTRIES = 100;
const previewCache = new Map<string, LinkPreviewData>();

function cacheSet(key: string, value: LinkPreviewData): void {
  if (previewCache.has(key)) {
    previewCache.delete(key);
  } else if (previewCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = previewCache.keys().next().value;
    if (oldestKey !== undefined) {
      previewCache.delete(oldestKey);
    }
  }
  previewCache.set(key, value);
}

/**
 * Check if URL is a valid http/https URL.
 */
export function isValidUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Normalize URL safely: rejects dangerous schemes (e.g. `javascript:`, `data:`)
 * instead of silently prefixing `https://javascript:...`.
 */
export function normalizeUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';

  // eslint-disable-next-line no-control-regex
  const schemeProbe = trimmed.replace(/[\u0000-\u0020]+/g, '');
  const schemeMatch = schemeProbe.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme === 'http' || scheme === 'https') {
      return sanitizeUrl(trimmed, 'link') || '';
    }
    // Reject non-http(s) schemes instead of turning javascript: into https://javascript:
    return '';
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return '';
  }

  const candidate = trimmed.startsWith('//') ? `https:${trimmed}` : `https://${trimmed}`;
  return sanitizeUrl(candidate, 'link') || '';
}

/**
 * Detect whether a URL matches supported video embed providers
 * (YouTube watch/shorts/embed/live, youtu.be, Vimeo, Dailymotion).
 */
export function isVideoUrl(url: string): boolean {
  const normalized = normalizeUrl(url);
  if (!normalized) return false;
  const videoPatterns = [
    /(?:youtube\.com|youtube-nocookie\.com)\/(?:watch\?|shorts\/|embed\/|live\/)/i,
    /youtu\.be\/[a-zA-Z0-9_-]+/i,
    /(?:www\.|player\.)?vimeo\.com\/(?:video\/)?\d+/i,
    /(?:www\.|geo\.)?dailymotion\.com\/(?:embed\/)?video\/[a-zA-Z0-9]+/i,
  ];
  return videoPatterns.some((pattern) => pattern.test(normalized));
}

export interface FetchLinkPreviewOptions {
  /** Optional consumer-supplied backend adapter for real OpenGraph metadata */
  fetcher?: (url: string, signal?: AbortSignal) => Promise<LinkPreviewData | null>;
  /** Optional AbortSignal for canceling in-flight requests */
  signal?: AbortSignal;
}

/**
 * Fetch link preview via optional backend adapter, falling back to an honest
 * URL-derived card (domain + path title) when no adapter is configured.
 */
export async function fetchLinkPreview(
  url: string,
  options: FetchLinkPreviewOptions = {},
): Promise<LinkPreviewData | null> {
  const normalizedUrl = normalizeUrl(url);
  if (!normalizedUrl || !isValidUrl(normalizedUrl)) return null;

  if (options.signal?.aborted) return null;

  const cached = previewCache.get(normalizedUrl);
  if (cached && !options.fetcher) {
    return cached;
  }

  if (options.fetcher) {
    try {
      const result = await options.fetcher(normalizedUrl, options.signal);
      if (result) {
        const safeResult: LinkPreviewData = {
          url: sanitizeUrl(result.url || normalizedUrl, 'link') || normalizedUrl,
          title: typeof result.title === 'string' ? result.title : undefined,
          description: typeof result.description === 'string' ? result.description : undefined,
          image: result.image ? sanitizeUrl(result.image, 'image') || undefined : undefined,
          favicon: result.favicon ? sanitizeUrl(result.favicon, 'image') || undefined : undefined,
          siteName: typeof result.siteName === 'string' ? result.siteName : undefined,
        };
        cacheSet(normalizedUrl, safeResult);
        return safeResult;
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return null;
      }
      // Fall through to honest URL fallback card
    }
  }

  try {
    const urlObj = new URL(normalizedUrl);
    const slug = urlObj.pathname.split('/').filter(Boolean).pop();
    let decodedSlug = slug || '';
    if (slug) {
      try {
        decodedSlug = decodeURIComponent(slug);
      } catch {
        decodedSlug = slug;
      }
    }
    const fallback: LinkPreviewData = {
      url: normalizedUrl,
      siteName: urlObj.hostname.replace(/^www\./, ''),
      title: decodedSlug ? decodedSlug.replace(/[-_]+/g, ' ') : urlObj.hostname.replace(/^www\./, ''),
    };
    cacheSet(normalizedUrl, fallback);
    return fallback;
  } catch {
    return null;
  }
}

/**
 * Fetch OpenGraph metadata from an explicit backend API endpoint.
 */
export async function fetchLinkPreviewFromBackend(
  url: string,
  apiEndpoint: string,
  signal?: AbortSignal,
): Promise<LinkPreviewData | null> {
  const normalizedUrl = normalizeUrl(url);
  if (!normalizedUrl || !isValidUrl(normalizedUrl)) return null;

  try {
    const sep = apiEndpoint.includes('?') ? '&' : '?';
    const response = await fetch(`${apiEndpoint}${sep}url=${encodeURIComponent(normalizedUrl)}`, {
      signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP error ${response.status}`);
    }
    const raw = (await response.json()) as Partial<LinkPreviewData>;
    const data: LinkPreviewData = {
      url: sanitizeUrl(raw.url || normalizedUrl, 'link') || normalizedUrl,
      title: typeof raw.title === 'string' ? raw.title : undefined,
      description: typeof raw.description === 'string' ? raw.description : undefined,
      image: raw.image ? sanitizeUrl(raw.image, 'image') || undefined : undefined,
      favicon: raw.favicon ? sanitizeUrl(raw.favicon, 'image') || undefined : undefined,
      siteName: typeof raw.siteName === 'string' ? raw.siteName : undefined,
    };
    cacheSet(normalizedUrl, data);
    return data;
  } catch {
    return null;
  }
}

/**
 * Extract domain from URL for display.
 */
export function extractDomain(url: string): string {
  const normalized = normalizeUrl(url);
  if (!normalized) return '';
  try {
    return new URL(normalized).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * Optional Google favicon helper — NOT called automatically to avoid leaking
 * visited domains to third parties unless explicitly opted in.
 */
export function getFaviconUrl(url: string, options: { allowExternalService?: boolean } = {}): string {
  if (!options.allowExternalService) return '';
  const normalized = normalizeUrl(url);
  if (!normalized) return '';
  try {
    const urlObj = new URL(normalized);
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(urlObj.hostname)}&sz=32`;
  } catch {
    return '';
  }
}

/**
 * Clear preview cache.
 */
export function clearPreviewCache(): void {
  previewCache.clear();
}
