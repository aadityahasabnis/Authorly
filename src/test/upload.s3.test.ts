import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createS3Config } from '../media/config-helpers';
import { uploadToS3 } from '../media/adapters/s3-presigned';
import { ImageUploadService } from '../media/upload-service';
import type { UploadConfig } from '../media/types';

describe('S3 Upload Credential Hardening (SEC-005)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates S3 config with only region and bucket without warnings', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const config = createS3Config({
      region: 'us-east-1',
      bucket: 'my-images-bucket',
      apiEndpoint: '/api/s3/presigned-url',
    });

    expect(config.provider).toBe('s3');
    expect(config.s3).toEqual({
      region: 'us-east-1',
      bucket: 'my-images-bucket',
      prefix: undefined,
      acl: 'public-read',
      apiEndpoint: '/api/s3/presigned-url',
      cloudFrontDomain: undefined,
    });
    expect(config.s3).not.toHaveProperty('accessKeyId');
    expect(config.s3).not.toHaveProperty('secretAccessKey');
    expect(warnSpy).not.toHaveBeenCalled();
  });

  it('throws when region or bucket is missing', () => {
    expect(() =>
      createS3Config({
        region: '',
        bucket: 'my-images-bucket',
      })
    ).toThrow(/region, bucket/);

    expect(() =>
      createS3Config({
        region: 'us-east-1',
        bucket: '',
      })
    ).toThrow(/region, bucket/);
  });

  it('warns in development and strips deprecated credentials in createS3Config without leaking values', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dummyKey = 'deprecated-unused-test-key';
    const dummySecret = 'deprecated-unused-test-secret';

    const config = createS3Config({
      region: 'us-east-1',
      bucket: 'my-images-bucket',
      accessKeyId: dummyKey,
      secretAccessKey: dummySecret,
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const warningMsg = String(warnSpy.mock.calls[0][0]);
    expect(warningMsg).toContain('deprecated');
    expect(warningMsg).not.toContain(dummyKey);
    expect(warningMsg).not.toContain(dummySecret);

    expect(config.s3).not.toHaveProperty('accessKeyId');
    expect(config.s3).not.toHaveProperty('secretAccessKey');
  });

  it('warns when ImageUploadService receives deprecated S3 credentials directly', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dummyKey = 'deprecated-service-key';
    const dummySecret = 'deprecated-service-secret';

    const manualConfig: UploadConfig = {
      provider: 's3',
      s3: {
        region: 'us-east-1',
        bucket: 'my-images-bucket',
        accessKeyId: dummyKey,
        secretAccessKey: dummySecret,
      },
    };

    const service = new ImageUploadService(manualConfig);
    expect(service).toBeDefined();
    expect(warnSpy).toHaveBeenCalledTimes(1);
    const warningMsg = String(warnSpy.mock.calls[0][0]);
    expect(warningMsg).toContain('deprecated');
    expect(warningMsg).not.toContain(dummyKey);
    expect(warningMsg).not.toContain(dummySecret);
  });

  it('uploadToS3 never sends deprecated credentials in fetch or XHR requests', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dummyKey = 'deprecated-upload-key';
    const dummySecret = 'deprecated-upload-secret';

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        presignedUrl: 'https://s3.example.com/presigned-put',
        publicUrl: 'https://cdn.example.com/uploads/photo.png',
        key: 'uploads/photo.png',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const xhrHeaders: Array<[string, string]> = [];
    const xhrOpenCalls: Array<[string, string]> = [];

    class MockXMLHttpRequest {
      upload: { addEventListener: (event: string, cb: (e: unknown) => void) => void } = {
        addEventListener: () => {},
      };
      status = 200;
      private listeners: Record<string, Array<() => void>> = {};

      addEventListener(event: string, cb: () => void) {
        this.listeners[event] = this.listeners[event] || [];
        this.listeners[event].push(cb);
      }

      open(method: string, url: string) {
        xhrOpenCalls.push([method, url]);
      }

      setRequestHeader(name: string, value: string) {
        xhrHeaders.push([name, value]);
      }

      send() {
        for (const cb of this.listeners['load'] || []) {
          cb();
        }
      }
    }
    vi.stubGlobal('XMLHttpRequest', MockXMLHttpRequest);

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-image');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    class MockImage {
      naturalWidth = 800;
      naturalHeight = 600;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => {
          this.onload?.();
        });
      }
    }
    vi.stubGlobal('Image', MockImage);

    const file = new File([new Uint8Array([137, 80, 78, 71])], 'photo.png', {
      type: 'image/png',
    });

    const result = await uploadToS3(file, {
      region: 'us-east-1',
      bucket: 'my-images-bucket',
      accessKeyId: dummyKey,
      secretAccessKey: dummySecret,
      apiEndpoint: '/api/s3/presigned-url',
    });

    expect(warnSpy).toHaveBeenCalledTimes(1);
    const warningMsg = String(warnSpy.mock.calls[0][0]);
    expect(warningMsg).not.toContain(dummyKey);
    expect(warningMsg).not.toContain(dummySecret);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [endpoint, init] = fetchMock.mock.calls[0];
    expect(endpoint).toBe('/api/s3/presigned-url');
    const serializedInit = JSON.stringify(init);
    expect(serializedInit).not.toContain(dummyKey);
    expect(serializedInit).not.toContain(dummySecret);
    expect(serializedInit).not.toContain('accessKeyId');
    expect(serializedInit).not.toContain('secretAccessKey');

    const parsedBody = JSON.parse(String((init as RequestInit).body));
    expect(parsedBody).toMatchObject({
      fileName: 'photo.png',
      fileType: 'image/png',
      bucket: 'my-images-bucket',
      region: 'us-east-1',
    });

    expect(xhrOpenCalls).toEqual([['PUT', 'https://s3.example.com/presigned-put']]);
    expect(JSON.stringify(xhrHeaders)).not.toContain(dummyKey);
    expect(JSON.stringify(xhrHeaders)).not.toContain(dummySecret);

    expect(result).toEqual({
      url: 'https://cdn.example.com/uploads/photo.png',
      width: 800,
      height: 600,
      format: 'png',
      size: 4,
      publicId: 'uploads/photo.png',
    });
  });

  it('suppresses deprecated credential warning when NODE_ENV is production', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const originalNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';

    try {
      const config = createS3Config({
        region: 'us-east-1',
        bucket: 'my-images-bucket',
        accessKeyId: 'deprecated-prod-key',
        secretAccessKey: 'deprecated-prod-secret',
      });

      expect(warnSpy).not.toHaveBeenCalled();
      expect(config.s3).not.toHaveProperty('accessKeyId');
      expect(config.s3).not.toHaveProperty('secretAccessKey');
    } finally {
      process.env.NODE_ENV = originalNodeEnv;
    }
  });

  it('ImageUploadService.upload() with direct S3Config ignores deprecated credentials', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dummyKey = 'deprecated-direct-key';
    const dummySecret = 'deprecated-direct-secret';

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        presignedUrl: 'https://s3.example.com/presigned-put',
        publicUrl: 'https://cdn.example.com/uploads/direct.png',
        key: 'uploads/direct.png',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    class MockXMLHttpRequest {
      upload = { addEventListener: () => {} };
      status = 200;
      private listeners: Record<string, Array<() => void>> = {};
      addEventListener(event: string, cb: () => void) {
        this.listeners[event] = this.listeners[event] || [];
        this.listeners[event].push(cb);
      }
      open() {}
      setRequestHeader() {}
      send() {
        for (const cb of this.listeners['load'] || []) cb();
      }
    }
    vi.stubGlobal('XMLHttpRequest', MockXMLHttpRequest);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-image');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    class MockImage {
      naturalWidth = 100;
      naturalHeight = 100;
      onload: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    const service = new ImageUploadService({
      provider: 's3',
      s3: {
        region: 'us-east-1',
        bucket: 'my-images-bucket',
        accessKeyId: dummyKey,
        secretAccessKey: dummySecret,
      },
    });

    const file = new File([new Uint8Array([137, 80, 78, 71])], 'direct.png', {
      type: 'image/png',
    });

    const result = await service.upload(file);
    expect(result.url).toBe('https://cdn.example.com/uploads/direct.png');
    expect(warnSpy).toHaveBeenCalled();
    const serializedFetch = JSON.stringify(fetchMock.mock.calls[0]);
    expect(serializedFetch).not.toContain(dummyKey);
    expect(serializedFetch).not.toContain(dummySecret);
  });

  it('rejects failed presigned URL requests without exposing credentials', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dummyKey = 'deprecated-fail-key';
    const dummySecret = 'deprecated-fail-secret';

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
      })
    );

    const file = new File([new Uint8Array([137, 80, 78, 71])], 'fail.png', {
      type: 'image/png',
    });

    try {
      await uploadToS3(file, {
        region: 'us-east-1',
        bucket: 'my-images-bucket',
        accessKeyId: dummyKey,
        secretAccessKey: dummySecret,
      });
      expect.unreachable('Expected uploadToS3 to reject');
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
      const msg = (err as Error).message;
      expect(msg).toContain('Failed to get presigned URL');
      expect(msg).not.toContain(dummyKey);
      expect(msg).not.toContain(dummySecret);
    }
  });

  it('rejects expired/403 presigned PUT responses without exposing credentials', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const dummyKey = 'deprecated-403-key';
    const dummySecret = 'deprecated-403-secret';

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          presignedUrl: 'https://s3.example.com/expired-presigned',
          publicUrl: 'https://cdn.example.com/uploads/expired.png',
          key: 'uploads/expired.png',
        }),
      })
    );

    class Mock403XHR {
      upload = { addEventListener: () => {} };
      status = 403;
      private listeners: Record<string, Array<() => void>> = {};
      addEventListener(event: string, cb: () => void) {
        this.listeners[event] = this.listeners[event] || [];
        this.listeners[event].push(cb);
      }
      open() {}
      setRequestHeader() {}
      send() {
        for (const cb of this.listeners['load'] || []) cb();
      }
    }
    vi.stubGlobal('XMLHttpRequest', Mock403XHR);

    const file = new File([new Uint8Array([137, 80, 78, 71])], 'expired.png', {
      type: 'image/png',
    });

    try {
      await uploadToS3(file, {
        region: 'us-east-1',
        bucket: 'my-images-bucket',
        accessKeyId: dummyKey,
        secretAccessKey: dummySecret,
      });
      expect.unreachable('Expected uploadToS3 to reject on 403');
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
      const msg = (err as Error).message;
      expect(msg).toContain('403');
      expect(msg).not.toContain(dummyKey);
      expect(msg).not.toContain(dummySecret);
    }
  });

  it.each([
    'not-a-valid-url',
    '',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'ftp://s3.example.com/file.png',
    'http://s3.example.com/insecure-remote',
  ])('rejects unsafe or malformed presignedUrl (%s) without logging it', async (badUrl) => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          presignedUrl: badUrl,
          publicUrl: 'https://cdn.example.com/uploads/bad.png',
          key: 'uploads/bad.png',
        }),
      })
    );

    const openSpy = vi.fn();
    class MockXHR {
      upload = { addEventListener: () => {} };
      addEventListener() {}
      open = openSpy;
    }
    vi.stubGlobal('XMLHttpRequest', MockXHR);

    const file = new File([new Uint8Array([137, 80, 78, 71])], 'bad.png', {
      type: 'image/png',
    });

    try {
      await uploadToS3(file, {
        region: 'us-east-1',
        bucket: 'my-images-bucket',
      });
      expect.unreachable('Expected bad presignedUrl to be rejected');
    } catch (err) {
      expect(openSpy).not.toHaveBeenCalled();
      const msg = (err as Error).message;
      if (badUrl) {
        expect(msg).not.toContain(badUrl);
      }
    }
  });

  it('permits http://localhost presignedUrl for local development', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          presignedUrl: 'http://localhost:9000/my-bucket/local.png?X-Amz-Signature=abc',
          publicUrl: 'http://localhost:9000/my-bucket/local.png',
          key: 'local.png',
        }),
      })
    );

    const openSpy = vi.fn();
    class MockLocalXHR {
      upload = { addEventListener: () => {} };
      status = 200;
      private listeners: Record<string, Array<() => void>> = {};
      addEventListener(event: string, cb: () => void) {
        this.listeners[event] = this.listeners[event] || [];
        this.listeners[event].push(cb);
      }
      open = openSpy;
      setRequestHeader() {}
      send() {
        for (const cb of this.listeners['load'] || []) cb();
      }
    }
    vi.stubGlobal('XMLHttpRequest', MockLocalXHR);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-local');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    class MockImage {
      naturalWidth = 64;
      naturalHeight = 64;
      onload: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', MockImage);

    const file = new File([new Uint8Array([137, 80, 78, 71])], 'local.png', {
      type: 'image/png',
    });

    const result = await uploadToS3(file, {
      region: 'us-east-1',
      bucket: 'my-bucket',
    });

    expect(openSpy).toHaveBeenCalledWith(
      'PUT',
      'http://localhost:9000/my-bucket/local.png?X-Amz-Signature=abc'
    );
    expect(result.url).toBe('http://localhost:9000/my-bucket/local.png');
  });

  it('forwards AbortSignal to cancel presigned XHR upload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          presignedUrl: 'https://s3.example.com/presigned-abort',
          publicUrl: 'https://cdn.example.com/uploads/abort.png',
          key: 'uploads/abort.png',
        }),
      })
    );

    const controller = new AbortController();
    class MockAbortXHR {
      upload = { addEventListener: () => {} };
      private listeners: Record<string, Array<() => void>> = {};
      addEventListener(event: string, cb: () => void) {
        this.listeners[event] = this.listeners[event] || [];
        this.listeners[event].push(cb);
      }
      open() {}
      setRequestHeader() {}
      abort() {
        for (const cb of this.listeners['abort'] || []) cb();
      }
      send() {
        controller.abort();
      }
    }
    vi.stubGlobal('XMLHttpRequest', MockAbortXHR);

    const file = new File([new Uint8Array([137, 80, 78, 71])], 'abort.png', {
      type: 'image/png',
    });

    await expect(
      uploadToS3(
        file,
        { region: 'us-east-1', bucket: 'my-bucket' },
        undefined,
        controller.signal
      )
    ).rejects.toThrow(/cancelled/);
  });
});
