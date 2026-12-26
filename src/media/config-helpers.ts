/**
 * Upload Configuration Helpers (Canonical: `src/media/config-helpers.ts`)
 */

import type { UploadConfig, CloudinaryConfig, S3Config, CustomUploadFunction } from './types';

const warnedConfigObjects = new WeakSet<object>();

/**
 * Detect production mode without referencing `import.meta` (which causes Vite
 * to inject `require("url")` in CJS builds) or optional-chaining `process.env.NODE_ENV`.
 */
function isProductionEnv(): boolean {
  try {
    if (process.env.NODE_ENV === 'production') return true;
  } catch {
    // `process` is undefined in unpolyfilled browser runtimes
  }
  return false;
}

/**
 * Validate a CloudFront domain string (hostname only or https:// host; strips scheme).
 */
function sanitizeCloudFrontDomain(raw?: string): string | undefined {
  if (!raw?.trim()) return undefined;
  const cleaned = raw.trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!/^[a-zA-Z0-9.-]+(?::\d+)?$/.test(cleaned)) {
    throw new Error('Invalid cloudFrontDomain format');
  }
  return cleaned;
}

/**
 * Create Cloudinary upload configuration.
 *
 * @example
 * ```typescript
 * const config = createCloudinaryConfig({
 *   cloudName: import.meta.env.VITE_CLOUDINARY_CLOUD_NAME,
 *   uploadPreset: import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET,
 * });
 * ```
 */
export function createCloudinaryConfig(options: {
  cloudName: string;
  uploadPreset: string;
  apiKey?: string;
  folder?: string;
  tags?: string[];
  maxSizeMB?: number;
  autoOptimize?: boolean;
}): UploadConfig {
  const {
    cloudName,
    uploadPreset,
    apiKey,
    folder,
    tags,
    maxSizeMB = 10,
    autoOptimize = true,
  } = options;

  if (!cloudName || !uploadPreset) {
    throw new Error(
      'Cloudinary configuration requires cloudName and uploadPreset.\n' +
        'Get them at: https://cloudinary.com/console/settings/upload',
    );
  }
  if (!Number.isFinite(maxSizeMB) || maxSizeMB <= 0) {
    throw new Error('maxSizeMB must be a positive number');
  }

  const cloudinaryConfig: CloudinaryConfig = {
    cloudName: cloudName.trim(),
    uploadPreset: uploadPreset.trim(),
    apiKey,
    folder,
    tags,
  };

  return {
    provider: 'cloudinary',
    cloudinary: cloudinaryConfig,
    maxSizeBytes: maxSizeMB * 1024 * 1024,
    autoOptimize,
    generateResponsive: true,
  };
}

/**
 * Emit a development-only warning when deprecated browser-side S3 credentials
 * are supplied. Deduplicated per config object. Never logs credential values.
 */
export function warnDeprecatedS3Credentials(
  config?: { accessKeyId?: string; secretAccessKey?: string },
): void {
  if (!config) return;
  if (warnedConfigObjects.has(config)) return;
  const hasDeprecatedCreds = Boolean(config.accessKeyId || config.secretAccessKey);
  if (!hasDeprecatedCreds) return;

  warnedConfigObjects.add(config);
  if (!isProductionEnv()) {
    console.warn(
      '[Authorly] Passing `accessKeyId` or `secretAccessKey` to browser S3 config is deprecated and ignored. ' +
        'These fields will be removed in 1.0.0. Generate short-lived presigned URLs on your backend via `apiEndpoint` or use `customUpload`.',
    );
  }
}

/**
 * Create AWS S3 upload configuration (presigned URL architecture).
 */
export function createS3Config(options: {
  region: string;
  bucket: string;
  /** @deprecated Ignored in browser builds; removed in 1.0.0. */
  accessKeyId?: string;
  /** @deprecated Ignored in browser builds; removed in 1.0.0. */
  secretAccessKey?: string;
  prefix?: string;
  acl?: 'private' | 'public-read' | 'public-read-write';
  apiEndpoint?: string;
  cloudFrontDomain?: string;
  maxSizeMB?: number;
}): UploadConfig {
  const {
    region,
    bucket,
    prefix,
    acl = 'public-read',
    apiEndpoint,
    cloudFrontDomain,
    maxSizeMB = 10,
  } = options;

  warnDeprecatedS3Credentials(options);

  if (!region || !bucket) {
    throw new Error(
      'S3 configuration requires: region, bucket\n' +
        'Example:\n' +
        '  region: "us-east-1"\n' +
        '  bucket: "my-images-bucket"\n' +
        '  apiEndpoint: "/api/s3/presigned-url" (optional)',
    );
  }
  if (!Number.isFinite(maxSizeMB) || maxSizeMB <= 0) {
    throw new Error('maxSizeMB must be a positive number');
  }

  const s3Config: S3Config = {
    region: region.trim(),
    bucket: bucket.trim(),
    prefix,
    acl,
    apiEndpoint,
    cloudFrontDomain: sanitizeCloudFrontDomain(cloudFrontDomain),
  };

  return {
    provider: 's3',
    s3: s3Config,
    maxSizeBytes: maxSizeMB * 1024 * 1024,
    autoOptimize: false,
    generateResponsive: true,
  };
}

/**
 * Create custom upload configuration.
 */
export function createCustomUploadConfig(
  uploadFn: CustomUploadFunction,
  options?: {
    maxSizeMB?: number;
    allowedTypes?: string[];
  },
): UploadConfig {
  const { maxSizeMB = 10, allowedTypes } = options || {};

  if (typeof uploadFn !== 'function') {
    throw new Error('Custom upload requires a function');
  }
  if (!Number.isFinite(maxSizeMB) || maxSizeMB <= 0) {
    throw new Error('maxSizeMB must be a positive number');
  }

  return {
    provider: 'custom',
    customUpload: uploadFn,
    maxSizeBytes: maxSizeMB * 1024 * 1024,
    allowedTypes,
    autoOptimize: false,
    generateResponsive: false,
  };
}

/**
 * Validate environment variables for Cloudinary.
 */
export function validateCloudinaryEnv(): {
  isValid: boolean;
  cloudName?: string;
  uploadPreset?: string;
  errors: string[];
} {
  const errors: string[] = [];
  const env = typeof process !== 'undefined' ? process.env : undefined;
  const cloudName =
    env?.CLOUDINARY_CLOUD_NAME ||
    env?.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME ||
    env?.VITE_CLOUDINARY_CLOUD_NAME;
  const uploadPreset =
    env?.CLOUDINARY_UPLOAD_PRESET ||
    env?.NEXT_PUBLIC_CLOUDINARY_UPLOAD_PRESET ||
    env?.VITE_CLOUDINARY_UPLOAD_PRESET;

  if (!cloudName) {
    errors.push('Missing CLOUDINARY_CLOUD_NAME environment variable');
  }
  if (!uploadPreset) {
    errors.push('Missing CLOUDINARY_UPLOAD_PRESET environment variable');
  }

  return { isValid: errors.length === 0, cloudName, uploadPreset, errors };
}

/**
 * Validate server-side environment variables for S3 presigned URL generation.
 */
export function validateS3Env(): {
  isValid: boolean;
  region?: string;
  bucket?: string;
  errors: string[];
} {
  const errors: string[] = [];
  const env = typeof process !== 'undefined' ? process.env : undefined;
  const region = env?.AWS_REGION;
  const bucket = env?.AWS_BUCKET;

  if (!region) {
    errors.push('Missing AWS_REGION environment variable');
  }
  if (!bucket) {
    errors.push('Missing AWS_BUCKET environment variable');
  }

  return { isValid: errors.length === 0, region, bucket, errors };
}
