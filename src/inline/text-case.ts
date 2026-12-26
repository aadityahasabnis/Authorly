/**
 * Inline Text-Case Transforms
 * Single shared implementation for Toolbar and SelectionToolbar.
 * Operates strictly on text nodes inside the active selection so nested
 * `<strong>`, `<em>`, `<a>`, and inline tokens remain intact.
 */

import { getTextNodesInRange } from './marks';

export type TextCaseMode = 'uppercase' | 'lowercase' | 'titlecase' | 'sentencecase' | 'original';

const originalTextStore = new WeakMap<Text, string>();

const MINOR_WORDS = new Set([
  'a', 'an', 'and', 'as', 'at', 'but', 'by', 'for', 'in', 'nor', 'of', 'on', 'or', 'so', 'the', 'to', 'up', 'yet',
]);

function transformString(text: string, mode: TextCaseMode): string {
  switch (mode) {
    case 'uppercase':
      return text.toUpperCase();
    case 'lowercase':
      return text.toLowerCase();
    case 'titlecase':
      return text
        .toLowerCase()
        .replace(/\b([a-zA-Z])([a-zA-Z']*)/g, (match, first: string, rest: string, offset: number) => {
          const word = match.toLowerCase();
          if (offset > 0 && MINOR_WORDS.has(word)) {
            return word;
          }
          return first.toUpperCase() + rest;
        });
    case 'sentencecase':
      return text
        .toLowerCase()
        .replace(/(^\s*|[.!?]\s+)([a-z])/g, (_, prefix: string, ch: string) => prefix + ch.toUpperCase());
    case 'original':
      return text;
  }
}

/**
 * Transform selected text inside `container` to `mode` while preserving nested
 * inline markup and restoring the exact selection range.
 */
export function applyTextCase(container: HTMLElement, mode: TextCaseMode): boolean {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return false;

  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return false;

  const textNodes = getTextNodesInRange(range, container);
  if (textNodes.length === 0) return false;

  const savedStartContainer = range.startContainer;
  const savedStartOffset = range.startOffset;
  const savedEndContainer = range.endContainer;
  const savedEndOffset = range.endOffset;

  for (const node of textNodes) {
    const start = node === savedStartContainer ? savedStartOffset : 0;
    const end = node === savedEndContainer ? savedEndOffset : node.data.length;
    if (start >= end) continue;

    if (mode === 'original') {
      const remembered = originalTextStore.get(node);
      if (remembered !== undefined) {
        node.data = remembered;
        originalTextStore.delete(node);
      }
      continue;
    }

    if (!originalTextStore.has(node)) {
      originalTextStore.set(node, node.data);
    }

    const before = node.data.slice(0, start);
    const slice = node.data.slice(start, end);
    const after = node.data.slice(end);
    node.data = before + transformString(slice, mode) + after;
  }

  try {
    const restored = document.createRange();
    restored.setStart(
      savedStartContainer,
      savedStartContainer.nodeType === Node.TEXT_NODE
        ? Math.min(savedStartOffset, (savedStartContainer as Text).data.length)
        : savedStartOffset,
    );
    restored.setEnd(
      savedEndContainer,
      savedEndContainer.nodeType === Node.TEXT_NODE
        ? Math.min(savedEndOffset, (savedEndContainer as Text).data.length)
        : savedEndOffset,
    );
    selection.removeAllRanges();
    selection.addRange(restored);
  } catch {
    // Selection endpoints remained intact unless length changed across exotic Unicode
  }

  return true;
}
