import type { AuthorlySelection } from '../model/types';
import type { Operation } from './operations';

export type TransactionSource = 'user' | 'history' | 'remote' | 'programmatic';

export interface Transaction {
  ops: Operation[];
  selectionBefore?: AuthorlySelection;
  selectionAfter?: AuthorlySelection;
  /** Coalescing key — adjacent ops with same key within coalesceMs merge (e.g., `typing:blockId`). */
  groupKey?: string;
  /** Skip history recording (e.g., ephemeral remote sync or initial hydration). */
  addToHistory?: boolean;
  /** Force execution even when store is readOnly (e.g., programmatic setJSON/setHTML). */
  force?: boolean;
  source?: TransactionSource;
  timestamp?: number;
}

export interface HistoryEntry {
  ops: Operation[];
  inverseOps: Operation[];
  selectionBefore: AuthorlySelection;
  selectionAfter: AuthorlySelection;
  groupKey?: string;
  firstTimestamp: number;
  lastTimestamp: number;
}
