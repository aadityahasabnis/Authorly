import { describe, it, expect, vi, afterEach } from 'vitest';
import { ImageUploadService } from '../media/upload-service';
import { optimizeCloudinaryUrl, generateCloudinarySrcset, uploadToCloudinary } from '../media/adapters/cloudinary';
import { generateS3Url, uploadToS3 } from '../media/adapters/s3-presigned';
import { normalizeUrl, isVideoUrl, getFaviconUrl, fetchLinkPreview } from '../media/opengraph';

describe('Phase C Media & OpenGraph hardening', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('enforces maxSizeBytes=0, case-insensitive MIME, AbortSignal, and returned URL validation', async () => {
    const zeroService = new ImageUploadService({
      provider: 'custom',
      maxSizeBytes: 0,
      customUpload: async () => ({
        url: 'https://example.com/a.png',
        width: 10,
        height: 10,
        format: 'png',
        size: 1,
      }),
    });
    const png = new File(['x'], 'a.png', { type: 'IMAGE/PNG' });
    await expect(zeroService.upload(png)).rejects.toMatchObject({ code: 'FILE_TOO_LARGE' });

    const badUrlService = new ImageUploadService({
      provider: 'custom',
      customUpload: async () => ({
        url: 'javascript:alert(1)',
        width: 10,
        height: 10,
        format: 'png',
        size: 1,
      }),
    });
    await expect(badUrlService.upload(png)).rejects.toMatchObject({ code: 'NETWORK_ERROR' });

    const controller = new AbortController();
    controller.abort();
    const okService = new ImageUploadService({
      provider: 'custom',
      customUpload: async (_f, _p, signal) => {
        expect(signal).toBe(controller.signal);
        return { url: 'https://example.com/a.png', width: 10, height: 10, format: 'png', size: 1 };
      },
    });
    await expect(okService.upload(png, undefined, controller.signal)).rejects.toMatchObject({
      code: 'ABORTED',
    });
  });

  it('encodes Cloudinary cloudName, checks hostname strictly, and avoids double-transforms', async () => {
    expect(optimizeCloudinaryUrl('https://evil.com/?q=cloudinary.com/upload/a.jpg')).toBe(
      'https://evil.com/?q=cloudinary.com/upload/a.jpg',
    );
    expect(
      optimizeCloudinaryUrl('https://res.cloudinary.com/demo/image/upload/q_auto,f_auto/sample.jpg'),
    ).toBe('https://res.cloudinary.com/demo/image/upload/q_auto,f_auto/sample.jpg');

    const srcset = generateCloudinarySrcset(
      'https://res.cloudinary.com/demo/image/upload/q_auto,f_auto/sample.jpg',
      [480],
    );
    expect(srcset).toBe('https://res.cloudinary.com/demo/image/upload/w_480,q_auto,f_auto/sample.jpg 480w');

    let openedUrl = '';
    class MockXHR {
      timeout = 0;
      status = 200;
      responseText = JSON.stringify({
        secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/a.png',
        public_id: 'a',
        width: 10,
        height: 10,
        format: 'png',
        bytes: 1,
      });
      upload = { addEventListener: () => {} };
      private listeners: Record<string, Array<() => void>> = {};
      addEventListener(event: string, cb: () => void) {
        this.listeners[event] = this.listeners[event] || [];
        this.listeners[event].push(cb);
      }
      open(_m: string, url: string) {
        openedUrl = url;
      }
      send() {
        (this.listeners['load'] || []).forEach((cb) => cb());
      }
    }
    vi.stubGlobal('XMLHttpRequest', MockXHR);
    const res = await uploadToCloudinary(new File(['x'], 'a.png', { type: 'image/png' }), {
      cloudName: 'my cloud/x',
      uploadPreset: 'unsigned',
    });
    expect(openedUrl).toContain('my%20cloud%2Fx');
    expect(res.url).toBe('https://res.cloudinary.com/demo/image/upload/v1/a.png');
  });

  it('sanitizes S3 keys and tolerates post-PUT dimension errors', async () => {
    expect(generateS3Url('bucket', 'us-east-1', '../evil/path name.png')).toBe(
      'https://bucket.s3.us-east-1.amazonaws.com/evil/path_name.png',
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          presignedUrl: 'https://s3.example.com/put',
          publicUrl: 'https://cdn.example.com/ok.png',
          key: '../uploads/ok.png',
        }),
      }),
    );
    class OkXHR {
      timeout = 0;
      status = 200;
      upload = { addEventListener: () => {} };
      private listeners: Record<string, Array<() => void>> = {};
      addEventListener(event: string, cb: () => void) {
        this.listeners[event] = this.listeners[event] || [];
        this.listeners[event].push(cb);
      }
      open() {}
      setRequestHeader() {}
      send() {
        (this.listeners['load'] || []).forEach((cb) => cb());
      }
    }
    vi.stubGlobal('XMLHttpRequest', OkXHR);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:broken');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    class BrokenImage {
      onerror: (() => void) | null = null;
      set src(_v: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', BrokenImage);

    const res = await uploadToS3(new File(['x'], 'ok.png', { type: 'image/png' }), {
      bucket: 'b',
      region: 'us-east-1',
    });
    expect(res.width).toBe(0);
    expect(res.publicId).toBe('uploads/ok.png');
  });

  it('hardens OpenGraph normalizeUrl, isVideoUrl, privacy-respecting favicon, and backend fetcher', async () => {
    expect(normalizeUrl('javascript:alert(1)')).toBe('');
    expect(normalizeUrl('data:text/html,hi')).toBe('');
    expect(normalizeUrl('example.com/post')).toBe('https://example.com/post');

    expect(isVideoUrl('https://www.youtube.com/shorts/abc123')).toBe(true);
    expect(isVideoUrl('https://www.youtube.com/live/abc123')).toBe(true);
    expect(isVideoUrl('https://www.twitch.tv/someone')).toBe(false);

    expect(getFaviconUrl('https://secret.internal')).toBe('');
    expect(getFaviconUrl('https://example.com', { allowExternalService: true })).toContain(
      'domain=example.com',
    );

    const preview = await fetchLinkPreview('https://example.com/hello-world', {
      fetcher: async (u) => ({
        url: u,
        title: 'Custom Title',
        image: 'javascript:alert(1)',
      }),
    });
    expect(preview?.title).toBe('Custom Title');
    expect(preview?.image).toBeUndefined();
  });
});
