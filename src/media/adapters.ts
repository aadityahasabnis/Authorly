import type { UploadAdapter, UploadKind, UploadRequestOptions, UploadResult } from '../core/model/types';
import { sanitizeUrl } from '../core/serialization/sanitize-shared';
import { fileToDataUrl, probeImageDimensions, xhrUpload } from './xhr';

export const DEFAULT_ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/avif'];
export const DEFAULT_ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/ogg'];
export const DEFAULT_MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateUploadFile(
  file: Blob | File,
  kind: UploadKind,
  opts?: { maxSizeBytes?: number; allowedMimeTypes?: string[] }
): void {
  const maxBytes = opts?.maxSizeBytes ?? DEFAULT_MAX_UPLOAD_BYTES;
  if (file.size <= 0) {
    throw new Error('File is empty.');
  }
  if (maxBytes > 0 && file.size > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(1);
    throw new Error(`File exceeds the ${mb} MB limit.`);
  }
  const mime = (file.type || '').toLowerCase();
  if (opts?.allowedMimeTypes && opts.allowedMimeTypes.length > 0) {
    const allowed = opts.allowedMimeTypes.map((m) => m.toLowerCase());
    if (!allowed.includes(mime)) {
      throw new Error(`Unsupported file type "${mime || 'unknown'}". Allowed: ${allowed.join(', ')}.`);
    }
    return;
  }
  if (kind === 'image' && mime && !DEFAULT_ALLOWED_IMAGE_TYPES.includes(mime)) {
    throw new Error(`Unsupported image type "${mime}". Allowed: JPEG, PNG, GIF, WebP, AVIF.`);
  }
  if (kind === 'video' && mime && !DEFAULT_ALLOWED_VIDEO_TYPES.includes(mime)) {
    throw new Error(`Unsupported video type "${mime}". Allowed: MP4, WebM, OGG.`);
  }
}

export interface CloudinaryAdapterConfig {
  cloudName: string;
  uploadPreset: string;
  folder?: string;
  maxSizeBytes?: number;
  autoOptimize?: boolean;
}

export function optimizeCloudinaryUrl(url: string): string {
  const marker = '/image/upload/';
  const idx = url.indexOf(marker);
  if (idx === -1) return url;
  const after = url.slice(idx + marker.length);
  if (after.startsWith('q_auto') || after.startsWith('f_auto')) return url;
  return `${url.slice(0, idx + marker.length)}f_auto,q_auto/${after}`;
}

export function generateCloudinarySrcset(url: string, widths = [400, 800, 1200, 1600]): string {
  const marker = '/image/upload/';
  const idx = url.indexOf(marker);
  if (idx === -1) return '';
  const prefix = url.slice(0, idx + marker.length);
  const rest = url.slice(idx + marker.length).replace(/^(?:[a-z]+_[^/]+,)*[a-z]+_[^/]+\//i, (match) =>
    match.includes('v') && /^v\d+\/$/.test(match) ? match : ''
  );
  return widths.map((w) => `${prefix}f_auto,q_auto,w_${w}/${rest} ${w}w`).join(', ');
}

export function createCloudinaryAdapter(config: CloudinaryAdapterConfig): UploadAdapter {
  if (!config.cloudName || !config.uploadPreset) {
    throw new Error('Cloudinary adapter requires both `cloudName` and `uploadPreset`.');
  }

  return {
    name: 'cloudinary',
    maxSizeBytes: config.maxSizeBytes ?? DEFAULT_MAX_UPLOAD_BYTES,
    async upload(file, options: UploadRequestOptions): Promise<UploadResult> {
      validateUploadFile(file, options.kind, { maxSizeBytes: config.maxSizeBytes });

      const resourceType = options.kind === 'video' ? 'video' : options.kind === 'image' || options.kind === 'excalidraw-asset' ? 'image' : 'raw';
      const endpoint = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/${resourceType}/upload`;
      const form = new FormData();
      form.append('file', file);
      form.append('upload_preset', config.uploadPreset);
      const folder = options.folder ?? config.folder;
      if (folder) form.append('folder', folder);

      const res = await xhrUpload({
        url: endpoint,
        method: 'POST',
        body: form,
        signal: options.signal,
        onProgress: options.onProgress,
      });

      const data = JSON.parse(res.responseText) as {
        secure_url?: string;
        public_id?: string;
        width?: number;
        height?: number;
        bytes?: number;
        format?: string;
      };

      const rawUrl = data.secure_url ?? '';
      const safeUrl = sanitizeUrl(rawUrl, options.kind === 'image' ? 'image' : 'media');
      if (!safeUrl) throw new Error('Cloudinary returned an invalid URL.');

      const finalUrl = options.kind === 'image' && config.autoOptimize !== false ? optimizeCloudinaryUrl(safeUrl) : safeUrl;
      return {
        url: finalUrl,
        publicId: data.public_id,
        width: data.width,
        height: data.height,
        sizeBytes: data.bytes ?? file.size,
        mimeType: file.type,
        filename: options.filename ?? (file instanceof File ? file.name : undefined),
        srcset: options.kind === 'image' ? generateCloudinarySrcset(safeUrl) : undefined,
        sizes: options.kind === 'image' ? '(max-width: 768px) 100vw, 800px' : undefined,
        provider: 'cloudinary',
      };
    },
  };
}

export interface S3PresignedAdapterConfig {
  /** Backend endpoint that returns `{ uploadUrl, publicUrl, key }` (zero AWS secrets in browser!). */
  presignEndpoint: string;
  headers?: Record<string, string>;
  maxSizeBytes?: number;
  timeoutMs?: number;
}

function isSafePresignedUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.username || u.password) return false;
    if (u.protocol === 'https:') return true;
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) return true;
    return false;
  } catch {
    return false;
  }
}

export function createS3PresignedAdapter(config: S3PresignedAdapterConfig): UploadAdapter {
  if (!config.presignEndpoint) {
    throw new Error('S3 presigned adapter requires `presignEndpoint`.');
  }

  return {
    name: 's3-presigned',
    maxSizeBytes: config.maxSizeBytes ?? DEFAULT_MAX_UPLOAD_BYTES,
    async upload(file, options: UploadRequestOptions): Promise<UploadResult> {
      validateUploadFile(file, options.kind, { maxSizeBytes: config.maxSizeBytes });

      const controller = new AbortController();
      const timeoutId = globalThis.setTimeout(() => controller.abort(), config.timeoutMs ?? 15_000);
      const onOuterAbort = () => controller.abort();
      options.signal?.addEventListener('abort', onOuterAbort, { once: true });

      let uploadUrl: string;
      let publicUrl: string;
      let key: string | undefined;

      try {
        const res = await fetch(config.presignEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(config.headers ?? {}) },
          body: JSON.stringify({
            filename: options.filename ?? (file instanceof File ? file.name : `upload-${Date.now()}`),
            contentType: file.type || 'application/octet-stream',
            sizeBytes: file.size,
            kind: options.kind,
            folder: options.folder,
          }),
          signal: controller.signal,
        });
        if (!res.ok) {
          throw new Error(`Presign request failed (HTTP ${res.status}).`);
        }
        const payload = (await res.json()) as { uploadUrl?: string; publicUrl?: string; key?: string };
        uploadUrl = payload.uploadUrl ?? '';
        publicUrl = payload.publicUrl ?? '';
        key = payload.key;
      } finally {
        globalThis.clearTimeout(timeoutId);
        options.signal?.removeEventListener('abort', onOuterAbort);
      }

      if (!isSafePresignedUrl(uploadUrl)) {
        throw new Error('Backend returned an unsafe or invalid presigned uploadUrl.');
      }
      const safePublicUrl = sanitizeUrl(publicUrl, options.kind === 'image' ? 'image' : 'media');
      if (!safePublicUrl) {
        throw new Error('Backend returned an unsafe or missing publicUrl.');
      }

      const [dims] = await Promise.all([
        probeImageDimensions(file),
        xhrUpload({
          url: uploadUrl,
          method: 'PUT',
          body: file,
          headers: { 'Content-Type': file.type || 'application/octet-stream' },
          signal: options.signal,
          onProgress: options.onProgress,
        }),
      ]);

      return {
        url: safePublicUrl,
        publicId: key,
        width: dims.width,
        height: dims.height,
        sizeBytes: file.size,
        mimeType: file.type,
        filename: options.filename ?? (file instanceof File ? file.name : undefined),
        provider: 's3',
      };
    },
  };
}

/**
 * Built-in local fallback adapter (returns Data URL with simulated progress ticks).
 */
export function createLocalDataUrlAdapter(maxSizeBytes = 5 * 1024 * 1024): UploadAdapter {
  return {
    name: 'local-data-url',
    maxSizeBytes,
    async upload(file, options: UploadRequestOptions): Promise<UploadResult> {
      validateUploadFile(file, options.kind, { maxSizeBytes });
      options.onProgress?.({ loaded: Math.round(file.size * 0.5), total: file.size, percent: 50 });
      const [url, dims] = await Promise.all([fileToDataUrl(file), probeImageDimensions(file)]);
      options.onProgress?.({ loaded: file.size, total: file.size, percent: 100 });
      return {
        url,
        width: dims.width,
        height: dims.height,
        sizeBytes: file.size,
        mimeType: file.type,
        filename: options.filename ?? (file instanceof File ? file.name : undefined),
        provider: 'local',
      };
    },
  };
}
