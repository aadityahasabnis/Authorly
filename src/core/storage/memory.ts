import { createNodeId } from '../model/ids';
import { getDocumentMetrics } from '../model/metrics';
import { normalizeDocument } from '../model/schema';
import { structuredCloneSafe } from '../model/traversal';
import type {
  AuthorlyDocument,
  StorageAdapter,
  StorageSnapshotMeta,
  StoredDraftRecord,
} from '../model/types';

export function createMemoryStorageAdapter(): StorageAdapter {
  const drafts = new Map<string, StoredDraftRecord>();
  const snapshots = new Map<string, Array<{ meta: StorageSnapshotMeta; doc: AuthorlyDocument }>>();

  return {
    name: 'memory',
    async load(key) {
      const rec = drafts.get(key);
      return rec ? structuredCloneSafe(rec) : null;
    },
    async save(key, doc) {
      const normalized = normalizeDocument(structuredCloneSafe(doc));
      const record: StoredDraftRecord = {
        key,
        doc: normalized,
        updatedAt: new Date().toISOString(),
        schemaVersion: 2,
      };
      drafts.set(key, record);
      return structuredCloneSafe(record);
    },
    async remove(key) {
      drafts.delete(key);
      snapshots.delete(key);
    },
    async listSnapshots(key) {
      const list = snapshots.get(key) ?? [];
      return list.map((s) => structuredCloneSafe(s.meta));
    },
    async saveSnapshot(key, name, doc) {
      const normalized = normalizeDocument(structuredCloneSafe(doc));
      const metrics = getDocumentMetrics(normalized);
      const meta: StorageSnapshotMeta = {
        id: createNodeId('snap'),
        name: name.trim() || `Snapshot ${new Date().toLocaleString()}`,
        createdAt: new Date().toISOString(),
        words: metrics.words,
        chars: metrics.chars,
      };
      const list = snapshots.get(key) ?? [];
      list.unshift({ meta, doc: normalized });
      snapshots.set(key, list.slice(0, 50));
      return structuredCloneSafe(meta);
    },
    async restoreSnapshot(key, snapshotId) {
      const found = (snapshots.get(key) ?? []).find((s) => s.meta.id === snapshotId);
      return found ? structuredCloneSafe(found.doc) : null;
    },
  };
}
