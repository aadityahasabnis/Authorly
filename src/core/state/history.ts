import type { HistoryEntry } from './transaction';

export interface HistoryConfig {
  maxHistory?: number;
  coalesceMs?: number;
  maxWaitMs?: number;
}

/**
 * Delta-based undo/redo manager storing invertible CRDT-ready ops (never full innerHTML snapshots!).
 * Collapses consecutive coalesced `replaceInline` / `updateBlockAttrs` ops on the same block
 * to O(1) entries (keeps first `inverseOps` + latest `ops`) so memory never balloons while typing.
 */
export class HistoryManager {
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private readonly maxHistory: number;
  private readonly coalesceMs: number;
  private readonly maxWaitMs: number;

  constructor(config: HistoryConfig = {}) {
    this.maxHistory = Math.max(1, config.maxHistory ?? 200);
    this.coalesceMs = Math.max(0, config.coalesceMs ?? 500);
    this.maxWaitMs = Math.max(this.coalesceMs, config.maxWaitMs ?? 4000);
  }

  push(entry: HistoryEntry): void {
    if (entry.ops.length === 0) return;

    this.redoStack = [];
    const top = this.undoStack[this.undoStack.length - 1];
    const canCoalesce =
      top !== undefined &&
      entry.groupKey !== undefined &&
      top.groupKey === entry.groupKey &&
      entry.lastTimestamp - top.lastTimestamp <= this.coalesceMs &&
      entry.lastTimestamp - top.firstTimestamp <= this.maxWaitMs;

    if (canCoalesce && top) {
      // Collapse consecutive single replaceInline ops on the same block into O(1)
      if (
        top.ops.length === 1 &&
        entry.ops.length === 1 &&
        top.ops[0].type === 'replaceInline' &&
        entry.ops[0].type === 'replaceInline' &&
        top.ops[0].blockId === entry.ops[0].blockId
      ) {
        top.ops = [entry.ops[0]];
        // keep original top.inverseOps so Undo reverts cleanly to before the typing burst
      } else if (
        top.ops.length === 1 &&
        entry.ops.length === 1 &&
        top.ops[0].type === 'updateBlockAttrs' &&
        entry.ops[0].type === 'updateBlockAttrs' &&
        top.ops[0].blockId === entry.ops[0].blockId
      ) {
        top.ops = [
          {
            type: 'updateBlockAttrs',
            blockId: top.ops[0].blockId,
            attrs: { ...top.ops[0].attrs, ...entry.ops[0].attrs },
          },
        ];
      } else {
        top.ops = [...top.ops, ...entry.ops];
        top.inverseOps = [...entry.inverseOps, ...top.inverseOps];
      }
      top.selectionAfter = entry.selectionAfter;
      top.lastTimestamp = entry.lastTimestamp;
      return;
    }

    this.undoStack.push(entry);
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
  }

  popUndo(): HistoryEntry | null {
    const entry = this.undoStack.pop();
    if (!entry) return null;
    this.redoStack.push(entry);
    if (this.redoStack.length > this.maxHistory) {
      this.redoStack.shift();
    }
    return entry;
  }

  popRedo(): HistoryEntry | null {
    const entry = this.redoStack.pop();
    if (!entry) return null;
    this.undoStack.push(entry);
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    return entry;
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  getDepth(): { undo: number; redo: number } {
    return { undo: this.undoStack.length, redo: this.redoStack.length };
  }

  clear(): void {
    this.undoStack = [];
    this.redoStack = [];
  }
}
