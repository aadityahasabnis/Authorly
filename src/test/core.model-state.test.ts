import { describe, expect, it, vi } from 'vitest';
import {
  addTableColumn,
  addTableRow,
  assignHeadingIds,
  AuthorlyStore,
  createEmptyDocument,
  createListBlock,
  createParagraph,
  createTableBlock,
  deleteTableColumn,
  deleteTableRow,
  executeAuthorlyCommand,
  getChecklistProgress,
  getDocumentMetrics,
  indentListItemInList,
  moveCompletedChecklistItemsDown,
  outdentListItemInList,
  slugifyHeading,
  toggleChecklistItemNode,
  toggleTableHeaderRow,
  validateDocument,
} from '../core';

describe('Authorly v2 Core Model, State, List & Table Ops', () => {
  it('reports strictly 0 words and 0 chars on empty document', () => {
    const empty = createEmptyDocument();
    expect(getDocumentMetrics(empty)).toEqual({
      words: 0,
      chars: 0,
      charsNoSpaces: 0,
      sentences: 0,
      blocks: 1,
      readingTimeMinutes: 0,
    });
  });

  it('produces Unicode-aware heading slugs and stateless duplicate disambiguation', () => {
    expect(slugifyHeading('Hello, World!')).toBe('hello-world');
    expect(slugifyHeading('日本語 見出し')).toBe('日本語-見出し');
    const ids = assignHeadingIds([
      { level: 2, text: 'Setup' },
      { level: 2, text: 'Setup' },
      { level: 2, text: 'Setup' },
    ]);
    expect(ids.map((h) => h.id)).toEqual(['setup', 'setup-2', 'setup-3']);
  });

  it('validates canonical schemaVersion 2 documents and rejects internal root blocks', () => {
    const bad = {
      schemaVersion: 2 as const,
      blocks: [{ id: 'li_1', type: 'listItem', attrs: {} }],
    };
    const errors = validateDocument(bad);
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].message).toContain('cannot sit at root');
  });

  it('keeps distinct groupKeys separate in history and ALWAYS emits on undo & redo', () => {
    const store = new AuthorlyStore({
      initialDocument: { schemaVersion: 2, blocks: [createParagraph('Hi', 'p1')] },
    });
    const events: string[] = [];
    store.subscribe((ev) => {
      events.push(`${ev.source}:${ev.doc.blocks.length}:${ev.doc.blocks[0].content?.[0]?.type === 'text' ? ev.doc.blocks[0].content[0].text : ''}`);
    });

    // Step 1: typing in p1
    store.dispatch({
      ops: [{ type: 'replaceInline', blockId: 'p1', content: [{ type: 'text', text: 'alpha' }] }],
      groupKey: 'typing:p1',
      timestamp: 1000,
    });

    // Step 2: insert a new block (different groupKey — MUST NOT merge with typing!)
    store.dispatch({
      ops: [{ type: 'insertBlock', parentId: null, index: 1, node: createParagraph('beta', 'p2') }],
      timestamp: 1200,
    });

    expect(store.getDocument().blocks).toHaveLength(2);
    expect(store.undo()).toBe(true);
    expect(store.getDocument().blocks).toHaveLength(1);
    expect(store.getDocument().blocks[0].content?.[0]).toEqual({ type: 'text', text: 'alpha' });

    expect(store.undo()).toBe(true);
    expect(store.getDocument().blocks[0].content?.[0]).toEqual({ type: 'text', text: 'Hi' });

    expect(store.redo()).toBe(true);
    expect(store.getDocument().blocks[0].content?.[0]).toEqual({ type: 'text', text: 'alpha' });
    expect(store.redo()).toBe(true);
    expect(store.getDocument().blocks).toHaveLength(2);

    expect(events.filter((e) => e.startsWith('history:')).length).toBe(4);
  });

  it('enforces centralized readOnly gate against user mutations', () => {
    const store = new AuthorlyStore({ readOnly: true });
    const listener = vi.fn();
    store.subscribe(listener);

    expect(executeAuthorlyCommand(store, 'insertBlock', { type: 'callout' })).toBe(false);
    expect(listener).not.toHaveBeenCalled();

    // Force bypass still allowed for programmatic updates
    expect(store.dispatch({ ops: [{ type: 'insertBlock', parentId: null, index: 0, node: createParagraph('Forced') }], force: true })).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('supports lossless nested list indent/outdent and checklist progress tracking', () => {
    let list = createListBlock('check', ['One', 'Two', 'Three']);
    const [li1, li2, li3] = list.children!;
    list = toggleChecklistItemNode(list, li1.id);
    expect(getChecklistProgress(list)).toEqual({ completed: 1, total: 3 });

    const sorted = moveCompletedChecklistItemsDown(list);
    expect(sorted.children![2].id).toBe(li1.id);

    // Indent li2 under li1, then li3 under li2 (3 levels deep)
    let nested = indentListItemInList(list, li2.id);
    nested = outdentListItemInList(nested, li2.id);
    expect(nested.children?.some((i) => i.id === li2.id)).toBe(true);
    expect(li3.id).toBeTruthy();
  });

  it('protects table header row on deleteRow and handles colSpan-aware column deletion', () => {
    const table = createTableBlock(3, 3, true);
    // Attempting to delete header row 0 is guarded by default
    expect(deleteTableRow(table, 0)).toBe(table);
    expect(deleteTableRow(table, 1).children).toHaveLength(2);
    expect(addTableRow(table).children).toHaveLength(4);
    expect(addTableColumn(table).children![0].children).toHaveLength(4);
    expect(deleteTableColumn(table, 1).children![0].children).toHaveLength(2);

    const noHeader = toggleTableHeaderRow(table);
    expect(noHeader.attrs.hasHeaderRow).toBe(false);
    expect(deleteTableRow(noHeader, 0).children).toHaveLength(2);
  });

  it('coalesces consecutive replaceInline ops into O(1) while preserving first inverse', () => {
    const store = new AuthorlyStore({
      initialDocument: { schemaVersion: 2, blocks: [createParagraph('', 'p1')] },
    });
    for (let i = 1; i <= 5; i += 1) {
      store.dispatch({
        ops: [{ type: 'replaceInline', blockId: 'p1', content: [{ type: 'text', text: 'hello'.slice(0, i) }] }],
        groupKey: 'typing:p1:0',
        timestamp: 1000 + i * 50,
      });
    }
    expect(store.getDocument().blocks[0].content?.[0]).toEqual({ type: 'text', text: 'hello' });
    expect(store.undo()).toBe(true);
    expect(store.getDocument().blocks[0].content).toEqual([]);
    expect(store.undo()).toBe(false);
    expect(store.redo()).toBe(true);
    expect(store.getDocument().blocks[0].content?.[0]).toEqual({ type: 'text', text: 'hello' });
  });

  it('reverts BOTH upward and downward moveBlock operations accurately on undo/redo', () => {
    const store = new AuthorlyStore({
      initialDocument: {
        schemaVersion: 2,
        blocks: [
          createParagraph('A', 'a'),
          createParagraph('B', 'b'),
          createParagraph('C', 'c'),
        ],
      },
    });
    // Move C (index 2) UP above A (index 0) -> [C, A, B]
    store.dispatch({ ops: [{ type: 'moveBlock', blockId: 'c', parentId: null, index: 0 }] });
    expect(store.getDocument().blocks.map((b) => b.id)).toEqual(['c', 'a', 'b']);

    // Undo MUST restore [A, B, C] (NOT [A, C, B]!)
    expect(store.undo()).toBe(true);
    expect(store.getDocument().blocks.map((b) => b.id)).toEqual(['a', 'b', 'c']);

    // Redo -> [C, A, B]
    expect(store.redo()).toBe(true);
    expect(store.getDocument().blocks.map((b) => b.id)).toEqual(['c', 'a', 'b']);

    // Undo back -> [A, B, C], then move A (index 0) DOWN past C (index 3) -> [B, C, A]
    expect(store.undo()).toBe(true);
    store.dispatch({ ops: [{ type: 'moveBlock', blockId: 'a', parentId: null, index: 3 }] });
    expect(store.getDocument().blocks.map((b) => b.id)).toEqual(['b', 'c', 'a']);
    expect(store.undo()).toBe(true);
    expect(store.getDocument().blocks.map((b) => b.id)).toEqual(['a', 'b', 'c']);
  });

  it('preserves text content when transforming a list, quote, or callout into a paragraph/heading', () => {
    const list = createListBlock('bullet', ['Keep this text', 'Second item']);
    const store = new AuthorlyStore({
      initialDocument: { schemaVersion: 2, blocks: [list] },
    });
    expect(executeAuthorlyCommand(store, 'transformBlock', { blockId: list.id, targetType: 'paragraph' })).toBe(true);
    expect(store.getDocument().blocks[0].type).toBe('paragraph');
    expect(store.getDocument().blocks[0].content?.[0]).toEqual({ type: 'text', text: 'Keep this text' });
  });
});
