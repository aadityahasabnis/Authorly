import type { LinkPreviewFetcher, LinkPreviewMeta } from '../core/model/types';
import { sanitizeUrl } from '../core/serialization/sanitize-shared';

interface CacheEntry {
  meta: LinkPreviewMeta;
  expiresAt: number;
}

export interface LinkPreviewClientOptions {
  fetcher?: LinkPreviewFetcher;
  apiEndpoint?: string;
  ttlMs?: number;
  maxEntries?: number;
}

export function buildFallbackLinkPreview(rawUrl: string): LinkPreviewMeta {
  const safeUrl = sanitizeUrl(rawUrl, 'link') || rawUrl;
  try {
    const parsed = new URL(safeUrl);
    const slug = parsed.pathname
      .split('/')
      .filter(Boolean)
      .pop()
      ?.replace(/[-_]+/g, ' ')
      .replace(/\.[a-z0-9]+$/i, '');
    const title = slug ? slug.charAt(0).toUpperCase() + slug.slice(1) : parsed.hostname.replace(/^www\./, '');
    return {
      url: safeUrl,
      title,
      siteName: parsed.hostname.replace(/^www\./, ''),
    };
  } catch {
    return { url: safeUrl, title: safeUrl };
  }
}

/**
 * Per-instance LinkPreview client with TRUE LRU cache, TTL expiry, and in-flight request deduplication.
 * Zero module-global mutable Map (safe for SSR & multi-tenant apps!).
 */
export function createLinkPreviewClient(options: LinkPreviewClientOptions = {}) {
  const ttlMs = options.ttlMs ?? 5 * 60_000;
  const maxEntries = options.maxEntries ?? 100;
  const cache = new Map<string, CacheEntry>();
  const inflight = new Map<string, Promise<LinkPreviewMeta>>();

  const fetcher: LinkPreviewFetcher | undefined =
    options.fetcher ??
    (options.apiEndpoint
      ? async (url, signal) => {
          const endpoint = `${options.apiEndpoint}?url=${encodeURIComponent(url)}`;
          const res = await fetch(endpoint, { signal });
          if (!res.ok) return null;
          return (await res.json()) as LinkPreviewMeta;
        }
      : undefined);

  return {
    async fetch(rawUrl: string, signal?: AbortSignal): Promise<LinkPreviewMeta> {
      const safeUrl = sanitizeUrl(rawUrl, 'link');
      if (!safeUrl) {
        throw new Error('Please enter a valid http:// or https:// URL.');
      }

      const now = Date.now();
      const cached = cache.get(safeUrl);
      if (cached && cached.expiresAt > now) {
        // Refresh LRU recency
        cache.delete(safeUrl);
        cache.set(safeUrl, cached);
        return cached.meta;
      }

      if (!fetcher) {
        return buildFallbackLinkPreview(safeUrl);
      }

      const pending = inflight.get(safeUrl);
      if (pending) return pending;

      const promise = (async () => {
        try {
          const meta = await fetcher(safeUrl, signal);
          if (meta) {
            const normalized: LinkPreviewMeta = {
              url: safeUrl,
              title: meta.title?.trim() || buildFallbackLinkPreview(safeUrl).title,
              description: meta.description?.trim(),
              image: meta.image ? sanitizeUrl(meta.image, 'image') || undefined : undefined,
              siteName: meta.siteName?.trim() || buildFallbackLinkPreview(safeUrl).siteName,
              favicon: meta.favicon ? sanitizeUrl(meta.favicon, 'image') || undefined : undefined,
              author: meta.author?.trim(),
              publishedTime: meta.publishedTime?.trim(),
            };
            if (cache.size >= maxEntries) {
              const oldest = cache.keys().next().value;
              if (oldest) cache.delete(oldest);
            }
            cache.set(safeUrl, { meta: normalized, expiresAt: Date.now() + ttlMs });
            return normalized;
          }
          // Preserve stale valid cache over overwriting with fallback on transient null
          return cached ? cached.meta : buildFallbackLinkPreview(safeUrl);
        } catch {
          return cached ? cached.meta : buildFallbackLinkPreview(safeUrl);
        } finally {
          inflight.delete(safeUrl);
        }
      })();

      inflight.set(safeUrl, promise);
      return promise;
    },
    clear() {
      cache.clear();
      inflight.clear();
    },
  };
}
