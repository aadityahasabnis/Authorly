import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { captureCursorPosition, restoreCursorPosition } from '../core/selection';

describe('Phase 2.1b Selection Utilities (captureCursorPosition & restoreCursorPosition)', () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    container.remove();
    window.getSelection()?.removeAllRanges();
  });

  function createBlock(id: string, html: string): HTMLElement {
    const block = document.createElement('div');
    block.className = 'cb-block';
    block.setAttribute('data-block-id', id);
    const editable = document.createElement('p');
    editable.setAttribute('contenteditable', 'true');
    editable.innerHTML = html;
    block.appendChild(editable);
    container.appendChild(block);
    return editable;
  }

  it('captures and restores cursor position in plain text (beginning, middle, end)', () => {
    const editable = createBlock('b1', 'Hello World');
    vi.spyOn(editable, 'focus').mockImplementation(() => {});
    const textNode = editable.firstChild as Text;
    const sel = window.getSelection()!;

    // Beginning (0)
    const r0 = document.createRange();
    r0.setStart(textNode, 0);
    r0.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r0);
    expect(captureCursorPosition(container)).toEqual({ blockId: 'b1', offset: 0, isCollapsed: true });

    // Middle (5)
    const r5 = document.createRange();
    r5.setStart(textNode, 5);
    r5.collapse(true);
    sel.removeAllRanges();
    sel.addRange(r5);
    const pos5 = captureCursorPosition(container);
    expect(pos5).toEqual({ blockId: 'b1', offset: 5, isCollapsed: true });

    // Clear selection, restore to offset 5, and verify
    sel.removeAllRanges();
    restoreCursorPosition(container, pos5);
    expect(sel.rangeCount).toBe(1);
    expect(sel.getRangeAt(0).startOffset).toBe(5);

    // End (11)
    restoreCursorPosition(container, { blockId: 'b1', offset: 11, isCollapsed: true });
    expect(sel.getRangeAt(0).startOffset).toBe(11);
  });

  it('captures and restores non-collapsed selection ranges', () => {
    const editable = createBlock('b1', 'Hello World');
    vi.spyOn(editable, 'focus').mockImplementation(() => {});
    const textNode = editable.firstChild as Text;
    const sel = window.getSelection()!;
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, 5);
    sel.removeAllRanges();
    sel.addRange(range);

    const captured = captureCursorPosition(container);
    expect(captured).toEqual({
      blockId: 'b1',
      offset: 0,
      endOffset: 5,
      isCollapsed: false,
    });

    sel.removeAllRanges();
    restoreCursorPosition(container, captured);
    expect(sel.rangeCount).toBe(1);
    expect(sel.isCollapsed).toBe(false);
    expect(sel.toString()).toBe('Hello');
  });

  it('handles nested inline elements and empty blocks', () => {
    const editable = createBlock('b1', 'Hi <strong>bold</strong>!');
    const strongText = editable.querySelector('strong')!.firstChild as Text;
    const sel = window.getSelection()!;
    const range = document.createRange();
    range.setStart(strongText, 2);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);

    const pos = captureCursorPosition(container);
    expect(pos).toEqual({ blockId: 'b1', offset: 5, isCollapsed: true });

    sel.removeAllRanges();
    restoreCursorPosition(container, pos);
    expect(sel.rangeCount).toBe(1);

    // Empty block
    createBlock('b2', '');
    restoreCursorPosition(container, { blockId: 'b2', offset: 0, isCollapsed: true });
    expect(sel.rangeCount).toBe(1);
  });

  it('returns null for selection outside the editor and handles missing/detached targets safely', () => {
    createBlock('b1', 'Inside');
    const outside = document.createElement('p');
    outside.textContent = 'Outside';
    document.body.appendChild(outside);

    const sel = window.getSelection()!;
    const range = document.createRange();
    range.setStart(outside.firstChild!, 2);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);

    expect(captureCursorPosition(container)).toBeNull();
    outside.remove();

    // Missing blockId falls back without throwing
    expect(() =>
      restoreCursorPosition(container, { blockId: 'non-existent', offset: 3, isCollapsed: true })
    ).not.toThrow();
    expect(() => restoreCursorPosition(null, null)).not.toThrow();
  });
});
