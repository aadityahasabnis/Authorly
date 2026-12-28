import { createNodeId } from '../model/ids';
import { getDocumentMetrics } from '../model/metrics';
import { normalizeDocument } from '../model/schema';
import type {
  AuthorlyDocument,
  StorageAdapter,
  StorageSnapshotMeta,
  StoredDraftRecord,
} from '../model/types';

export interface LocalStorageAdapterOptions {
  namespace?: string;
  maxSnapshots?: number;
}

export function createLocalStorageAdapter(options: LocalStorageAdapterOptions = {}): StorageAdapter {
  const ns = options.namespace ?? 'authorly:v2';
  const maxSnapshots = options.maxSnapshots ?? 20;
  const draftKey = (key: string) => `${ns}:draft:${key}`;
  const snapsKey = (key: string) => `${ns}:snapshots:${key}`;

  const getStore = (): Storage | null => {
    if (typeof window === 'undefined') return null;
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  };

  const readJson = <T,>(k: string): T | null => {
    const store = getStore();
    if (!store) return null;
    try {
      const raw = store.getItem(k);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  };

  const writeJson = (k: string, value: unknown): boolean => {
    const store = getStore();
    if (!store) return false;
    try {
      store.setItem(k, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  };

  return {
    name: 'localStorage',
    async load(key) {
      const rec = readJson<StoredDraftRecord>(draftKey(key));
      if (!rec || rec.schemaVersion !== 2 || !rec.doc) return null;
      return { ...rec, doc: normalizeDocument(rec.doc) };
    },
    async save(key, doc) {
      const normalized = normalizeDocument(doc);
      const record: StoredDraftRecord = {
        key,
        doc: normalized,
        updatedAt: new Date().toISOString(),
        schemaVersion: 2,
      };
      if (!writeJson(draftKey(key), record)) {
        throw new Error('Failed to save draft to localStorage (storage unavailable or quota exceeded).');
      }
      return record;
    },
    async remove(key) {
      const store = getStore();
      if (!store) return;
      store.removeItem(draftKey(key));
      store.removeItem(snapsKey(key));
    },
    async listSnapshots(key) {
      const list = readJson<Array<{ meta: StorageSnapshotMeta; doc: AuthorlyDocument }>>(snapsKey(key)) ?? [];
      return list.map((item) => item.meta);
    },
    async saveSnapshot(key, name, doc) {
      const normalized = normalizeDocument(doc);
      const metrics = getDocumentMetrics(normalized);
      const meta: StorageSnapshotMeta = {
        id: createNodeId('snap'),
        name: name.trim() || `Snapshot ${new Date().toLocaleString()}`,
        createdAt: new Date().toISOString(),
        words: metrics.words,
        chars: metrics.chars,
      };
      const existing = readJson<Array<{ meta: StorageSnapshotMeta; doc: AuthorlyDocument }>>(snapsKey(key)) ?? [];
      const next = [{ meta, doc: normalized }, ...existing].slice(0, maxSnapshots);
      if (!writeJson(snapsKey(key), next)) {
        throw new Error('Failed to save snapshot to localStorage (storage unavailable or quota exceeded).');
      }
      return meta;
    },
    async restoreSnapshot(key, snapshotId) {
      const list = readJson<Array<{ meta: StorageSnapshotMeta; doc: AuthorlyDocument }>>(snapsKey(key)) ?? [];
      const found = list.find((s) => s.meta.id === snapshotId);
      return found ? normalizeDocument(found.doc) : null;
    },
  };
}
