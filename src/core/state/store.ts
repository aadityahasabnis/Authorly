import { getDocumentMetrics } from '../model/metrics';
import { createEmptyDocument, normalizeDocument } from '../model/schema';
import type { AuthorlyDocument, AuthorlySelection, DocumentMetrics } from '../model/types';
import { HistoryManager, type HistoryConfig } from './history';
import { applyOperations, type Operation } from './operations';
import type { Transaction, TransactionSource } from './transaction';

export interface StoreEvent {
  doc: AuthorlyDocument;
  prevDoc: AuthorlyDocument;
  ops: Operation[];
  inverseOps: Operation[];
  selection: AuthorlySelection;
  source: TransactionSource;
  canUndo: boolean;
  canRedo: boolean;
  isDirty: boolean;
}

export type StoreListener = (event: StoreEvent) => void;

export interface StoreOptions {
  initialDocument?: AuthorlyDocument;
  readOnly?: boolean;
  history?: HistoryConfig;
  wordsPerMinute?: number;
}

/**
 * Model-first Authorly Store.
 * Single source of truth for document state, selection, undo/redo history, and centralized readOnly gate.
 */
export class AuthorlyStore {
  private doc: AuthorlyDocument;
  private selection: AuthorlySelection = null;
  private readOnly: boolean;
  private readonly history: HistoryManager;
  private readonly listeners = new Set<StoreListener>();
  private readonly wpm: number;
  private dirty = false;

  constructor(options: StoreOptions = {}) {
    this.doc = normalizeDocument(options.initialDocument ?? createEmptyDocument());
    this.readOnly = options.readOnly ?? false;
    this.history = new HistoryManager(options.history);
    this.wpm = options.wordsPerMinute ?? 200;
  }

  getDocument(): AuthorlyDocument {
    return this.doc;
  }

  getSelection(): AuthorlySelection {
    return this.selection;
  }

  setSelection(selection: AuthorlySelection, notify = false): void {
    this.selection = selection;
    if (notify) {
      this.emit({
        doc: this.doc,
        prevDoc: this.doc,
        ops: [],
        inverseOps: [],
        selection: this.selection,
        source: 'user',
        canUndo: this.history.canUndo(),
        canRedo: this.history.canRedo(),
        isDirty: this.dirty,
      });
    }
  }

  isReadOnly(): boolean {
    return this.readOnly;
  }

  setReadOnly(readOnly: boolean): void {
    this.readOnly = readOnly;
  }

  isDirty(): boolean {
    return this.dirty;
  }

  markSaved(): void {
    this.dirty = false;
  }

  canUndo(): boolean {
    return this.history.canUndo();
  }

  canRedo(): boolean {
    return this.history.canRedo();
  }

  getMetrics(): DocumentMetrics {
    return getDocumentMetrics(this.doc, this.wpm);
  }

  /**
   * Dispatches a transaction through the centralized readOnly & history gate.
   * Always emits subscribers (so Preview / Renderer / Storage / Yjs never go stale).
   */
  dispatch(tx: Transaction): boolean {
    const source = tx.source ?? 'user';
    if (this.readOnly && !tx.force && source !== 'remote') {
      return false;
    }
    if (tx.ops.length === 0) {
      if (tx.selectionAfter !== undefined) {
        this.selection = tx.selectionAfter;
      }
      return false;
    }

    const prevDoc = this.doc;
    const selectionBefore = tx.selectionBefore ?? this.selection;
    const { doc: nextDoc, inverseOps } = applyOperations(prevDoc, tx.ops);
    const selectionAfter = tx.selectionAfter !== undefined ? tx.selectionAfter : this.selection;
    const now = tx.timestamp ?? Date.now();

    this.doc = nextDoc;
    this.selection = selectionAfter;

    const recordHistory = tx.addToHistory ?? (source === 'user');
    if (recordHistory && inverseOps.length > 0) {
      this.history.push({
        ops: tx.ops,
        inverseOps,
        selectionBefore,
        selectionAfter,
        groupKey: tx.groupKey,
        firstTimestamp: now,
        lastTimestamp: now,
      });
    }

    if (source !== 'remote') {
      this.dirty = true;
    }

    this.emit({
      doc: nextDoc,
      prevDoc,
      ops: tx.ops,
      inverseOps,
      selection: this.selection,
      source,
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      isDirty: this.dirty,
    });
    return true;
  }

  /**
   * Atomic Undo — restores exact inverse ops and ALWAYS notifies subscribers (fixes stale Preview bug!).
   */
  undo(): boolean {
    if (this.readOnly) return false;
    const entry = this.history.popUndo();
    if (!entry) return false;

    const prevDoc = this.doc;
    const { doc: nextDoc, inverseOps } = applyOperations(prevDoc, entry.inverseOps);
    this.doc = nextDoc;
    this.selection = entry.selectionBefore;
    this.dirty = true;

    this.emit({
      doc: nextDoc,
      prevDoc,
      ops: entry.inverseOps,
      inverseOps,
      selection: this.selection,
      source: 'history',
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      isDirty: this.dirty,
    });
    return true;
  }

  /**
   * Atomic Redo — replays forward ops and ALWAYS notifies subscribers (fixes stale Preview bug!).
   */
  redo(): boolean {
    if (this.readOnly) return false;
    const entry = this.history.popRedo();
    if (!entry) return false;

    const prevDoc = this.doc;
    const { doc: nextDoc, inverseOps } = applyOperations(prevDoc, entry.ops);
    this.doc = nextDoc;
    this.selection = entry.selectionAfter;
    this.dirty = true;

    this.emit({
      doc: nextDoc,
      prevDoc,
      ops: entry.ops,
      inverseOps,
      selection: this.selection,
      source: 'history',
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      isDirty: this.dirty,
    });
    return true;
  }

  replaceDocument(doc: AuthorlyDocument, opts?: { resetHistory?: boolean; source?: TransactionSource }): void {
    const prevDoc = this.doc;
    this.doc = normalizeDocument(doc);
    if (opts?.resetHistory) {
      this.history.clear();
    }
    this.selection = null;
    this.dirty = opts?.source !== 'programmatic';

    this.emit({
      doc: this.doc,
      prevDoc,
      ops: [],
      inverseOps: [],
      selection: null,
      source: opts?.source ?? 'programmatic',
      canUndo: this.history.canUndo(),
      canRedo: this.history.canRedo(),
      isDirty: this.dirty,
    });
  }

  subscribe(listener: StoreListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(event: StoreEvent): void {
    for (const listener of this.listeners) {
      listener(event);
    }
  }
}
