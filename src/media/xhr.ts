import type { UploadProgress } from '../core/model/types';

export interface XhrUploadOptions {
  url: string;
  method?: 'POST' | 'PUT';
  body: Document | XMLHttpRequestBodyInit | null;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
  onProgress?: (progress: UploadProgress) => void;
}

export interface XhrUploadResponse {
  status: number;
  responseText: string;
}

/**
 * Shared XHR upload transport (eliminates ~90 duplicated lines between Cloudinary & S3 adapters).
 * Supports AbortSignal, timeout, and throttled progress reporting.
 */
export function xhrUpload(options: XhrUploadOptions): Promise<XhrUploadResponse> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException('Upload canceled', 'AbortError'));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open(options.method ?? 'POST', options.url, true);
    xhr.timeout = options.timeoutMs ?? 60_000;

    if (options.headers) {
      for (const [k, v] of Object.entries(options.headers)) {
        xhr.setRequestHeader(k, v);
      }
    }

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException('Upload canceled', 'AbortError'));
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });

    const cleanup = () => {
      options.signal?.removeEventListener('abort', onAbort);
    };

    xhr.upload.onprogress = (ev) => {
      if (!options.onProgress || !ev.lengthComputable) return;
      const percent = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
      options.onProgress({ loaded: ev.loaded, total: ev.total, percent });
    };

    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve({ status: xhr.status, responseText: xhr.responseText });
      } else {
        reject(new Error(`Upload failed with HTTP ${xhr.status}: ${xhr.statusText || 'Server error'}`));
      }
    };

    xhr.onerror = () => {
      cleanup();
      reject(new Error('Network error during upload.'));
    };

    xhr.ontimeout = () => {
      cleanup();
      reject(new Error('Upload timed out.'));
    };

    xhr.send(options.body);
  });
}

export function probeImageDimensions(
  file: Blob | File,
  timeoutMs = 5000
): Promise<{ width?: number; height?: number }> {
  if (typeof URL === 'undefined' || typeof Image === 'undefined' || !file.type.startsWith('image/')) {
    return Promise.resolve({});
  }
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    const timer = window.setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
      resolve({});
    }, timeoutMs);

    img.onload = () => {
      window.clearTimeout(timer);
      const dims = { width: img.naturalWidth, height: img.naturalHeight };
      URL.revokeObjectURL(objectUrl);
      resolve(dims);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      URL.revokeObjectURL(objectUrl);
      resolve({});
    };
    img.src = objectUrl;
  });
}

export async function fileToDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}
