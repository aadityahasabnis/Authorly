import * as Y from 'yjs';
import type { AuthorlyDocument, BlockNode, NodeId } from '../core/model/types';
import { normalizeDocument } from '../core/model/schema';
import type { AuthorlyStore } from '../core/state/store';

export interface YjsCollabAdapter {
  yDoc: Y.Doc;
  destroy: () => void;
  getRemoteDocument: () => AuthorlyDocument;
  pushLocalDocument: (doc: AuthorlyDocument) => void;
}

const ORIGIN_LOCAL = 'authorly-local';

/**
 * Optional Yjs CRDT bridge (`authorly-editor/collab`).
 * Maps `AuthorlyDocument.blocks` onto a keyed `Y.Array<Y.Map<unknown>>` using stable `NodeId`s.
 * Isolates local transactions from remote updates so undo/redo never reverts another collaborator's edits.
 */
export function createYjsCollabAdapter(yDoc: Y.Doc, store: AuthorlyStore): YjsCollabAdapter {
  const yBlocks = yDoc.getArray<Y.Map<unknown>>('authorly-blocks');
  const yMeta = yDoc.getMap<unknown>('authorly-meta');

  const serializeBlockToYMap = (block: BlockNode): Y.Map<unknown> => {
    const map = new Y.Map<unknown>();
    map.set('id', block.id);
    map.set('type', block.type);
    map.set('attrs', JSON.stringify(block.attrs));
    if (block.content !== undefined) map.set('content', JSON.stringify(block.content));
    if (block.children !== undefined) map.set('children', JSON.stringify(block.children));
    return map;
  };

  const readYMapToBlock = (map: Y.Map<unknown>): BlockNode => {
    const id = String(map.get('id') ?? '') as NodeId;
    const type = String(map.get('type') ?? 'paragraph');
    const attrs = JSON.parse(String(map.get('attrs') ?? '{}')) as Record<string, unknown>;
    const rawContent = map.get('content');
    const rawChildren = map.get('children');
    return {
      id,
      type,
      attrs,
      ...(typeof rawContent === 'string' ? { content: JSON.parse(rawContent) } : {}),
      ...(typeof rawChildren === 'string' ? { children: JSON.parse(rawChildren) } : {}),
    };
  };

  const getRemoteDocument = (): AuthorlyDocument => {
    const blocks = yBlocks.toArray().map(readYMapToBlock);
    const rawMeta = yMeta.get('meta');
    const rawFootnotes = yMeta.get('footnotes');
    return normalizeDocument({
      schemaVersion: 2,
      blocks,
      ...(typeof rawMeta === 'string' ? { meta: JSON.parse(rawMeta) } : {}),
      ...(typeof rawFootnotes === 'string' ? { footnotes: JSON.parse(rawFootnotes) } : {}),
    });
  };

  const pushLocalDocument = (doc: AuthorlyDocument) => {
    yDoc.transact(() => {
      yBlocks.delete(0, yBlocks.length);
      yBlocks.insert(0, doc.blocks.map(serializeBlockToYMap));
      if (doc.meta) yMeta.set('meta', JSON.stringify(doc.meta));
      if (doc.footnotes) yMeta.set('footnotes', JSON.stringify(doc.footnotes));
    }, ORIGIN_LOCAL);
  };

  // Initial sync: if remote already has content, hydrate store; otherwise push local seed
  if (yBlocks.length > 0) {
    store.replaceDocument(getRemoteDocument(), { resetHistory: true, source: 'remote' });
  } else {
    pushLocalDocument(store.getDocument());
  }

  const onStoreChange = store.subscribe((ev) => {
    if (ev.source === 'remote') return;
    pushLocalDocument(ev.doc);
  });

  const onYChange = (_events: Y.YEvent<Y.AbstractType<unknown>>[], transaction: Y.Transaction) => {
    if (transaction.origin === ORIGIN_LOCAL) return;
    store.replaceDocument(getRemoteDocument(), { source: 'remote' });
  };

  yBlocks.observeDeep(onYChange);
  yMeta.observeDeep(onYChange);

  return {
    yDoc,
    getRemoteDocument,
    pushLocalDocument,
    destroy() {
      onStoreChange();
      yBlocks.unobserveDeep(onYChange);
      yMeta.unobserveDeep(onYChange);
    },
  };
}
