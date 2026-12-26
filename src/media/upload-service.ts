/**
 * Image Upload Service (Canonical: `src/media/upload-service.ts`)
 * Validates files/configs and routes uploads to Cloudinary, S3 presigned, or custom adapters.
 */

import type { UploadConfig, UploadResult, UploadProgress } from './types';
import { UploadError } from './types';
import { warnDeprecatedS3Credentials } from './config-helpers';
import { uploadToCloudinary } from './adapters/cloudinary';
import { uploadToS3 } from './adapters/s3-presigned';
import { sanitizeUrl } from '../serialization/sanitize';

export const DEFAULT_MAX_UPLOAD_SIZE = 10 * 1024 * 1024; // 10MB
// SVG is excluded by default due to stored XSS risk when served inline (SEC-007)
export const DEFAULT_ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
] as const;

export class ImageUploadService {
  private config: UploadConfig;

  constructor(config: UploadConfig) {
    this.config = {
      ...config,
      maxSizeBytes: config.maxSizeBytes ?? DEFAULT_MAX_UPLOAD_SIZE,
      allowedTypes: config.allowedTypes ?? [...DEFAULT_ALLOWED_IMAGE_TYPES],
      autoOptimize: config.autoOptimize ?? true,
      generateResponsive: config.generateResponsive ?? true,
    };

    this.validateConfig();
  }

  /**
   * Upload an image file with optional progress callback and AbortSignal cancellation.
   */
  async upload(
    file: File,
    onProgress?: (progress: UploadProgress) => void,
    signal?: AbortSignal,
  ): Promise<UploadResult> {
    this.validateFile(file);

    if (signal?.aborted) {
      throw new UploadError('Upload was cancelled', 'ABORTED');
    }

    try {
      let result: UploadResult;

      switch (this.config.provider) {
        case 'cloudinary':
          if (!this.config.cloudinary) {
            throw new UploadError('Cloudinary configuration is missing', 'CONFIG_ERROR');
          }
          result = await uploadToCloudinary(file, this.config.cloudinary, onProgress, signal);
          break;

        case 's3':
          if (!this.config.s3) {
            throw new UploadError('S3 configuration is missing', 'CONFIG_ERROR');
          }
          result = await uploadToS3(file, this.config.s3, onProgress, signal);
          break;

        case 'custom':
          if (!this.config.customUpload) {
            throw new UploadError('Custom upload function is missing', 'CONFIG_ERROR');
          }
          result = await this.config.customUpload(file, onProgress, signal);
          break;

        default:
          throw new UploadError(`Unknown provider: ${String(this.config.provider)}`, 'CONFIG_ERROR');
      }

      const safeUrl = sanitizeUrl(result.url, 'image');
      if (!safeUrl) {
        throw new UploadError('Upload provider returned an unsafe or invalid URL', 'NETWORK_ERROR');
      }

      return { ...result, url: safeUrl };
    } catch (error) {
      if (error instanceof UploadError) {
        throw error;
      }
      if (error instanceof DOMException && error.name === 'AbortError') {
        throw new UploadError('Upload was cancelled', 'ABORTED');
      }
      throw new UploadError(
        `Upload failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        'UNKNOWN',
      );
    }
  }

  private validateConfig(): void {
    if (!this.config.provider) {
      throw new UploadError('Upload provider is required', 'CONFIG_ERROR');
    }

    if (this.config.provider === 'cloudinary') {
      if (!this.config.cloudinary?.cloudName || !this.config.cloudinary?.uploadPreset) {
        throw new UploadError(
          'Cloudinary requires cloudName and uploadPreset. Get them at: https://cloudinary.com/console',
          'CONFIG_ERROR',
        );
      }
    }

    if (this.config.provider === 's3') {
      if (!this.config.s3?.bucket || !this.config.s3?.region) {
        throw new UploadError('S3 requires bucket and region', 'CONFIG_ERROR');
      }
      warnDeprecatedS3Credentials(this.config.s3);
    }

    if (this.config.provider === 'custom') {
      if (!this.config.customUpload) {
        throw new UploadError('Custom provider requires customUpload function', 'CONFIG_ERROR');
      }
    }

    if (
      this.config.maxSizeBytes !== undefined &&
      (!Number.isFinite(this.config.maxSizeBytes) || this.config.maxSizeBytes < 0)
    ) {
      throw new UploadError('maxSizeBytes must be a non-negative finite number', 'CONFIG_ERROR');
    }
  }

  private validateFile(file: File): void {
    const maxSize = this.config.maxSizeBytes ?? DEFAULT_MAX_UPLOAD_SIZE;
    if (file.size > maxSize) {
      const maxSizeMB = Math.round((maxSize / 1024 / 1024) * 100) / 100;
      throw new UploadError(`File too large. Maximum size is ${maxSizeMB}MB`, 'FILE_TOO_LARGE');
    }

    const fileType = (file.type || '').toLowerCase();
    const allowedTypes = (this.config.allowedTypes ?? DEFAULT_ALLOWED_IMAGE_TYPES).map((t) =>
      t.toLowerCase(),
    );

    if (!allowedTypes.includes(fileType)) {
      const allowedExtensions = allowedTypes.map((type) => type.split('/')[1] || type).join(', ');
      throw new UploadError(
        `Invalid file type. Allowed types: ${allowedExtensions}`,
        'INVALID_TYPE',
      );
    }

    if (!fileType.startsWith('image/')) {
      throw new UploadError('Only image files are allowed', 'INVALID_TYPE');
    }
  }

  static getErrorMessage(error: unknown): string {
    if (error instanceof UploadError) return error.message;
    if (error instanceof Error) return error.message;
    return 'An unknown error occurred during upload';
  }
}

export function isUploadConfigValid(config?: UploadConfig): boolean {
  if (!config) return false;
  try {
    new ImageUploadService(config);
    return true;
  } catch {
    return false;
  }
}
