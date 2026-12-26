/**
 * AWS S3 Presigned Upload Adapter (Canonical: `src/media/adapters/s3-presigned.ts`)
 */

import type { S3Config, UploadResult, UploadProgress } from '../types';
import { UploadError } from '../types';
import { warnDeprecatedS3Credentials } from '../config-helpers';
import { sanitizeUrl } from '../../serialization/sanitize';

const DEFAULT_TIMEOUT_MS = 60_000;

function sanitizeS3Segment(raw: string): string {
  return raw
    .replace(/\\/g, '/')
    .split('/')
    .map((seg) => seg.trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .map((seg) => seg.replace(/[^a-zA-Z0-9._-]/g, '_'))
    .join('/');
}

function sanitizeDomain(rawDomain: string): string {
  return rawDomain.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
}

/**
 * Upload image to S3 via a backend-generated presigned PUT URL.
 */
export async function uploadToS3(
  file: File,
  config: S3Config,
  onProgress?: (progress: UploadProgress) => void,
  signal?: AbortSignal,
): Promise<UploadResult> {
  warnDeprecatedS3Credentials(config);

  if (!config.bucket || !config.region) {
    throw new UploadError(
      'S3 configuration incomplete. Please provide bucket and region.',
      'CONFIG_ERROR',
    );
  }

  if (signal?.aborted) {
    throw new UploadError('S3 upload was cancelled', 'ABORTED');
  }

  try {
    const presignedData = await getPresignedUrl(file, config, signal);
    await uploadToPresignedUrl(presignedData.url, file, onProgress, signal);

    // Do not fail a completed PUT upload if local dimension probing fails
    let width = 0;
    let height = 0;
    try {
      const dims = await getImageDimensions(file);
      width = dims.width;
      height = dims.height;
    } catch {
      // Leave width/height as 0 when browser cannot decode image metadata
    }

    const safePublicUrl = sanitizeUrl(presignedData.publicUrl, 'image');
    if (!safePublicUrl) {
      throw new UploadError('Server returned an invalid public image URL', 'NETWORK_ERROR');
    }

    return {
      url: safePublicUrl,
      width,
      height,
      format: file.type.split('/')[1] || 'unknown',
      size: file.size,
      publicId: presignedData.key,
    };
  } catch (error) {
    if (error instanceof UploadError) {
      throw error;
    }
    if (error instanceof Error && error.name === 'AbortError') {
      throw new UploadError('Upload was cancelled', 'ABORTED');
    }
    throw new UploadError(
      `S3 upload failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      'NETWORK_ERROR',
    );
  }
}

function validatePresignedUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new UploadError('Invalid presigned URL returned by server', 'NETWORK_ERROR');
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new UploadError('Invalid presigned URL returned by server', 'NETWORK_ERROR');
  }

  if (parsed.username || parsed.password) {
    throw new UploadError('Presigned URL must not contain embedded credentials', 'NETWORK_ERROR');
  }

  if (parsed.protocol === 'https:') {
    return parsed.toString();
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalDevHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host.endsWith('.localhost');

  if (parsed.protocol === 'http:' && isLocalDevHost) {
    return parsed.toString();
  }

  throw new UploadError(
    'Presigned URL must use HTTPS (HTTP is only permitted for localhost development)',
    'NETWORK_ERROR',
  );
}

async function getPresignedUrl(
  file: File,
  config: S3Config,
  signal?: AbortSignal,
): Promise<{ url: string; publicUrl: string; key: string }> {
  const safeFileName = sanitizeS3Segment(file.name) || 'image';
  const uniqueName = `${Date.now()}-${safeFileName}`;
  const safePrefix = config.prefix ? sanitizeS3Segment(config.prefix) : '';
  const key = safePrefix ? `${safePrefix}/${uniqueName}` : uniqueName;

  const apiEndpoint = config.apiEndpoint || '/api/s3/presigned-url';

  const response = await fetch(apiEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: file.name,
      fileType: file.type,
      bucket: config.bucket,
      region: config.region,
      key,
    }),
    signal,
  });

  if (!response.ok) {
    throw new UploadError(
      `Failed to get presigned URL from server (HTTP ${response.status}). Make sure your backend API is running and returns presigned URLs.`,
      'NETWORK_ERROR',
    );
  }

  const data = (await response.json()) as {
    presignedUrl?: unknown;
    publicUrl?: string;
    key?: string;
  };
  const validatedPresignedUrl = validatePresignedUrl(data.presignedUrl);
  const resolvedKey = data.key ? sanitizeS3Segment(data.key) || key : key;

  const publicUrl = config.cloudFrontDomain
    ? generateCloudFrontUrl(config.cloudFrontDomain, resolvedKey)
    : data.publicUrl || generateS3Url(config.bucket, config.region, resolvedKey);

  return {
    url: validatedPresignedUrl,
    publicUrl,
    key: resolvedKey,
  };
}

function uploadToPresignedUrl(
  presignedUrl: string,
  file: File,
  onProgress?: (progress: UploadProgress) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new UploadError('S3 upload was cancelled', 'ABORTED'));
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
        resolve();
      } else {
        reject(new UploadError(`S3 upload failed with status ${xhr.status}`, 'NETWORK_ERROR'));
      }
    });

    xhr.addEventListener('error', () => {
      detachAbortListener();
      reject(new UploadError('Network error occurred during S3 upload', 'NETWORK_ERROR'));
    });

    xhr.addEventListener('timeout', () => {
      detachAbortListener();
      reject(new UploadError('S3 upload timed out', 'NETWORK_ERROR'));
    });

    xhr.addEventListener('abort', () => {
      detachAbortListener();
      reject(new UploadError('S3 upload was cancelled', 'ABORTED'));
    });

    xhr.open('PUT', presignedUrl);
    xhr.setRequestHeader('Content-Type', file.type);
    xhr.send(file);
  });
}

function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image'));
    };

    img.src = url;
  });
}

/**
 * Generate S3 public URL.
 */
export function generateS3Url(bucket: string, region: string, key: string): string {
  const safeKey = sanitizeS3Segment(key);
  return `https://${encodeURIComponent(bucket)}.s3.${encodeURIComponent(region)}.amazonaws.com/${safeKey}`;
}

/**
 * Generate CloudFront URL if using CDN.
 */
export function generateCloudFrontUrl(domain: string, key: string): string {
  const safeDomain = sanitizeDomain(domain);
  if (!safeDomain || !/^[a-zA-Z0-9.-]+(?::\d+)?$/.test(safeDomain)) {
    throw new UploadError('Invalid CloudFront domain configured', 'CONFIG_ERROR');
  }
  const safeKey = sanitizeS3Segment(key);
  return `https://${safeDomain}/${safeKey}`;
}
