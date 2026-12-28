/**
 * Framework-agnostic server-side helper templates (Next.js App Router / Node / Edge-ready)
 * for presigned S3 uploads and SSRF-safe OpenGraph link previews.
 * Zero AWS secrets ever enter browser bundles.
 */

export interface S3PresignHandlerOptions {
  /** Authorizes the incoming request (return false or throw to reject with 401/403). */
  authorize?: (req: Request) => Promise<boolean> | boolean;
  /** Server-owned bucket name (ignores client-supplied bucket/region!). */
  bucket: string;
  /** Server-owned prefix folder (e.g. `uploads/`). */
  keyPrefix?: string;
  maxSizeBytes?: number;
  allowedContentTypes?: string[];
  /** Consumer provides `@aws-sdk/s3-request-presigner` callback so Authorly has zero AWS SDK bloat. */
  signPutUrl: (params: { bucket: string; key: string; contentType: string; sizeBytes: number }) => Promise<{
    uploadUrl: string;
    publicUrl: string;
  }>;
}

function sanitizeKeyFilename(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80) || 'asset';
}

export function createS3PresignHandler(options: S3PresignHandlerOptions) {
  const maxSize = options.maxSizeBytes ?? 10 * 1024 * 1024;
  const prefix = (options.keyPrefix ?? 'authorly/').replace(/^\/+|\/+$/g, '');
  const allowed = options.allowedContentTypes ?? [
    'image/jpeg',
    'image/png',
    'image/gif',
    'image/webp',
    'image/avif',
    'video/mp4',
    'video/webm',
    'application/json',
  ];

  return async function handleS3Presign(req: Request): Promise<Response> {
    if (req.method !== 'POST') {
      return Response.json({ error: 'Method not allowed' }, { status: 405 });
    }
    if (options.authorize) {
      const ok = await options.authorize(req);
      if (!ok) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    }

    let body: { filename?: string; contentType?: string; sizeBytes?: number };
    try {
      body = (await req.json()) as { filename?: string; contentType?: string; sizeBytes?: number };
    } catch {
      return Response.json({ error: 'Invalid JSON body' }, { status: 400 });
    }

    const contentType = String(body.contentType ?? '').toLowerCase();
    const sizeBytes = Number(body.sizeBytes ?? 0);
    if (!allowed.includes(contentType)) {
      return Response.json({ error: `Unsupported content type: ${contentType}` }, { status: 400 });
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxSize) {
      return Response.json({ error: `File size must be between 1 and ${maxSize} bytes` }, { status: 400 });
    }

    const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const safeName = sanitizeKeyFilename(String(body.filename ?? 'upload'));
    const key = `${prefix}/${unique}-${safeName}`;

    const signed = await options.signPutUrl({
      bucket: options.bucket,
      key,
      contentType,
      sizeBytes,
    });

    return Response.json({
      uploadUrl: signed.uploadUrl,
      publicUrl: signed.publicUrl,
      key,
    });
  };
}

function isBlockedPrivateHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (h === '::1' || h === '0.0.0.0') return true;
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h)) return true;
  if (/^169\.254\./.test(h)) return true;
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) return true;
  return false;
}

export interface LinkPreviewHandlerOptions {
  timeoutMs?: number;
  maxBytes?: number;
  userAgent?: string;
}

function extractMetaContent(html: string, name: string): string | undefined {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']+)["']|<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${name}["']`,
    'i'
  );
  const m = html.match(re);
  return (m?.[1] ?? m?.[2])?.trim();
}

/**
 * SSRF-safe server-side OpenGraph Link Preview handler (`Request -> Response`).
 * Blocks private/loopback/metadata IPs, enforces timeout & max response bytes.
 */
export function createLinkPreviewHandler(options: LinkPreviewHandlerOptions = {}) {
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxBytes = options.maxBytes ?? 512 * 1024;
  const userAgent = options.userAgent ?? 'AuthorlyLinkPreview/2.0';

  return async function handleLinkPreview(req: Request): Promise<Response> {
    const reqUrl = new URL(req.url);
    const targetRaw = reqUrl.searchParams.get('url') ?? '';
    let parsed: URL;
    try {
      parsed = new URL(targetRaw);
    } catch {
      return Response.json({ error: 'Invalid URL' }, { status: 400 });
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return Response.json({ error: 'Only HTTP(S) URLs are allowed' }, { status: 400 });
    }
    if (isBlockedPrivateHost(parsed.hostname)) {
      return Response.json({ error: 'Private or loopback hosts are blocked' }, { status: 403 });
    }

    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const upstream = await fetch(parsed.toString(), {
        headers: { 'User-Agent': userAgent, Accept: 'text/html' },
        redirect: 'manual',
        signal: controller.signal,
      });
      if (!upstream.ok) {
        return Response.json({ error: `Upstream HTTP ${upstream.status}` }, { status: 502 });
      }
      const reader = upstream.body?.getReader();
      let html = '';
      if (reader) {
        const decoder = new TextDecoder();
        let bytes = 0;
        while (bytes < maxBytes) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.byteLength;
          html += decoder.decode(value, { stream: true });
        }
        await reader.cancel().catch(() => {});
      }

      const titleTag = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim();
      const title = extractMetaContent(html, 'og:title') ?? titleTag ?? parsed.hostname;
      const description = extractMetaContent(html, 'og:description') ?? extractMetaContent(html, 'description');
      const image = extractMetaContent(html, 'og:image');
      const siteName = extractMetaContent(html, 'og:site_name') ?? parsed.hostname.replace(/^www\./, '');
      const author = extractMetaContent(html, 'author');
      const publishedTime = extractMetaContent(html, 'article:published_time');

      return Response.json({
        url: parsed.toString(),
        title,
        description,
        image,
        siteName,
        author,
        publishedTime,
      });
    } catch {
      return Response.json({ error: 'Failed to fetch preview metadata' }, { status: 502 });
    } finally {
      globalThis.clearTimeout(timer);
    }
  };
}
