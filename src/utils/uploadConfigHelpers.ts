/**
 * Thin compatibility re-export shim.
 * Canonical module lives in `src/media/config-helpers.ts`.
 * Internal `warnDeprecatedS3Credentials` is intentionally not re-exported.
 */

export {
  createCloudinaryConfig,
  createS3Config,
  createCustomUploadConfig,
  validateCloudinaryEnv,
  validateS3Env,
} from '../media/config-helpers';
