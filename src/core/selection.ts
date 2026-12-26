/**
 * Selection Utilities - DOM-based selection handling
 * Supports multi-editable blocks, non-collapsed ranges, CSS.escape safety,
 * and `<br>` / `contenteditable="false"` boundaries.
 */

import { getBlockFromChild } from '../utils/helpers';

export interface SelectionState {
  range: Range | null;
  anchorNode: Node | null;
  focusNode: Node | null;
  anchorOffset: number;
  focusOffset: number;
  isCollapsed: boolean;
  block: HTMLElement | null;
}

function escapeAttrValue(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/["\\]/g, '\\$&');
}

function getEditableDescendants(block: Element): HTMLElement[] {
  const list = Array.from(block.querySelectorAll('[contenteditable="true"]')).filter(
    (el): el is HTMLElement => el instanceof HTMLElement,
  );
  if (block instanceof HTMLElement && block.getAttribute('contenteditable') === 'true' && list.length === 0) {
    return [block];
  }
  return list;
}

function isEditableTextNode(node: Node, root: HTMLElement): boolean {
  let curr: Node | null = node.parentNode;
  while (curr && curr !== root) {
    if (curr instanceof HTMLElement && curr.getAttribute('contenteditable') === 'false') {
      return false;
    }
    curr = curr.parentNode;
  }
  return true;
}

function resolveTextPosition(
  root: HTMLElement,
  targetOffset: number,
): { node: Node; offset: number } | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
  let currentOffset = 0;
  let lastTextNode: Node | null = null;
  let node: Node | null = walker.nextNode();

  while (node) {
    if (!isEditableTextNode(node, root)) {
      node = walker.nextNode();
      continue;
    }
    lastTextNode = node;
    const nodeLength = node.textContent?.length || 0;
    if (currentOffset + nodeLength >= targetOffset) {
      return { node, offset: Math.max(0, Math.min(targetOffset - currentOffset, nodeLength)) };
    }
    currentOffset += nodeLength;
    node = walker.nextNode();
  }

  if (lastTextNode) {
    return { node: lastTextNode, offset: lastTextNode.textContent?.length || 0 };
  }

  return null;
}

export function getSelectionState(): SelectionState {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    return {
      range: null,
      anchorNode: null,
      focusNode: null,
      anchorOffset: 0,
      focusOffset: 0,
      isCollapsed: true,
      block: null,
    };
  }
  const range = selection.getRangeAt(0);
  const block = getBlockFromChild(range.commonAncestorContainer);
  return {
    range: range.cloneRange(),
    anchorNode: selection.anchorNode,
    focusNode: selection.focusNode,
    anchorOffset: selection.anchorOffset,
    focusOffset: selection.focusOffset,
    isCollapsed: selection.isCollapsed,
    block,
  };
}

export function saveSelection(): SelectionState {
  return getSelectionState();
}

export function restoreSelection(state: SelectionState): boolean {
  if (typeof window === 'undefined' || !state.range) return false;
  if (!state.range.startContainer.isConnected || !state.range.endContainer.isConnected) return false;
  try {
    const selection = window.getSelection();
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(state.range);
      return true;
    }
  } catch {
    // Range might be invalid/detached
  }
  return false;
}

export function getSelectedText(): string {
  const selection = window.getSelection();
  return selection?.toString() || '';
}

export function getSelectedHtml(): string {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return '';
  const range = selection.getRangeAt(0);
  const container = document.createElement('div');
  container.appendChild(range.cloneContents());
  return container.innerHTML;
}

export function isSelectionInElement(element: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  return element.contains(range.commonAncestorContainer);
}

export function isMultiBlockSelection(_container: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false;
  const range = selection.getRangeAt(0);
  const startBlock = getBlockFromChild(range.startContainer);
  const endBlock = getBlockFromChild(range.endContainer);
  return startBlock !== endBlock;
}

export function selectAllInElement(element: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(element);
  const selection = window.getSelection();
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

export function collapseToStart(): void {
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed) selection.collapseToStart();
}

export function collapseToEnd(): void {
  const selection = window.getSelection();
  if (selection && !selection.isCollapsed) selection.collapseToEnd();
}

export function setCursorPosition(element: HTMLElement, offset: number): boolean {
  if (!element || offset < 0) return false;
  const resolved = resolveTextPosition(element, offset);
  const selection = window.getSelection();
  if (!selection) return false;
  const range = document.createRange();
  if (resolved) {
    range.setStart(resolved.node, resolved.offset);
    range.collapse(true);
  } else if (element.childNodes.length > 0) {
    range.selectNodeContents(element);
    range.collapse(offset <= 0);
  } else {
    range.setStart(element, 0);
    range.collapse(true);
  }
  selection.removeAllRanges();
  selection.addRange(range);
  return true;
}

export function getCursorOffset(element: HTMLElement): number {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return 0;
  const range = selection.getRangeAt(0);
  if (!element.contains(range.startContainer)) return 0;
  try {
    const preCaretRange = range.cloneRange();
    preCaretRange.selectNodeContents(element);
    preCaretRange.setEnd(range.startContainer, range.startOffset);
    return preCaretRange.toString().length;
  } catch {
    return 0;
  }
}

function hasMeaningfulContentBefore(element: HTMLElement, range: Range): boolean {
  const preRange = range.cloneRange();
  preRange.selectNodeContents(element);
  preRange.setEnd(range.startContainer, range.startOffset);
  if (preRange.toString().length > 0) return true;
  const fragment = preRange.cloneContents();
  return Boolean(fragment.querySelector('br, img, hr, [contenteditable="false"]'));
}

function hasMeaningfulContentAfter(element: HTMLElement, range: Range): boolean {
  const postRange = range.cloneRange();
  postRange.selectNodeContents(element);
  postRange.setStart(range.endContainer, range.endOffset);
  if (postRange.toString().length > 0) return true;
  const fragment = postRange.cloneContents();
  const nonEmptyEls = fragment.querySelectorAll('img, hr, [contenteditable="false"]');
  if (nonEmptyEls.length > 0) return true;
  const brs = fragment.querySelectorAll('br');
  return brs.length > 1 || (brs.length === 1 && element.textContent?.trim() !== '');
}

export function isCursorAtStart(element: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (!range.collapsed || !element.contains(range.startContainer)) return false;
  try {
    return !hasMeaningfulContentBefore(element, range);
  } catch {
    return false;
  }
}

export function isCursorAtEnd(element: HTMLElement): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return false;
  const range = selection.getRangeAt(0);
  if (!range.collapsed || !element.contains(range.endContainer)) return false;
  try {
    return !hasMeaningfulContentAfter(element, range);
  } catch {
    return false;
  }
}

export function moveCursorToStart(element: HTMLElement): void {
  const range = document.createRange();
  const selection = window.getSelection();
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, null);
  let firstTextNode: Node | null = walker.nextNode();
  while (firstTextNode && !isEditableTextNode(firstTextNode, element)) {
    firstTextNode = walker.nextNode();
  }
  if (firstTextNode) {
    range.setStart(firstTextNode, 0);
  } else {
    range.setStart(element, 0);
  }
  range.collapse(true);
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

export function moveCursorToEnd(element: HTMLElement): void {
  const range = document.createRange();
  const selection = window.getSelection();
  range.selectNodeContents(element);
  range.collapse(false);
  if (selection) {
    selection.removeAllRanges();
    selection.addRange(range);
  }
}

export function wrapSelection(
  tagName: string,
  attributes?: Record<string, string>,
): HTMLElement | null {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const wrapper = document.createElement(tagName);
  if (attributes) {
    for (const [key, value] of Object.entries(attributes)) {
      wrapper.setAttribute(key, value);
    }
  }
  try {
    range.surroundContents(wrapper);
    return wrapper;
  } catch {
    const contents = range.extractContents();
    wrapper.appendChild(contents);
    range.insertNode(wrapper);
    return wrapper;
  }
}

export function unwrapElement(element: HTMLElement): void {
  const parent = element.parentNode;
  if (!parent) return;
  while (element.firstChild) {
    parent.insertBefore(element.firstChild, element);
  }
  parent.removeChild(element);
}

export function findElementsInSelection(
  tagName: string,
  container: HTMLElement,
): HTMLElement[] {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return [];
  const range = selection.getRangeAt(0);
  const elements: HTMLElement[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_ELEMENT, {
    acceptNode: (node) =>
      node instanceof HTMLElement && node.tagName.toLowerCase() === tagName.toLowerCase()
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP,
  });
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node instanceof HTMLElement && range.intersectsNode(node)) {
      elements.push(node);
    }
  }
  return elements;
}

export interface CursorPosition {
  blockId: string | null;
  offset: number;
  endOffset?: number;
  editableIndex?: number;
  isCollapsed: boolean;
}

export function captureCursorPosition(container: HTMLElement | null): CursorPosition | null {
  if (!container) return null;
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return null;

  const range = selection.getRangeAt(0);
  let node: Node | null = range.startContainer;

  while (node && node !== container) {
    if (node instanceof HTMLElement && node.classList?.contains('cb-block')) {
      const blockId = node.getAttribute('data-block-id');
      const editables = getEditableDescendants(node);
      if (editables.length === 0) {
        return { blockId, offset: 0, isCollapsed: selection.isCollapsed };
      }

      let editableIndex = editables.findIndex((el) => el.contains(range.startContainer));
      if (editableIndex === -1) editableIndex = 0;
      const editableElement = editables[editableIndex];

      let offset: number;
      let endOffset: number | undefined;
      try {
        const preRange = document.createRange();
        preRange.selectNodeContents(editableElement);
        preRange.setEnd(range.startContainer, range.startOffset);
        offset = preRange.toString().length;

        if (!selection.isCollapsed && editableElement.contains(range.endContainer)) {
          const endPreRange = document.createRange();
          endPreRange.selectNodeContents(editableElement);
          endPreRange.setEnd(range.endContainer, range.endOffset);
          endOffset = endPreRange.toString().length;
        }
      } catch {
        offset = 0;
      }

      const result: CursorPosition = {
        blockId,
        offset,
        isCollapsed: selection.isCollapsed,
      };
      if (editableIndex > 0) result.editableIndex = editableIndex;
      if (typeof endOffset === 'number' && endOffset !== offset) result.endOffset = endOffset;
      return result;
    }
    node = node.parentNode;
  }

  return null;
}

export function restoreCursorPosition(
  container: HTMLElement | null,
  position: CursorPosition | null,
): void {
  if (typeof window === 'undefined' || !position || !position.blockId || !container) return;

  const block = container.querySelector(`.cb-block[data-block-id="${escapeAttrValue(position.blockId)}"]`);
  if (!block) {
    const firstBlock = container.querySelector('.cb-block [contenteditable="true"]') as HTMLElement | null;
    if (firstBlock) firstBlock.focus();
    return;
  }

  const editables = getEditableDescendants(block);
  if (editables.length === 0) return;

  const targetIndex =
    typeof position.editableIndex === 'number' &&
    position.editableIndex >= 0 &&
    position.editableIndex < editables.length
      ? position.editableIndex
      : 0;
  const editableElement = editables[targetIndex];

  try {
    const range = document.createRange();
    const selection = window.getSelection();
    if (!selection) return;

    const textContent = editableElement.textContent || '';
    if (textContent.length === 0) {
      range.selectNodeContents(editableElement);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      editableElement.focus();
      return;
    }

    const startPos = resolveTextPosition(editableElement, Math.max(0, position.offset));
    if (startPos) {
      range.setStart(startPos.node, startPos.offset);
    } else {
      range.selectNodeContents(editableElement);
      range.collapse(false);
    }

    if (!position.isCollapsed && typeof position.endOffset === 'number' && position.endOffset > position.offset) {
      const endPos = resolveTextPosition(editableElement, position.endOffset);
      if (endPos) {
        range.setEnd(endPos.node, endPos.offset);
      } else {
        range.collapse(true);
      }
    } else {
      range.collapse(true);
    }

    selection.removeAllRanges();
    selection.addRange(range);
    editableElement.focus();
  } catch {
    editableElement.focus();
  }
}
