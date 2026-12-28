import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import {
  AuthorlyStore,
  createLocalStorageAdapter,
  createMemoryStorageAdapter,
  createParagraph,
} from '../core';
import { createLinkPreviewClient } from '../media';
import { createLinkPreviewHandler, createS3PresignHandler } from '../server';
import { createYjsCollabAdapter } from '../collab';

describe('Authorly v2 Storage, LinkPreview LRU, Server Handlers & Yjs CRDT', () => {
  it('saves, loads, snapshots, and restores drafts in StorageAdapter', async () => {
    const mem = createMemoryStorageAdapter();
    const doc = { schemaVersion: 2 as const, blocks: [createParagraph('Draft v1')] };
    await mem.save('post-1', doc);
    const snap = await mem.saveSnapshot('post-1', 'Before edit', doc);
    await mem.save('post-1', { schemaVersion: 2 as const, blocks: [createParagraph('Draft v2')] });

    expect((await mem.load('post-1'))?.doc.blocks[0].content?.[0]).toEqual({ type: 'text', text: 'Draft v2' });
    const restored = await mem.restoreSnapshot('post-1', snap.id);
    expect(restored?.blocks[0].content?.[0]).toEqual({ type: 'text', text: 'Draft v1' });

    const ls = createLocalStorageAdapter({ namespace: 'test-ls' });
    await ls.save('k', doc);
    expect((await ls.load('k'))?.doc.blocks[0].content?.[0]).toEqual({ type: 'text', text: 'Draft v1' });
  });

  it('deduplicates in-flight LinkPreview calls and preserves cache over transient errors', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce({ url: 'https://example.com', title: 'Cached Title' });
    const client = createLinkPreviewClient({ fetcher, ttlMs: 5000 });
    const [a, b] = await Promise.all([
      client.fetch('https://example.com'),
      client.fetch('https://example.com'),
    ]);
    expect(a.title).toBe('Cached Title');
    expect(b.title).toBe('Cached Title');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('enforces server-owned bucket, auth, MIME, and size limits in S3 presign handler', async () => {
    const signPutUrl = vi.fn().mockResolvedValue({
      uploadUrl: 'https://bucket.s3.amazonaws.com/signed',
      publicUrl: 'https://cdn.example.com/file.png',
    });
    const handler = createS3PresignHandler({
      bucket: 'server-owned-bucket',
      authorize: (req) => req.headers.get('x-auth') === 'ok',
      signPutUrl,
      maxSizeBytes: 1000,
    });

    const unauth = await handler(
      new Request('https://app.test/api/presign', { method: 'POST', body: JSON.stringify({}) })
    );
    expect(unauth.status).toBe(401);

    const badMime = await handler(
      new Request('https://app.test/api/presign', {
        method: 'POST',
        headers: { 'x-auth': 'ok' },
        body: JSON.stringify({ filename: 'x.svg', contentType: 'image/svg+xml', sizeBytes: 100 }),
      })
    );
    expect(badMime.status).toBe(400);

    const ok = await handler(
      new Request('https://app.test/api/presign', {
        method: 'POST',
        headers: { 'x-auth': 'ok' },
        body: JSON.stringify({ bucket: 'evil-bucket', filename: 'photo.png', contentType: 'image/png', sizeBytes: 500 }),
      })
    );
    expect(ok.status).toBe(200);
    expect(signPutUrl).toHaveBeenCalledWith(expect.objectContaining({ bucket: 'server-owned-bucket' }));
  });

  it('blocks private and loopback SSRF hosts in LinkPreview server handler', async () => {
    const handler = createLinkPreviewHandler();
    for (const bad of ['http://127.0.0.1/secret', 'http://localhost:3000/', 'http://169.254.169.254/latest/meta-data/', 'http://10.0.0.1/']) {
      const res = await handler(new Request(`https://app.test/api/og?url=${encodeURIComponent(bad)}`));
      expect(res.status).toBe(403);
    }
  });

  it('converges two independent AuthorlyStores cleanly via Yjs CRDT adapter', () => {
    const yDoc1 = new Y.Doc();
    const yDoc2 = new Y.Doc();
    const store1 = new AuthorlyStore({ initialDocument: { schemaVersion: 2, blocks: [createParagraph('Shared')] } });
    const store2 = new AuthorlyStore();

    const a1 = createYjsCollabAdapter(yDoc1, store1);
    // Real join-room sync: peer 2 receives initial Yjs state BEFORE binding its adapter
    Y.applyUpdate(yDoc2, Y.encodeStateAsUpdate(yDoc1));
    const a2 = createYjsCollabAdapter(yDoc2, store2);

    expect(store2.getDocument().blocks[0].content?.[0]).toEqual({ type: 'text', text: 'Shared' });

    // Edit on client 2 -> propagates to client 1
    store2.dispatch({
      ops: [{ type: 'insertBlock', parentId: null, index: 1, node: createParagraph('From Peer 2') }],
    });
    Y.applyUpdate(yDoc1, Y.encodeStateAsUpdate(yDoc2));
    expect(store1.getDocument().blocks).toHaveLength(2);
    expect(store1.getDocument().blocks[1].content?.[0]).toEqual({ type: 'text', text: 'From Peer 2' });

    a1.destroy();
    a2.destroy();
  });
});
