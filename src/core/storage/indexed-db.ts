import { createNodeId } from '../model/ids';
import { getDocumentMetrics } from '../model/metrics';
import { normalizeDocument } from '../model/schema';
import type {
  AuthorlyDocument,
  StorageAdapter,
  StorageSnapshotMeta,
  StoredDraftRecord,
} from '../model/types';

export interface IndexedDBAdapterOptions {
  dbName?: string;
  version?: number;
  maxSnapshots?: number;
}

const DRAFT_STORE = 'drafts';
const SNAP_STORE = 'snapshots';

interface SnapshotRow {
  id: string;
  docKey: string;
  meta: StorageSnapshotMeta;
  doc: AuthorlyDocument;
}

function openDatabase(dbName: string, version: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this environment.'));
      return;
    }
    const request = indexedDB.open(dbName, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DRAFT_STORE)) {
        db.createObjectStore(DRAFT_STORE, { keyPath: 'key' });
      }
      if (!db.objectStoreNames.contains(SNAP_STORE)) {
        const snapStore = db.createObjectStore(SNAP_STORE, { keyPath: 'id' });
        snapStore.createIndex('byDocKey', 'docKey', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB.'));
  });
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

export function createIndexedDBAdapter(options: IndexedDBAdapterOptions = {}): StorageAdapter {
  const dbName = options.dbName ?? 'authorly-v2';
  const version = options.version ?? 1;
  const maxSnapshots = options.maxSnapshots ?? 50;
  let dbPromise: Promise<IDBDatabase> | null = null;

  const getDb = () => {
    if (!dbPromise) {
      dbPromise = openDatabase(dbName, version);
    }
    return dbPromise;
  };

  return {
    name: 'indexedDB',
    async load(key) {
      const db = await getDb();
      const tx = db.transaction(DRAFT_STORE, 'readonly');
      const rec = await reqToPromise(tx.objectStore(DRAFT_STORE).get(key) as IDBRequest<StoredDraftRecord | undefined>);
      if (!rec || rec.schemaVersion !== 2 || !rec.doc) return null;
      return { ...rec, doc: normalizeDocument(rec.doc) };
    },
    async save(key, doc) {
      const db = await getDb();
      const record: StoredDraftRecord = {
        key,
        doc: normalizeDocument(doc),
        updatedAt: new Date().toISOString(),
        schemaVersion: 2,
      };
      const tx = db.transaction(DRAFT_STORE, 'readwrite');
      await reqToPromise(tx.objectStore(DRAFT_STORE).put(record));
      return record;
    },
    async remove(key) {
      const db = await getDb();
      const tx = db.transaction([DRAFT_STORE, SNAP_STORE], 'readwrite');
      await reqToPromise(tx.objectStore(DRAFT_STORE).delete(key));
      const idx = tx.objectStore(SNAP_STORE).index('byDocKey');
      const rows = (await reqToPromise(idx.getAll(key))) as SnapshotRow[];
      await Promise.all(rows.map((r) => reqToPromise(tx.objectStore(SNAP_STORE).delete(r.id))));
    },
    async listSnapshots(key) {
      const db = await getDb();
      const tx = db.transaction(SNAP_STORE, 'readonly');
      const idx = tx.objectStore(SNAP_STORE).index('byDocKey');
      const rows = (await reqToPromise(idx.getAll(key))) as SnapshotRow[];
      return rows
        .sort((a, b) => b.meta.createdAt.localeCompare(a.meta.createdAt))
        .map((r) => r.meta);
    },
    async saveSnapshot(key, name, doc) {
      const db = await getDb();
      const normalized = normalizeDocument(doc);
      const metrics = getDocumentMetrics(normalized);
      const meta: StorageSnapshotMeta = {
        id: createNodeId('snap'),
        name: name.trim() || `Snapshot ${new Date().toLocaleString()}`,
        createdAt: new Date().toISOString(),
        words: metrics.words,
        chars: metrics.chars,
      };
      const row: SnapshotRow = { id: meta.id, docKey: key, meta, doc: normalized };
      const tx = db.transaction(SNAP_STORE, 'readwrite');
      const store = tx.objectStore(SNAP_STORE);
      await reqToPromise(store.put(row));
      const rows = (await reqToPromise(store.index('byDocKey').getAll(key))) as SnapshotRow[];
      const overflow = rows
        .sort((a, b) => b.meta.createdAt.localeCompare(a.meta.createdAt))
        .slice(maxSnapshots);
      await Promise.all(overflow.map((old) => reqToPromise(store.delete(old.id))));
      return meta;
    },
    async restoreSnapshot(_key, snapshotId) {
      const db = await getDb();
      const tx = db.transaction(SNAP_STORE, 'readonly');
      const row = (await reqToPromise(tx.objectStore(SNAP_STORE).get(snapshotId))) as SnapshotRow | undefined;
      return row ? normalizeDocument(row.doc) : null;
    },
  };
}
