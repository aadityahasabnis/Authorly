/**
 * Cloudinary Upload Adapter (Canonical: `src/media/adapters/cloudinary.ts`)
 */

import type { CloudinaryConfig, UploadResult, UploadProgress } from '../types';
import { UploadError } from '../types';
import { sanitizeUrl } from '../../serialization/sanitize';

const DEFAULT_TIMEOUT_MS = 60_000;

interface CloudinaryResponse {
  secure_url: string;
  public_id: string;
  width: number;
  height: number;
  format: string;
  bytes: number;
  url: string;
  thumbnail_url?: string;
}

function isCloudinaryUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname === 'res.cloudinary.com' || parsed.hostname.endsWith('.cloudinary.com');
  } catch {
    return false;
  }
}

/**
 * Upload image to Cloudinary with AbortSignal, timeout, and returned-URL validation.
 */
export async function uploadToCloudinary(
  file: File,
  config: CloudinaryConfig,
  onProgress?: (progress: UploadProgress) => void,
  signal?: AbortSignal,
): Promise<UploadResult> {
  if (!config.cloudName || !config.uploadPreset) {
    throw new UploadError(
      'Cloudinary configuration incomplete. Please provide cloudName and uploadPreset.',
      'CONFIG_ERROR',
    );
  }

  if (signal?.aborted) {
    throw new UploadError('Upload was cancelled', 'ABORTED');
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', config.uploadPreset);
  if (config.folder) formData.append('folder', config.folder);
  if (config.tags && config.tags.length > 0) formData.append('tags', config.tags.join(','));
  if (config.apiKey) formData.append('api_key', config.apiKey);

  const uploadUrl = `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`;

  try {
    return await uploadWithProgress(uploadUrl, formData, onProgress, signal);
  } catch (error) {
    if (error instanceof UploadError) {
      throw error;
    }
    throw new UploadError(
      `Upload failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      'NETWORK_ERROR',
    );
  }
}

function uploadWithProgress(
  url: string,
  formData: FormData,
  onProgress?: (progress: UploadProgress) => void,
  signal?: AbortSignal,
): Promise<UploadResult> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new UploadError('Upload was cancelled', 'ABORTED'));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.timeout = DEFAULT_TIMEOUT_MS;

    const handleAbortSignal = () => {
      xhr.abort();
    };
    const detachAbortListener = () => {
      signal?.removeEventListener('abort', handleAbortSignal);
    };
    if (signal) {
      signal.addEventListener('abort', handleAbortSignal, { once: true });
    }

    if (onProgress) {
      xhr.upload.addEventListener('progress', (event) => {
        if (event.lengthComputable) {
          onProgress({
            percent: Math.round((event.loaded / event.total) * 100),
            loaded: event.loaded,
            total: event.total,
          });
        }
      });
    }

    xhr.addEventListener('load', () => {
      detachAbortListener();
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const response: CloudinaryResponse = JSON.parse(xhr.responseText);
          const safeUrl = sanitizeUrl(response.secure_url, 'image');
          if (!safeUrl) {
            reject(new UploadError('Cloudinary returned an invalid image URL', 'NETWORK_ERROR'));
            return;
          }
          const safeThumb = response.thumbnail_url
            ? sanitizeUrl(response.thumbnail_url, 'image') || undefined
            : undefined;
          resolve({
            url: safeUrl,
            width: response.width,
            height: response.height,
            format: response.format,
            size: response.bytes,
            publicId: response.public_id,
            thumbnailUrl: safeThumb,
          });
        } catch {
          reject(new UploadError('Failed to parse Cloudinary response', 'UNKNOWN'));
        }
      } else {
        let errorMessage = `Upload failed with status ${xhr.status}`;
        try {
          const errorResponse = JSON.parse(xhr.responseText);
          if (errorResponse.error?.message) {
            errorMessage = errorResponse.error.message;
          }
        } catch {
          // Use default HTTP status message
        }
        reject(new UploadError(errorMessage, 'NETWORK_ERROR'));
      }
    });

    xhr.addEventListener('error', () => {
      detachAbortListener();
      reject(new UploadError('Network error occurred during upload', 'NETWORK_ERROR'));
    });

    xhr.addEventListener('timeout', () => {
      detachAbortListener();
      reject(new UploadError('Upload timed out', 'NETWORK_ERROR'));
    });

    xhr.addEventListener('abort', () => {
      detachAbortListener();
      reject(new UploadError('Upload was cancelled', 'ABORTED'));
    });

    xhr.open('POST', url);
    xhr.send(formData);
  });
}

/**
 * Add optimization transformations to a verified Cloudinary URL (idempotent — avoids double transforms).
 */
export function optimizeCloudinaryUrl(
  url: string,
  options: {
    width?: number;
    quality?: 'auto' | number;
    format?: 'auto' | 'webp' | 'jpg' | 'png';
  } = {},
): string {
  if (!isCloudinaryUrl(url)) return url;

  // Avoid double-transforming URLs that already have q_auto/f_auto/w_* after /upload/
  if (/\/upload\/[^/]*(?:q_auto|f_auto)/.test(url) && !options.width) {
    return url;
  }

  const { width, quality = 'auto', format = 'auto' } = options;
  const transformations: string[] = [];
  if (quality) transformations.push(`q_${quality}`);
  if (format) transformations.push(`f_${format}`);
  if (width) transformations.push(`w_${width}`);
  const transformString = transformations.join(',');

  if (!url.includes('/upload/')) return url;
  return url.replace('/upload/', `/upload/${transformString}/`);
}

/**
 * Generate responsive srcset for a verified Cloudinary URL.
 */
export function generateCloudinarySrcset(
  url: string,
  widths: number[] = [480, 768, 1024, 1280, 1920],
): string {
  if (!isCloudinaryUrl(url) || !url.includes('/upload/')) {
    return '';
  }

  // Strip any existing single optimization segment so widths stay clean
  const baseUrl = url.replace(/\/upload\/(?:(?:q_[^/,]+|f_[^/,]+|w_\d+),?)+\//, '/upload/');

  return widths
    .filter((w) => Number.isFinite(w) && w > 0)
    .map((width) => {
      const resizedUrl = baseUrl.replace('/upload/', `/upload/w_${Math.round(width)},q_auto,f_auto/`);
      return `${resizedUrl} ${Math.round(width)}w`;
    })
    .join(', ');
}
